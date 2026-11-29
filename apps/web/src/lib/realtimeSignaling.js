'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/realtimeSignaling.js — call signalling without the engine.
//
// WebRTC needs a place for two browsers to exchange an SDP offer, an answer and
// ICE candidates before the peer connection exists. Locally the Express engine
// relays those over Socket.io. A Vercel deployment has no long-lived engine, so
// there is nothing to relay through — which is exactly why calls showed "no
// connection": the browser had no one to negotiate with.
//
// Supabase Realtime gives us a relay with the same properties we need:
//   • broadcast  — a message bus per room, no schema, no persistence
//   • presence   — who is in the room right now, with their metadata
//
// The public API mirrors the slice of the socket the app already uses
// (`emit`, `on`, `id`, `disconnect`), so MeshManager and the room hook cannot
// tell which transport they were given. That is deliberate: one code path for
// dev, Docker and Vercel.
//
// Security: the channel is `sparkpad:room:<CODE>`. Broadcast *is* authorised
// through the `realtime.messages` table, so this transport only works when
// migration 0004 has run — an unconfigured project silently drops every
// presence and broadcast message while still reporting SUBSCRIBED. What
// protects the room is the code itself
// plus the fact that nothing sensitive is broadcast — SDP bodies and ICE
// candidates contain IP addresses, which is why the room must be shared
// privately and the code is 7 unambiguous characters. Do not broadcast chat or
// source through this channel.
// ─────────────────────────────────────────────────────────────────────────────

const CHANNEL_PREFIX = 'sparkpad:room:';

/**
 * Events this transport relays. `webrtc:*` is the call; `sparkpad:*` is the
 * editor collaboration that a Next-only deployment would otherwise lose.
 */
const RELAYED_EVENTS = new Set([
  'webrtc:offer',
  'webrtc:answer',
  'webrtc:ice',
  'webrtc:renegotiate',
  'webrtc:hangup',
  'webrtc:state',
  'webrtc:latency',
  'sparkpad:patch',
  'sparkpad:snapshot',
  'sparkpad:file',
  'sparkpad:cursor',
  'sparkpad:chat',
]);
/** Coalescing window for ICE candidates; one message instead of many. */
const ICE_BATCH_MS = 120;

/**
 * @typedef {object} RealtimeSignalingOptions
 * @property {string} roomCode
 * @property {string} token          room JWT — carries role/name for presence
 * @property {string} role
 * @property {string} name
 * @property {(status: string, detail?: object) => void} [onStatus]
 */

export class RealtimeSignaling {
  constructor({ roomCode, token, role, name, onStatus, clientFactory }) {
    this.roomCode = String(roomCode || '').toUpperCase();
    this.token = token;
    this.role = role;
    this.name = name;
    this.onStatus = onStatus || (() => {});
    // Same jittered backoff philosophy as the socket transport: a channel can
    // fail for a second and recover, so a single CHANNEL_ERROR must not close
    // the room for good.
    this._attempts = 0;
    this._retryTimer = null;
    this.maxAttempts = 6;
    /** Stable public id other peers use to address us. @type {string} */
    this.id = `r_${Math.random().toString(36).slice(2, 10)}`;
    this.connected = false;
    this.closed = false;
    this._pendingIce = [];
    this._iceTimer = null;

    this._handlers = new Map();
    this._channel = null;
    this._client = null;
    // Injectable so the transport can be exercised without a live project.
    this._clientFactory = clientFactory || null;
    // Supabase track() replaces the whole state object, so we keep the merged
    // view here and always publish from it.
    this._presence = { id: this.id, role, name, micOn: true, cameraOn: true, sharing: false };
  }

  // ── Socket-compatible surface ─────────────────────────────────────────────

  /** Register a listener. Returns an unsubscribe function, like socket.on's twin. */
  on(event, handler) {
    if (!this._handlers.has(event)) this._handlers.set(event, new Set());
    this._handlers.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    this._handlers.get(event)?.delete(handler);
  }

