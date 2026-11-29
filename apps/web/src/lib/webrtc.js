'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/webrtc.js — full-mesh WebRTC manager with "perfect negotiation".
//
// • One RTCPeerConnection per remote participant (mesh fills handshake roles so
//   there are never two offers in flight).
// • Adding/removing tracks (camera toggle, screen share, device swap) triggers
//   renegotiation that is serialised through a small queue.
// • ICE restart + exponential backoff reconnection when the network blips.
// • Latency probing over a data channel and getStats()-based quality scoring.
//
// The class is transport-agnostic: it emits signalling payloads and the caller
// forwards them over Socket.io.
// ─────────────────────────────────────────────────────────────────────────────
import { clientIceServers } from '@/lib/api';

/**
 * ICE configuration for peer connections, resolved once per page and
 * refreshable from the server.
 *
 * A fresh clone has only STUN, which is enough when both participants can
 * reach each other and useless when they cannot. Asking `/api/ice-servers`
 * means a TURN credential added to the deployment takes effect on reload
 * instead of on redeploy — and it is the only way the browser can *know*
 * whether a relay exists, which is what turns a dead tile into a diagnosis.
 */
let iceConfig = {
  iceServers: clientIceServers(),
  iceCandidatePoolSize: 4,
  bundlePolicy: 'max-bundle',
  rtcpMuxPolicy: 'require',
};

/** @type {{relay: boolean, source: 'env'|'server'}} */
let iceDiagnostics = {
  relay: iceConfig.iceServers.some((server) =>
    (Array.isArray(server.urls) ? server.urls : [server.urls]).some((url) =>
      String(url).startsWith('turn'),
    ),
  ),
  source: 'env',
};

export function getIceDiagnostics() {
  return { ...iceDiagnostics };
}

/**
 * Pull the authoritative ICE list from the deployment. Never throws: a failed
 * fetch leaves the env-derived list in place, because a call with STUN only is
 * still better than no call at all.
 */
export async function loadIceServers() {
  try {
    const res = await fetch('/api/ice-servers', { headers: { accept: 'application/json' } });
    if (!res.ok) return getIceDiagnostics();
    const data = await res.json();
    if (Array.isArray(data?.iceServers) && data.iceServers.length) {
      iceConfig = { ...iceConfig, iceServers: data.iceServers };
      iceDiagnostics = { relay: Boolean(data.relay), source: 'server' };
    }
  } catch {
    /* offline or a static export: keep the env list */
  }
  return getIceDiagnostics();
}

const DISCONNECT_GRACE_MS = 6000;
const MAX_RECONNECT_ATTEMPTS = 6;

export class PeerSession {
  /**
   * @param {object} args
   * @param {string} args.peerId
   * @param {string} args.localId
   * @param {'interviewer'|'candidate'} args.localRole
   * @param {'interviewer'|'candidate'} args.peerRole
   * @param {(event:string, payload:object)=>void} args.sendSignal
   * @param {(state:object)=>void} args.onState
   */
  constructor({ peerId, localId, localRole, peerRole, sendSignal, onState }) {
    this.peerId = peerId;
    this.localId = localId;
    this.localRole = localRole;
    this.peerRole = peerRole;
    this.sendSignal = sendSignal;
    this.onState = onState;

    // Deterministic politeness: whoever sorts higher is the "polite" peer and
    // yields on offer collisions — the canonical perfect-negotiation trick.
    this.polite = String(localId) > String(peerId);
    this.makingOffer = false;
    this.ignoreOffer = false;
    this.isSettingRemoteAnswerPending = false;
    this.sendingCandidates = [];
    this.negotiationQueue = Promise.resolve();
    this.restartAttempts = 0;
    // Set once the peer has offered, so a polite side never initiates after.
    this.remoteHasSentOffer = false;
    this.disconnectTimer = null;
    this.closed = false;
    this.remoteStream = new MediaStream();
    this.statsTimer = null;
    this.pingTimer = null;
    this.lastPingSentAt = 0;
    this.stats = {
      latencyMs: null,
      jitterMs: null,
      packetsLost: 0,
      bitrateKbps: 0,
      quality: 'connecting', // connecting | good | fair | poor
      connection: 'new',
      iceState: 'new',
      // Whether media is flowing through a relay. Reported because it is the
      // difference between "the call works" and "the call works but every byte
      // costs TURN bandwidth" — and because a pair that fell back to a relay is
      // the first sign a network has started blocking direct paths.
      viaRelay: false,
      localCandidateType: null,
      remoteCandidateType: null,
      remoteMic: false,
      remoteCamera: false,
    };

    this.pc = new RTCPeerConnection(iceConfig);
    this.#bindPeerEvents();
  }

