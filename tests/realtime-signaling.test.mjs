// Signalling transport — exercises RealtimeSignaling against a fake Supabase
// client, plus the MeshManager hand-off. The real project is not reachable from
// CI, so the fake reproduces the parts of the channel API we depend on:
// subscribe(cb) → 'SUBSCRIBED', track(), presence state, and room-wide
// broadcast delivery between two channels on the same topic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RealtimeSignaling } from '../apps/web/src/lib/realtimeSignaling.js';

/** Wait past the ICE coalescing window. */
const settleIce = () => new Promise((resolve) => setTimeout(resolve, 200));

/** A tiny in-memory pub/sub that mimics supabase-js channels. */
function makeFakeSupabase() {
  /** @type {Map<string, Set<any>>} topic → subscribers */
  const rooms = new Map();

  function channelFor(topic, config) {
    const handlers = [];
    const self = {
      topic,
      presence: {}, // key → [metadata]
      state: 'closed',
      send(payload) {
        for (const peer of rooms.get(topic) || []) {
          if (peer === self) {
            if (config?.config?.broadcast?.self) peer.deliver(payload);
            continue;
          }
          peer.deliver(payload);
        }
      },
      on(type, filter, cb) {
        handlers.push({ type, event: filter.event, cb });
        return self;
      },
      async subscribe(cb) {
        self.state = 'joined';
        self.presence = {};
        if (!rooms.has(topic)) rooms.set(topic, new Set());
        rooms.get(topic).add(self);
        cb?.('SUBSCRIBED');
        // Presence join for everyone already here.
        for (const peer of rooms.get(topic)) {
          if (peer !== self) {
            peer.emitPresence('join', { key: self.topic, newPresences: [self.meta] });
            self.emitPresence('join', { key: peer.topic, newPresences: [peer.meta] });
          }
        }
        return self;
      },
      track(meta) {
        self.meta = meta;
        self.presence[meta.id] = [meta];
        // supabase-js emits both a per-member diff and a full sync, to every
        // member of the channel — including the one who tracked.
        for (const peer of rooms.get(topic) || []) {
          if (peer !== self) peer.emitPresence('join', { key: meta.id, newPresences: [meta] });
          peer.emitPresence('sync', {});
        }
      },
      presenceState() {
        const merged = {};
        for (const peer of rooms.get(topic) || []) {
          if (peer.meta) merged[peer.meta.id] = [peer.meta];
        }
        return merged;
      },
      deliver(payload) {
        for (const handler of handlers) {
          if (handler.type === 'broadcast' && payload.event && handler.event === payload.event) {
            handler.cb({ payload: payload.payload });
          }
        }
      },
      emitPresence(event, payload) {
        for (const handler of handlers) {
          if (handler.type === 'presence' && handler.event === event) handler.cb(payload);
        }
      },
    };
    return self;
  }

  return {
    // Records the topics so a test can assert on the channel configuration.
    topics: rooms,
    channel: (topic, config) => {
      const channel = channelFor(topic, config);
      channel.config = config;
      return channel;
    },
    async removeChannel(ch) {
      rooms.get(ch.topic)?.delete(ch);
    },
  };
}

async function makePeer(role, name) {
  const seen = [];
  const transport = new RealtimeSignaling({
    roomCode: 'TESTROOM',
    token: 'tok',
    role,
    name,
    clientFactory: async () => makeFakeSupabase(),
  });
  const unsub = [];
  for (const event of ['webrtc:offer', 'webrtc:answer', 'webrtc:ice', 'webrtc:hangup']) {
    transport.on(event, (payload) => seen.push({ event, payload }));
  }
  await transport.connect();
  return { transport, seen };
}

test('presence: each peer learns about the other', async () => {
  const fake = makeFakeSupabase();
  const factory = async () => fake;

  const a = new RealtimeSignaling({ roomCode: 'R1', role: 'interviewer', name: 'Ada', clientFactory: factory });
  const b = new RealtimeSignaling({ roomCode: 'R1', role: 'candidate', name: 'Grace', clientFactory: factory });

  const presenceA = [];
  const presenceB = [];
  a.on('presence:sync', ({ participants }) => presenceA.push(...participants));
  b.on('presence:sync', ({ participants }) => presenceB.push(...participants));

  await a.connect();
  await b.connect();

  // A sees B after B's presence sync propagates.
  const idsA = new Set(presenceA.map((p) => p.socketId));
  const idsB = new Set(presenceB.map((p) => p.socketId));
  assert.ok(idsA.has(b.id), 'A must see B in presence');
  assert.ok(idsB.has(a.id), 'B must see A in presence');
  assert.equal(presenceA.find((p) => p.socketId === b.id).role, 'candidate');
  assert.equal(presenceB.find((p) => p.socketId === a.id).role, 'interviewer');
});