  _emitLocal(event, payload) {
    const set = this._handlers.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`[signaling] handler for ${event} threw`, error);
      }
    }
  }

  /**
   * Broadcast one signalling message. The payload already carries `to` when it
   * is addressed to a single peer; we add the sender identity so the receiver
   * can build its peer session without a separate lookup.
   */
  emit(event, payload = {}) {
    if (!this._channel || this.closed) return;
    if (!RELAYED_EVENTS.has(event) && !event.startsWith('sparkpad:')) {
      // Room state the engine owns (OT ops, timer, rubric) never rides here.
      return;
    }
    // Realtime allows ~10 messages/second per channel and trickle ICE blows
    // straight past that, so candidates are coalesced into one message.
    if (event === 'webrtc:ice') {
      this._pendingIce.push(payload);
      if (!this._iceTimer) {
        this._iceTimer = setTimeout(() => this.#flushIce(), ICE_BATCH_MS);
      }
      return;
    }
    this.#send(event, payload);
  }

  #send(event, payload) {
    this._channel.send({
      type: 'broadcast',
      event,
      payload: { ...payload, from: this.id, fromRole: this.role, fromName: this.name },
    });
  }

  #flushIce() {
    this._iceTimer = null;
    const batch = this._pendingIce;
    this._pendingIce = [];
    if (!batch.length || !this._channel || this.closed) return;
    const { to } = batch[0];
    this.#send('webrtc:ice', { to, candidates: batch.map((item) => item.candidate) });
  }

  // ── Connection ────────────────────────────────────────────────────────────

  /**
   * @returns {Promise<{ participants: object[], configured: boolean }>}
   */
  async connect() {
    let client;
    if (this._clientFactory) {
      client = await this._clientFactory();
    } else {
      const { getSupabase, isSupabaseConfigured } = await import('./supabaseClient');
      if (!isSupabaseConfigured) {
        this.onStatus('unavailable', { reason: 'no_supabase' });
        return { participants: [], configured: false };
      }
      client = getSupabase();
    }
    if (!client) {
      this.onStatus('unavailable', { reason: 'no_supabase' });
      return { participants: [], configured: false };
    }
    this._client = client;

    const channel = client.channel(`${CHANNEL_PREFIX}${this.roomCode}`, {
      config: {
        // `private` is what routes this channel through realtime.messages and
        // therefore through migration 0004's RLS policies. Without it Supabase
        // treats the topic as public, skips the policy check entirely, and any
        // stray subscription to the same name would receive the SDP bodies.
        private: true,
        // presence is how we learn who to call; broadcast carries the SDP/ICE.
        presence: { key: this.id },
        broadcast: { self: false, ack: false },
      },
    });
    this._channel = channel;

    // Remote signalling.
    for (const event of RELAYED_EVENTS) {
      channel.on('broadcast', { event }, ({ payload }) => {
        if (!payload || payload.from === this.id) return;
        // A targeted message is for us only; untargeted ones are room-wide.
        if (payload.to && payload.to !== this.id) return;
        this._emitLocal(event, payload);
      });
    }

    // Presence drives the participant list (the video tiles) and peer setup.
    const publishPresence = () => {
      channel.track({ ...this._presence, at: Date.now() });
    };

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const participants = [];
      for (const [key, entries] of Object.entries(state)) {
        const meta = entries?.[entries.length - 1] || {};
        participants.push({
          socketId: meta.id || key,
          role: meta.role,
          name: meta.name,
          joinedAt: meta.at,
          micOn: meta.micOn,
          cameraOn: meta.cameraOn,
          sharing: meta.sharing,
          // The panels read `participant.isHost`; the role carries it.
          isHost: meta.role === 'interviewer',
        });
      }
      this._emitLocal('presence:sync', { participants });
    });
    channel.on('presence', { event: 'join' }, ({ key, newPresences }) => {
      const meta = newPresences?.[0] || {};
      this._emitLocal('presence:joined', {
        participant: { socketId: meta.id || key, role: meta.role, name: meta.name, joinedAt: meta.at },
      });
    });
    channel.on('presence', { event: 'leave' }, ({ key, leftPresences }) => {
      const meta = leftPresences?.[0] || {};
      this._emitLocal('presence:left', { socketId: meta.id || key, name: meta.name });
    });

    await channel.subscribe((status, error) => {
      if (this.closed) return;
      if (status === 'SUBSCRIBED') {
        this.connected = true;
        this._attempts = 0;
        this.onStatus('connected');
        publishPresence();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        this.connected = false;
        // The most common reason a private channel is refused is a missing or
        // scoped-wrong policy on realtime.messages. Say which file fixes it
        // instead of surfacing a bare CHANNEL_ERROR.
        this._attempts += 1;
        this.onStatus('reconnecting', { attempt: this._attempts });
        // Give up only after the retries below have all failed; the first two
        // failures are routine (a laptop waking, a proxy dropping a socket) and
        // announcing them as an error is what made a working room look broken.
        if (this._attempts > this.maxAttempts) {
          this.onStatus('error', {
            message:
              error?.message ||
              (status === 'CHANNEL_ERROR'
                ? 'Realtime refused the channel — check the sparkpad:room policies in realtime.messages (migration 0004).'
                : status),
          });
        } else {
          this._scheduleRejoin();
        }
      } else if (status === 'CLOSED') {
        this.onStatus('closed');
      }
    });

    // A healthy long-lived tab re-tracks presence after a laptop wakes up.
    this._onVisibility = () => {
      if (document.visibilityState === 'visible' && this.connected && this._channel) {
        publishPresence();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }

    return { participants: [], configured: true };
  }

  /**
   * Re-subscribe after a failed channel.
   *
   * Supabase retries the socket itself but does not rejoin a channel whose
   * subscribe callback reported an error, and a channel left in that state
   * silently receives nothing: presence stays empty and no offer is ever
   * exchanged, which the user experiences as "the call never connects". One
   * joined channel per room is the whole point of this class, so the retry
   * lives here rather than in the hook.
   */
  _scheduleRejoin() {
    if (this.closed || this._retryTimer) return;
    // 1s, then 2, 4, 8… capped, with jitter so two tabs do not retry in lockstep.
    const delay = Math.min(1000 * 2 ** (this._attempts - 1), 15_000) + Math.random() * 400;
    this._retryTimer = setTimeout(async () => {
      this._retryTimer = null;
      if (this.closed || !this._client) return;
      const topic = `${CHANNEL_PREFIX}${this.roomCode}`;
      try {
        if (this._channel) await this._client.removeChannel(this._channel);
      } catch {
        /* the dead channel may already be gone */
      }
      if (this.closed) return;
      this._channel = null;
      // Reconnect builds a fresh channel and re-attaches every listener, so
      // the relay handlers cannot be lost by rejoining.
      await this.connect().catch(() => {
        this._attempts += 1;
        this._scheduleRejoin();
      });
    }, delay);
  }

  /** Keep our media state (mic/camera/screen) visible to the other side. */
  updatePresence(patch) {
    this._presence = { ...this._presence, ...patch };
    if (!this._channel || this.closed || !this.connected) return;
    this._channel.track({ ...this._presence, at: Date.now() });
  }

  async disconnect() {
    this.closed = true;
    if (this._retryTimer) {
      clearTimeout(this._retryTimer);
      this._retryTimer = null;
    }
    if (typeof document !== 'undefined' && this._onVisibility) {
      document.removeEventListener('visibilitychange', this._onVisibility);
    }
    try {
      if (this._channel && this._client) await this._client.removeChannel(this._channel);
    } catch {
      /* already gone */
    }
    this._channel = null;
    this.connected = false;
  }
}

export default RealtimeSignaling;