  // ── Public API ────────────────────────────────────────────────────────────

  /** Push our current local tracks into the peer connection. */
  setLocalStream(stream) {
    if (!this.pc || this.closed) return;
    const senders = this.pc.getSenders();
    const tracks = stream ? stream.getTracks() : [];

    for (const track of tracks) {
      const existing = senders.find((s) => s.track && s.track.kind === track.kind);
      if (existing) {
        if (existing.track.id !== track.id) {
          existing.replaceTrack(track).catch(() => {});
        }
      } else {
        try {
          this.pc.addTrack(track, stream);
        } catch {
          /* connection may be closing */
        }
      }
    }
    // Drop senders for kinds we no longer publish (e.g. camera off).
    for (const sender of senders) {
      if (!sender.track) continue;
      const stillPresent = tracks.some((t) => t.kind === sender.track.kind);
      if (!stillPresent) {
        try {
          this.pc.removeTrack(sender);
        } catch {
          /* ignore */
        }
      }
    }
  }

  /** Add or replace the screen-share video track (without dropping camera). */
  async setScreenTrack(track) {
    if (!this.pc || this.closed) return;
    if (!this.screenSender) {
      this.screenSender = this.pc.addTransceiver(track || 'video', {
        direction: track ? 'sendrecv' : 'recvonly',
        streams: [],
      }).sender;
    } else if (track) {
      await this.screenSender.replaceTrack(track).catch(() => {});
    }
    await this.negotiate();
  }

  async stopScreenShare() {
    if (this.screenSender) {
      await this.screenSender.replaceTrack(null).catch(() => {});
    }
    await this.negotiate();
  }

  /**
   * Ask the peer to re-offer. Used when we add a track to a connection the peer
   * already opened: our own `onnegotiationneeded` would collide with the fact
   * that only the impolite side may create offers, so we delegate instead.
   */
  requestRenegotiation() {
    if (!this.pc || this.closed) return;
    this.sendSignal('webrtc:renegotiate', { to: this.peerId });
  }

  /** Create the offer (caller politely serialised through the queue). */
  async negotiate(force = false) {
    if (!this.pc || this.closed) return;
    if (!force && this.pc.signalingState === 'have-local-offer') return;
    if (!force && this.polite && this.remoteHasSentOffer) {
      // The impolite peer owns offer creation on this session. Nudging it beats
      // a raced local offer that perfect negotiation would have to roll back.
      this.requestRenegotiation();
      return;
    }

    this.negotiationQueue = this.negotiationQueue
      .then(async () => {
        if (this.closed || this.pc.signalingState === 'closed') return;
        this.makingOffer = true;
        try {
          const offer = await this.pc.createOffer();
          if (this.pc.signalingState !== 'stable') return;
          await this.pc.setLocalDescription(offer);
          this.sendSignal('webrtc:offer', {
            to: this.peerId,
            sdp: this.pc.localDescription,
            polite: this.polite,
          });
        } finally {
          this.makingOffer = false;
        }
      })
      .catch((error) => {
        this.#emit({ error: error.message });
      });
    return this.negotiationQueue;
  }