test('broadcast: an offer reaches the intended peer only', async () => {
  const fake = makeFakeSupabase();
  const factory = async () => fake;

  // Two separate room channels → the offer must not cross rooms.
  const a = new RealtimeSignaling({ roomCode: 'R2', role: 'interviewer', name: 'Ada', clientFactory: factory });
  const b = new RealtimeSignaling({ roomCode: 'R2', role: 'candidate', name: 'Grace', clientFactory: factory });
  const outsider = new RealtimeSignaling({ roomCode: 'OTHER', role: 'candidate', name: 'Mallory', clientFactory: factory });

  const seenB = [];
  const seenOutsider = [];
  b.on('webrtc:offer', (p) => seenB.push(p));
  outsider.on('webrtc:offer', (p) => seenOutsider.push(p));

  await a.connect();
  await b.connect();
  await outsider.connect();

  a.emit('webrtc:offer', { to: b.id, sdp: { type: 'offer', sdp: 'v=0...' }, polite: false });

  assert.equal(seenB.length, 1, 'peer receives the offer');
  assert.equal(seenB[0].from, a.id, 'sender identity is stamped');
  assert.equal(seenB[0].fromRole, 'interviewer', 'role travels with the signal');
  assert.equal(seenOutsider.length, 0, 'a different room never sees it');
});

test('broadcast: targeted signals are ignored by a third peer in the same room', async () => {
  const fake = makeFakeSupabase();
  const factory = async () => fake;

  const a = new RealtimeSignaling({ roomCode: 'R3', role: 'interviewer', name: 'Ada', clientFactory: factory });
  const b = new RealtimeSignaling({ roomCode: 'R3', role: 'candidate', name: 'Grace', clientFactory: factory });
  const c = new RealtimeSignaling({ roomCode: 'R3', role: 'candidate', name: 'Linus', clientFactory: factory });

  const seenB = [];
  const seenC = [];
  b.on('webrtc:ice', (p) => seenB.push(p));
  c.on('webrtc:ice', (p) => seenC.push(p));

  await a.connect();
  await b.connect();
  await c.connect();

  a.emit('webrtc:ice', { to: b.id, candidate: { candidate: 'candidate:1 1 udp ...' } });
  await settleIce();

  assert.equal(seenB.length, 1);
  assert.equal(seenB[0].candidates.length, 1, 'a single candidate arrives batched');
  assert.equal(seenC.length, 0, 'C is not the addressee and must stay silent');
});

test('non-signalling events are never relayed', async () => {
  const fake = makeFakeSupabase();
  const factory = async () => fake;
  const a = new RealtimeSignaling({ roomCode: 'R4', role: 'interviewer', name: 'Ada', clientFactory: factory });
  const b = new RealtimeSignaling({ roomCode: 'R4', role: 'candidate', name: 'Grace', clientFactory: factory });
  const seen = [];
  b.on('chat:send', (p) => seen.push(p));
  await a.connect();
  await b.connect();
  a.emit('chat:send', { body: 'hello' });
  assert.equal(seen.length, 0, 'chat must not ride the signalling channel');
});

test('media state is published through presence and survives later updates', async () => {
  const fake = makeFakeSupabase();
  const factory = async () => fake;
  const a = new RealtimeSignaling({ roomCode: 'R5', role: 'interviewer', name: 'Ada', clientFactory: factory });
  const b = new RealtimeSignaling({ roomCode: 'R5', role: 'candidate', name: 'Grace', clientFactory: factory });

  let last = [];
  b.on('presence:sync', ({ participants }) => {
    last = participants;
  });

  await a.connect();
  await b.connect();
  a.updatePresence({ cameraOn: false, micOn: true });
  await Promise.resolve();

  const ada = last.find((p) => p.socketId === a.id);
  assert.ok(ada, 'A is in the last sync');
  assert.equal(ada.cameraOn, false, 'camera state is visible to the peer');
});

test('MeshManager wires the transport without knowing it is not a socket', async () => {
  const fake = makeFakeSupabase();
  const factory = async () => fake;
  const a = new RealtimeSignaling({ roomCode: 'R6', role: 'interviewer', name: 'Ada', clientFactory: factory });
  const b = new RealtimeSignaling({ roomCode: 'R6', role: 'candidate', name: 'Grace', clientFactory: factory });

  const delivered = [];
  await a.connect();
  await b.connect();

  // Exactly what useRoomSession does: forward every signalling event.
  const meshLike = { handleSignal: (event, payload) => delivered.push({ event, payload }) };
  for (const event of ['webrtc:offer', 'webrtc:answer', 'webrtc:ice']) {
    b.on(event, (payload) => meshLike.handleSignal(event, payload));
  }

  a.emit('webrtc:offer', { to: b.id, sdp: { type: 'offer', sdp: 'x' } });
  a.emit('webrtc:ice', { to: b.id, candidate: { candidate: 'c' } });
  await settleIce();

  assert.deepEqual(
    delivered.map((d) => d.event),
    ['webrtc:offer', 'webrtc:ice'],
    'signals arrive at the mesh entry point in order',
  );
  assert.equal(delivered[0].payload.fromRole, 'interviewer');
});