  async handleOffer({ sdp }) {
    if (!this.pc || this.closed) return;
    this.remoteHasSentOffer = true;
    const readyForOffer =
      !this.makingOffer && (this.pc.signalingState === 'stable' || this.isSettingRemoteAnswerPending);

    if (!readyForOffer) {
      if (!this.polite) {
        // Impolite peer ignores the glare offer and keeps its own.
        this.ignoreOffer = true;
        return;
      }
      // Polite peer rolls back its offer and accepts theirs.
      try {
        await this.pc.setLocalDescription({ type: 'rollback' });
      } catch {
        /* rollback may be unsupported */
      }
    }

    this.ignoreOffer = false;
    await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    await this.#flushCandidates();

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    this.sendSignal('webrtc:answer', { to: this.peerId, sdp: this.pc.localDescription });
  }

  async handleAnswer({ sdp }) {
    if (!this.pc || this.closed) return;
    this.isSettingRemoteAnswerPending = true;
    try {
      await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    } catch (error) {
      if (!this.ignoreOffer) this.#emit({ error: error.message });
    } finally {
      this.isSettingRemoteAnswerPending = false;
    }
    await this.#flushCandidates();
  }

  async handleCandidate({ candidate, candidates }) {
    if (!this.pc || this.closed) return;
    // Peers that coalesce candidates (rate-limited transports) send an array.
    if (Array.isArray(candidates)) {
      for (const entry of candidates) await this.handleCandidate({ candidate: entry });
      return;
    }
    if (!candidate) return;
    try {
      if (!this.pc.remoteDescription) {
        // Buffer early candidates until the remote description lands.
        this.pendingCandidates = this.pendingCandidates || [];
        this.pendingCandidates.push(candidate);
        return;
      }
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (error) {
      if (!this.ignoreOffer) this.#emit({ error: error.message });
    }
  }

  async #flushCandidates() {
    const pending = this.pendingCandidates || [];
    this.pendingCandidates = [];
    for (const candidate of pending) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        /* ignore stale candidates */
      }
    }
  }

  /** ICE restart after a network drop. */
  async restartIce() {
    if (!this.pc || this.closed) return;
    if (this.restartAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.#emit({ status: 'failed', message: 'Connection could not be re-established.' });
      return;
    }
    this.restartAttempts += 1;
    const backoff = Math.min(8000, 600 * 2 ** this.restartAttempts);
    this.#emit({ status: 'reconnecting', attempt: this.restartAttempts });
    await new Promise((resolve) => setTimeout(resolve, backoff));
    if (this.closed) return;

    try {
      const offer = await this.pc.createOffer({ iceRestart: true });
      await this.pc.setLocalDescription(offer);
      this.sendSignal('webrtc:offer', { to: this.peerId, sdp: this.pc.localDescription, iceRestart: true });
    } catch (error) {
      this.#emit({ error: error.message });
    }
  }

  setMuted(muted) {
    const stream = this.pc.getSenders().find((s) => s.track?.kind === 'audio')?.track;
    if (stream) stream.enabled = !muted;
  }

  close() {
    this.closed = true;
    if (this.statsTimer) clearInterval(this.statsTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.disconnectTimer) clearTimeout(this.disconnectTimer);
    try {
      this.pc.getSenders().forEach((sender) => {
        try {
          this.pc.removeTrack(sender);
        } catch {
          /* ignore */
        }
      });
      this.pc.close();
    } catch {
      /* already closed */
    }
    this.onState?.({ ...this.stats, connection: 'closed', closed: true });
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  #bindPeerEvents() {
    const pc = this.pc;

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) {
        this.remoteStream = stream;
      } else {
        this.remoteStream.addTrack(event.track);
      }
      this.#emit({ remoteStream: this.remoteStream, trackKind: event.track.kind });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal('webrtc:ice', { to: this.peerId, candidate: event.candidate });
      }
    };

    pc.onnegotiationneeded = () => {
      if (this.closed) return;
      this.negotiate().catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      this.stats.connection = state;
      this.#emit({ connection: state });

      if (state === 'connected') {
        this.restartAttempts = 0;
        if (this.disconnectTimer) {
          clearTimeout(this.disconnectTimer);
          this.disconnectTimer = null;
        }
        this.#startStatsLoop();
        this.#startLatencyProbe();
      } else if (state === 'disconnected') {
        // Give the network a moment to recover on its own before forcing ICE.
        if (!this.disconnectTimer) {
          this.disconnectTimer = setTimeout(() => {
            this.disconnectTimer = null;
            if (this.pc.connectionState === 'disconnected' || this.pc.connectionState === 'failed') {
              this.restartIce();
            }
          }, DISCONNECT_GRACE_MS);
        }
      } else if (state === 'failed') {
        this.restartIce();
      }
    };

    pc.oniceconnectionstatechange = () => {
      this.stats.iceState = pc.iceConnectionState;
      this.#emit({ iceState: pc.iceConnectionState });
      if (pc.iceConnectionState === 'failed') this.restartIce();
    };
  }

  #emit(patch) {
    Object.assign(this.stats, patch);
    this.onState?.({ ...this.stats, peerId: this.peerId });
  }

  #startStatsLoop() {
    if (this.statsTimer) return;
    let lastBytes = 0;
    let lastTs = Date.now();

    this.statsTimer = setInterval(async () => {
      if (this.closed) return;
      try {
        const report = await this.pc.getStats();
        let inbound = null;
        let remoteInbound = null;
        let candidatePair = null;

        report.forEach((stat) => {
          if (stat.type === 'inbound-rtp' && stat.kind === 'audio') inbound = stat;
          if (stat.type === 'remote-inbound-rtp' && stat.kind === 'audio') remoteInbound = stat;
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.nominated) {
            candidatePair = stat;
          }
        });

        const now = Date.now();
        if (inbound?.bytesReceived) {
          const deltaBits = (inbound.bytesReceived - lastBytes) * 8;
          const deltaSeconds = Math.max(0.001, (now - lastTs) / 1000);
          this.stats.bitrateKbps = Math.round(deltaBits / deltaSeconds / 1000);
          lastBytes = inbound.bytesReceived;
          lastTs = now;
          this.stats.packetsLost = inbound.packetsLost || 0;
          this.stats.jitterMs = Math.round((inbound.jitter || 0) * 1000);
        }

        // RTT from the remote-inbound report is the most accurate end-to-end
        // figure the browser exposes for audio.
        if (remoteInbound?.roundTripTime != null) {
          this.stats.latencyMs = Math.round(remoteInbound.roundTripTime * 1000);
        } else if (candidatePair?.currentRoundTripTime != null) {
          this.stats.latencyMs = Math.round(candidatePair.currentRoundTripTime * 1000);
        }

        // Which candidate pair won: `relay` means the media is going through
        // TURN (correct, but paying for it), `host`/`srflx` means a direct path.
        try {
          if (candidatePair) {
            const local = candidatePair.localCandidateId
              ? report.get(candidatePair.localCandidateId)
              : null;
            const remote = candidatePair.remoteCandidateId
              ? report.get(candidatePair.remoteCandidateId)
              : null;
            this.stats.localCandidateType = local?.candidateType || null;
            this.stats.remoteCandidateType = remote?.candidateType || null;
            this.stats.viaRelay =
              local?.candidateType === 'relay' || remote?.candidateType === 'relay';
          }
        } catch {
          /* an older browser may not expose candidate ids */
        }

        this.stats.quality = scoreQuality(this.stats);
        this.#emit({});
      } catch {
        /* stats are best-effort */
      }
    }, 2000);
  }

  #startLatencyProbe() {
    if (this.pingTimer) return;
    // A light-weight application-level probe: we cannot round-trip on the media
    // path, so the UI also uses `webrtc:latency` acks from the engine for the
    // "network ping" readout.
    this.pingTimer = setInterval(() => {
      if (this.closed) return;
      this.lastPingSentAt = Date.now();
      this.sendSignal('webrtc:latency', { id: this.lastPingSentAt });
    }, 5000);
  }
}