test('disconnect stops delivery', async () => {
  const fake = makeFakeSupabase();
  const factory = async () => fake;
  const a = new RealtimeSignaling({ roomCode: 'R7', role: 'interviewer', name: 'Ada', clientFactory: factory });
  const b = new RealtimeSignaling({ roomCode: 'R7', role: 'candidate', name: 'Grace', clientFactory: factory });
  const seen = [];
  b.on('webrtc:offer', (p) => seen.push(p));
  await a.connect();
  await b.connect();
  await a.disconnect();
  a.emit('webrtc:offer', { to: b.id, sdp: {} });
  assert.equal(seen.length, 0, 'a closed transport emits nothing');
});

test('candidates are coalesced to respect the Realtime message budget', async () => {
  const fake = makeFakeSupabase();
  const factory = async () => fake;
  const a = new RealtimeSignaling({ roomCode: 'R8', role: 'interviewer', name: 'Ada', clientFactory: factory });
  const b = new RealtimeSignaling({ roomCode: 'R8', role: 'candidate', name: 'Grace', clientFactory: factory });
  const batches = [];
  b.on('webrtc:ice', (p) => batches.push(p));

  await a.connect();
  await b.connect();

  // A realistic burst: host candidates, srflx, relay, across two m-lines.
  for (let i = 0; i < 12; i += 1) {
    a.emit('webrtc:ice', { to: b.id, candidate: { candidate: `candidate:${i} 1 udp`, sdpMid: '0' } });
  }
  await settleIce();

  assert.equal(batches.length, 1, '12 candidates become a single message');
  assert.equal(batches[0].candidates.length, 12, 'none are dropped');
  assert.equal(batches[0].to, b.id, 'the addressee is preserved');
});

test('the channel is private, so migration 0004 policy actually applies', async () => {
  const fake = makeFakeSupabase();
  const transport = new RealtimeSignaling({
    roomCode: 'R9',
    role: 'interviewer',
    name: 'Ada',
    clientFactory: async () => fake,
  });
  await transport.connect();
  const channel = [...fake.topics.get('sparkpad:room:R9')][0];
  assert.ok(channel, 'the transport opened a channel for the room topic');
  assert.equal(channel.config?.config?.private, true, 'private: true is what enables RLS');
  assert.equal(channel.topic, 'sparkpad:room:R9', 'topic matches the policy prefix');
});

test('a failed channel is rejoined instead of leaving the room silent', async () => {
  // Supabase retries the websocket but does not rejoin a channel whose
  // subscribe callback reported an error. Left unhandled, the room is joined
  // only in appearance: presence stays empty, no offer is exchanged, and the
  // user sees "the call never connects". The transport must rejoin by itself.
  const statuses = [];
  const channels = [];
  let subscribeCount = 0;
  const fake = makeFakeSupabase();
  const flaky = {
    ...fake,
    channel(topic, config) {
      subscribeCount += 1;
      const ch = fake.channel(topic, config);
      const realSubscribe = ch.subscribe.bind(ch);
      ch.subscribe = async (cb) => {
        // First attempt fails the way a refused private channel does, then the
        // retry succeeds — the exact shape of the production incident.
        if (subscribeCount === 1) {
          cb?.('CHANNEL_ERROR', { message: 'boom' });
          return ch;
        }
        return realSubscribe(cb);
      };
      channels.push(ch);
      return ch;
    },
  };

  const transport = new RealtimeSignaling({
    roomCode: 'RETRY1',
    token: 'tok',
    role: 'candidate',
    name: 'Grace',
    clientFactory: async () => flaky,
    onStatus: (state) => statuses.push(state),
  });
  await transport.connect();

  assert.equal(
    statuses[0],
    'reconnecting',
    'a routine failure is announced as reconnecting, not as a dead room',
  );
  assert.equal(
    statuses.includes('error'),
    false,
    'one failed subscribe is not reported as a permanent failure',
  );

  // The retry is on a timer; wait for it rather than asserting on internals.
  await new Promise((resolve) => setTimeout(resolve, 1600));
  assert.equal(statuses.includes('connected'), true, 'the room comes back on its own');
  assert.ok(subscribeCount >= 2, 'a fresh channel was created for the retry');
  assert.equal(transport.connected, true);
  await transport.disconnect();
});