export function scoreQuality({ latencyMs, packetsLost, bitrateKbps, jitterMs }) {
  let score = 100;
  if (latencyMs != null) score -= Math.min(45, Math.max(0, latencyMs - 60) * 0.35);
  score -= Math.min(35, (packetsLost || 0) * 0.6);
  score -= Math.min(25, (jitterMs || 0) * 1.2);
  if (bitrateKbps && bitrateKbps < 40) score -= 25;
  if (score >= 78) return 'good';
  if (score >= 50) return 'fair';
  return 'poor';
}

/**
 * Owns every PeerSession for a room and routes signalling by socket id.
 */
export class MeshManager {
  constructor({ localId, localRole, sendSignal, onPeerState, onPeerStream, onPeerClosed }) {
    this.localId = localId;
    this.localRole = localRole;
    this.sendSignal = sendSignal;
    this.onPeerState = onPeerState || (() => {});
    this.onPeerStream = onPeerStream || (() => {});
    this.onPeerClosed = onPeerClosed || (() => {});
    /** @type {Map<string, PeerSession>} */
    this.peers = new Map();
    this.localStream = null;
  }

  setLocalStream(stream) {
    this.localStream = stream;
    for (const peer of this.peers.values()) peer.setLocalStream(stream);
  }

  /** Ensure a session exists for a remote participant (idempotent). */
  ensurePeer(peerId, peerRole) {
    if (!peerId || peerId === this.localId) return null;
    let session = this.peers.get(peerId);
    if (session) return session;

    session = new PeerSession({
      peerId,
      localId: this.localId,
      localRole: this.localRole,
      peerRole,
      sendSignal: (event, payload) => this.sendSignal(event, payload),
      onState: (state) => {
        if (state.remoteStream) this.onPeerStream(peerId, state.remoteStream);
        this.onPeerState(peerId, state);
      },
    });
    if (this.localStream) session.setLocalStream(this.localStream);
    this.peers.set(peerId, session);

    // The impolite peer initiates so only one offer is ever in flight.
    if (!session.polite) {
      session.negotiate().catch(() => {});
    }
    return session;
  }

  handleSignal(event, payload) {
    const from = payload?.from;
    if (!from || from === this.localId) return;
    const session = this.ensurePeer(from, payload.fromRole);
    if (!session) return;

    if (event === 'webrtc:offer') session.handleOffer(payload);
    else if (event === 'webrtc:answer') session.handleAnswer(payload);
    else if (event === 'webrtc:ice') session.handleCandidate(payload);
    else if (event === 'webrtc:renegotiate') session.negotiate(true);
    else if (event === 'webrtc:hangup') this.removePeer(from);
  }

  async setScreenTrack(track) {
    await Promise.all([...this.peers.values()].map((p) => p.setScreenTrack(track)));
  }

  async stopScreenShare() {
    await Promise.all([...this.peers.values()].map((p) => p.stopScreenShare()));
  }

  setMuted(muted) {
    for (const peer of this.peers.values()) peer.setMuted(muted);
  }

  removePeer(peerId) {
    const session = this.peers.get(peerId);
    if (!session) return;
    session.close();
    this.peers.delete(peerId);
    this.onPeerClosed(peerId);
  }

  /** Remove peers that are no longer present in the room. */
  syncPeers(presentIds, rolesById = {}) {
    for (const id of presentIds) {
      if (id !== this.localId) this.ensurePeer(id, rolesById[id]);
    }
    for (const id of [...this.peers.keys()]) {
      if (!presentIds.includes(id)) this.removePeer(id);
    }
  }

  destroy() {
    for (const id of [...this.peers.keys()]) this.removePeer(id);
    this.peers.clear();
  }
}

export default MeshManager;
