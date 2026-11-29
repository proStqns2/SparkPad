// Tests for the shared AI layer. Everything here runs with NO provider key, on
// purpose: that is the state of a fresh clone and of any deployment where the
// operator has not added OPENROUTER_API_KEY yet. The product promises to stay
// useful in that state, so it is the state we assert on.
import test from 'node:test';
import assert from 'node:assert/strict';

import { signToken, verifyToken, tokenFromHeaders, authorizeToken, ownsParticipant } from '../src/tokens.js';
import { analyzeCode } from '../src/analyze.js';
import { AGENTS, AGENT_LIST, runAgent, runAgentStream } from '../src/agents.js';
import { aiStatus, isConfigured } from '../src/provider.js';
import { sseFrame, pumpAgentStream, SSE_HEADERS } from '../src/sse.js';
import { wrapWav } from '../src/audio.js';
import { consumeBudget, setBudgetStore, aiUsage } from '../src/budget.js';
import {
  ALPHABET,
  ROOM_CODE_PATTERN,
  capabilities,
  generateCode,
  isValidCode,
  mintRoomToken,
  normalizeCode,
  roomSummary,
} from '../src/rooms.js';

const claims = { room: 'HSTR42B', role: 'candidate', name: 'Ada', userId: 'u1' };

test('a signed token verifies and carries uppercase room + role', () => {
  const token = verifyToken(signToken(claims));
  assert.ok(token, 'a freshly signed token must verify');
  assert.equal(token.room, 'HSTR42B');
  assert.equal(token.role, 'candidate');
  assert.equal(token.name, 'Ada');
});

test('a tampered payload does not verify', () => {
  const token = signToken(claims);
  const [payload, sig] = token.split('.');
  // Flip one character of the payload; the signature is now wrong.
  const forged = `${payload.slice(0, -1)}${payload.slice(-1) === 'A' ? 'B' : 'A'}.${sig}`;
  assert.equal(verifyToken(forged), null);
});

test('an expired token does not verify', () => {
  const token = signToken(claims, -1); // already expired on arrival
  assert.equal(verifyToken(token), null);
});

test('garbage input never throws', () => {
  for (const bad of [null, undefined, '', 'no-dot', '.', 'a.b', 42, {}]) {
    assert.equal(verifyToken(bad), null, `verifyToken(${JSON.stringify(bad)}) should be null`);
  }
});

test('token extraction accepts Bearer and the x-spark-token fallback', () => {
  const token = signToken(claims);
  assert.equal(tokenFromHeaders((n) => (n === 'authorization' ? `Bearer ${token}` : null)), token);
  assert.equal(tokenFromHeaders((n) => (n === 'x-spark-token' ? token : null)), token);
  assert.equal(tokenFromHeaders(() => null), '');
});

test('authorizeToken enforces role and room scope with HTTP-shaped errors', () => {
  const token = signToken({ ...claims, role: 'candidate' });
  const header = (name) => (name === 'authorization' ? `Bearer ${token}` : null);

  assert.equal(authorizeToken({ getHeader: header }).claims.role, 'candidate');

  const wrongRole = authorizeToken({ getHeader: header, roles: ['interviewer'] });
  assert.equal(wrongRole.error.status, 403);

  const wrongRoom = authorizeToken({ getHeader: header, roomParam: 'other1' });
  assert.equal(wrongRoom.error.status, 403);
  assert.match(wrongRoom.error.message, /another room/);

  const missing = authorizeToken({ getHeader: () => null });
  assert.equal(missing.error.status, 401);
});

test('the analyser reports nested loops without any model', () => {
  const scan = analyzeCode({
    source: 'def solve(a):\n    for i in a:\n        for j in a:\n            print(i, j)\n',
    language: 'python',
  });
  assert.ok(scan.metrics.loops >= 2, `expected >=2 loops, got ${scan.metrics.loops}`);
  assert.ok(scan.metrics.nestedLoopDepth >= 2, 'a loop inside a loop is nesting depth 2');
  assert.ok(scan.metrics.estimatedComplexity.includes('O(n'), 'a nested loop must not be called linear');
  assert.ok(Array.isArray(scan.findings) && scan.findings.length > 0, 'nested loops should be flagged');
});

test('the analyser handles an empty file and a non-Python language', () => {
  const empty = analyzeCode({ source: '', language: 'python' });
  assert.equal(empty.metrics.codeLines, 0);
  assert.deepEqual(empty.findings, []);

  const cpp = analyzeCode({ source: 'int main(){ for(int i=0;i<10;i++){} return 0; }', language: 'cpp' });
  assert.ok(cpp.metrics.loops >= 1);
});

test('all four agents are registered and described', () => {
  assert.equal(AGENT_LIST.length, 4);
  assert.deepEqual(AGENT_LIST.map((a) => a.id).sort(), ['architect', 'coach', 'interviewer', 'reviewer']);
  for (const agent of AGENT_LIST) {
    assert.ok(agent.label && agent.blurb, `${agent.id} needs a label and blurb for the UI`);
    assert.ok(['chat', 'review'].includes(agent.tier), `${agent.id} has an unknown tier`);
    assert.equal(AGENTS[agent.id], agent);
  }
});

test('with no key every agent still answers, streamed or not', async () => {
  const context = {
    language: 'python',
    entry: 'solution.py',
    source: 'def f(a):\n    for i in a:\n        for j in a:\n            pass\n',
    problem: null,
    runs: [],
    message: '',
    hintLevel: 1,
    role: 'candidate',
  };

  for (const agentId of Object.keys(AGENTS)) {
    const result = await runAgent({ agentId, context });
    assert.equal(result.offline, true, `${agentId} should degrade to the analyser`);
    assert.equal(result.model, 'sparkpad/local-analysis');
    assert.ok(result.text.length > 40, `${agentId} returned a stub instead of an answer`);

    let streamed = '';
    for await (const event of runAgentStream({ agentId, context })) {
      if (event.type === 'delta') streamed += event.text;
    }
    assert.ok(streamed.length > 40, `${agentId} streamed nothing`);
  }
});

test('an unknown agent is rejected, not guessed at', async () => {
  await assert.rejects(
    () => runAgent({ agentId: 'nonexistent', context: { source: '' } }),
    (error) => error.status === 400 && error.code === 'unknown_agent',
  );
});

test('the capability probe is honest about having no key', () => {
  const status = aiStatus();
  assert.equal(status.configured, isConfigured());
  assert.equal(status.streaming, true, 'streaming is supported offline too — it is chunked locally');
  assert.equal(status.speech.format, 'pcm');
  assert.equal(status.speech.sampleRate, 24_000);
  assert.deepEqual(status.agents, ['interviewer', 'reviewer', 'coach', 'architect']);
});

test('SSE frames are single-line `data:` records terminated by a blank line', () => {
  const frame = sseFrame({ type: 'delta', text: 'line one\nline two' });
  assert.ok(frame.startsWith('data: '));
  assert.ok(frame.endsWith('\n\n'));
  // Newlines inside the payload are escaped by JSON, so the frame stays valid.
  assert.equal(frame.split('\n\n').length, 2);
  assert.equal(JSON.parse(frame.slice(6)).text, 'line one\nline two');
});

test('pumpAgentStream forwards events and converts a failure into an error frame', async () => {
  const frames = [];
  async function* ok() {
    yield { type: 'meta', model: 'test-model' };
    yield { type: 'delta', text: 'hello ' };
    yield { type: 'delta', text: 'world' };
    yield { type: 'done' };
  }
  const result = await pumpAgentStream(ok(), { write: (f) => frames.push(f) });
  assert.equal(result.text, 'hello world');
  assert.equal(result.model, 'test-model');

  async function* boom() {
    yield { type: 'delta', text: 'partial' };
    throw Object.assign(new Error('upstream died'), { code: 'unreachable' });
  }
  const frames2 = [];
  const failed = await pumpAgentStream(boom(), { write: (f) => frames2.push(f) });
  assert.equal(failed.text, 'partial', 'the partial answer must survive the failure');
  const last = JSON.parse(frames2.at(-1).slice(6));
  assert.equal(last.type, 'error');
  assert.equal(last.code, 'unreachable');
});

test('a stream budget stops a runaway answer instead of being killed mid-token', async () => {
  async function* slow() {
    for (let i = 0; i < 100; i += 1) {
      yield { type: 'delta', text: 'x' };
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
  const frames = [];
  const result = await pumpAgentStream(slow(), { write: (f) => frames.push(f), budgetMs: 25 });
  assert.equal(result.truncated, true);
  assert.ok(result.text.length < 100, 'the budget must cut the answer short');
});

test('wrapWav produces a playable 44-byte RIFF header', () => {
  const pcm = Buffer.alloc(200, 1);
  const wav = wrapWav(pcm, 24_000);
  assert.equal(wav.length, pcm.length + 44);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(4), 36 + pcm.length);
  assert.equal(wav.readUInt16LE(22), 1, 'mono');
  assert.equal(wav.readUInt32LE(24), 24_000);
  assert.equal(wav.readUInt32LE(40), pcm.length);
});

test('the budget guard stops at the limit and can be swapped out', () => {
  // The store enforces its own ceiling here. consumeBudget always passes the
  // configured hourly limit (400 by default), so a fake that trusted that
  // argument would never reach its boundary.
  const limit = 3;
  let used = 0;
  setBudgetStore({
    consume() {
      used += 1;
      return used > limit
        ? { ok: false, remaining: 0, resetAt: Date.now() + 60_000 }
        : { ok: true, remaining: limit - used };
    },
    peek() {
      return { used };
    },
  });
  for (let i = 0; i < limit; i += 1) assert.equal(consumeBudget('room').ok, true, `call ${i + 1} should be allowed`);
  assert.equal(consumeBudget('room').ok, false, 'the call past the limit must be refused');
  assert.equal(aiUsage('room').used, limit + 1);

  // Swapping the store back restores the default in-memory window.
  setBudgetStore(null);
  assert.equal(consumeBudget('fresh-room').ok, true);
});

test('the shared config tolerates an empty environment', async () => {
  const { config } = await import('../src/config.js');
  assert.equal(typeof config.ai.maxRequestsPerHour, 'number');
  assert.ok(config.ai.baseUrl.startsWith('https://'), 'the provider base URL must be absolute');
  assert.equal(config.ai.baseUrl.endsWith('/'), false, 'a trailing slash would double up in the path');
  assert.ok(config.ai.chatModel && config.ai.reviewModel, 'both model tiers must default to something');
  assert.equal(typeof config.secret, 'string');
});

// ── Rooms ───────────────────────────────────────────────────────────────────

test('generated room codes always satisfy the shared pattern', () => {
  for (let i = 0; i < 500; i += 1) {
    const code = generateCode();
    assert.equal(code.length, 7);
    assert.ok(ROOM_CODE_PATTERN.test(code), `generated "${code}" violates the pattern`);
    assert.ok(isValidCode(code));
  }
});

test('the alphabet matches the database CHECK constraint', () => {
  // Same rule as migration 0002 and ROOM_CODE_PATTERN in @sparkpad/database.
  for (const char of ALPHABET) {
    assert.doesNotMatch(char, /[ILO01]/, `"${char}" is ambiguous and must not appear in a code`);
    // The class is the alphabet itself; a single character must match it.
    const charClass = `[${ALPHABET.replace(/[-\\\]^]/g, '\\$&')}]`;
    assert.ok(new RegExp(`^${charClass}$`).test(char), `"${char}" is not in the alphabet's own class`);
  }
  assert.equal(ALPHABET.length, 31);
});

test('codes are normalised and validated before anything is minted', () => {
  assert.equal(normalizeCode('  ab3d4ef '), 'AB3D4EF');
  assert.ok(isValidCode('ab3d4ef'));
  assert.equal(isValidCode('ABC'), false, 'too short');
  assert.equal(isValidCode('ABCDEFGHJKLMN'), false, 'too long');
  assert.equal(isValidCode('ABCDEFO'), false, 'contains an O');
  assert.equal(isValidCode('abcdef1'), false, 'contains a 1');
  assert.equal(isValidCode(''), false);
  assert.equal(isValidCode(null), false);
});

test('a minted room token verifies and carries the role it was asked for', () => {
  const owner = mintRoomToken({ code: 'hstr42b', role: 'interviewer', userId: 'u1', name: 'Ada', owner: true });
  const claims = verifyToken(owner.token);
  assert.equal(claims.room, 'HSTR42B', 'the room code must be upper-cased into the claim');
  assert.equal(claims.role, 'interviewer');
  assert.equal(claims.owner, true);
  assert.equal(claims.isHost, true);

  const candidate = mintRoomToken({ code: 'HSTR42B', role: 'candidate', name: 'Grace' });
  assert.equal(verifyToken(candidate.token).role, 'candidate');
  // An anonymous caller can never mint themselves the owner seat.
  assert.equal(verifyToken(candidate.token).owner, false);
});

test('the room summary matches the shape the UI renders', () => {
  const summary = roomSummary({ code: 'HSTR42B', title: 'Frontend engineer', language: 'python' });
  for (const key of ['code', 'title', 'language', 'status', 'participants', 'files']) {
    assert.ok(key in summary, `the UI reads room.${key}`);
  }
  assert.equal(summary.status, 'waiting');
  assert.equal(roomSummary({ code: 'X', title: '' }).title, 'Untitled interview');
});

test('capabilities are honest when nothing is configured', () => {
  const caps = capabilities();
  assert.equal(caps.server, 'next');
  assert.equal(caps.rooms, true, 'stateless rooms always work — they are signed tokens');
  // In this sandbox there is no socket URL and no provider key.
  assert.equal(typeof caps.realtime, 'boolean');
  assert.equal(typeof caps.ai, 'boolean');
  assert.equal(caps.aiOffline, !caps.ai);
  // Collaboration must never be advertised without a realtime transport.
  if (!caps.realtime) assert.equal(caps.collaboration, false);
});

test('the capabilities contract stays internally consistent', () => {
  const caps = capabilities();

  // Exactly one transport is named, and it explains the rest.
  assert.ok(['socket', 'supabase', 'none'].includes(caps.signaling), 'signaling is a known transport');
  assert.equal(caps.signaling === 'socket', caps.realtime, 'socket means realtime is on');
  assert.equal(caps.calls, caps.signaling !== 'none', 'a call needs some transport');
  assert.equal(caps.presence, caps.calls, 'presence rides the same channel as the call');

  // Calls over Supabase Realtime must never imply a shared document: that
  // needs the engine, and the UI tells the user the editor is local.
  assert.equal(caps.collaboration, caps.realtime);

  // Execution needs a server to run code on.
  if (!caps.realtime && !process.env.EXECUTION_URL) assert.equal(caps.execution, false);

  // A Next-only deployment with no engine must still be able to answer for
  // itself: rooms are signed tokens, so that flag is always true.
  assert.equal(caps.rooms, true);
});

test('ICE configuration is honest about relay availability', async () => {
  const { clientIceServers, iceCapabilities } = await import('../src/rooms.js');

  const original = {
    turn: process.env.TURN_URL,
    pubTurn: process.env.NEXT_PUBLIC_TURN_URL,
    stun: process.env.NEXT_PUBLIC_STUN_URLS,
  };
  try {
    // No TURN anywhere: STUN defaults, and the deployment says so.
    delete process.env.TURN_URL;
    delete process.env.NEXT_PUBLIC_TURN_URL;
    delete process.env.NEXT_PUBLIC_STUN_URLS;
    const bare = clientIceServers();
    assert.ok(bare.length >= 1, 'there is always at least one STUN server');
    assert.equal(iceCapabilities(bare).relay, false);
    assert.deepEqual(
      bare.map((s) => s.urls),
      ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
      'the two public STUN servers from the spec',
    );

    // Server-only names work too, so credentials can stay out of the bundle.
    process.env.TURN_URL = 'turn:relay.example.com:3478';
    process.env.TURN_USERNAME = 'u';
    process.env.TURN_CREDENTIAL = 'p';
    const withTurn = clientIceServers();
    const caps = iceCapabilities(withTurn);
    assert.equal(caps.relay, true, 'a turn: URL means the deployment can relay');
    assert.equal(caps.turnCount, 1);
    const turn = withTurn.find((s) => String(s.urls).startsWith('turn'));
    assert.equal(turn.username, 'u');
    assert.equal(turn.credential, 'p');

    // Several URLs collapse into one credentials entry (one relay, two ports).
    process.env.TURN_URL = 'turn:relay.example.com:443?transport=tcp,turn:relay.example.com:3478';
    const multi = clientIceServers().find((s) => String(s.urls).startsWith('turn') || Array.isArray(s.urls));
    assert.ok(Array.isArray(multi.urls), 'both transports are advertised');
    assert.equal(multi.urls.length, 2);
  } finally {
    for (const [key, value] of [
      ['TURN_URL', original.turn],
      ['NEXT_PUBLIC_TURN_URL', original.pubTurn],
      ['NEXT_PUBLIC_STUN_URLS', original.stun],
      ['TURN_USERNAME', undefined],
      ['TURN_CREDENTIAL', undefined],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('a closing tab can authenticate with a body token, and only its own socket', async () => {
  // `navigator.sendBeacon` cannot set headers. This is the shape it actually
  // sends: a JSON body carrying both the token and the socket that is going
  // away. A header-less request is otherwise a 401 and the peer waits out the
  // presence TTL — the bug this contract exists to prevent.
  const token = signToken({ room: 'ABC234', role: 'candidate', name: 'Candidate', userId: 'u-1' });
  const claims = { room: 'ABC234', role: 'candidate', name: 'Candidate', userId: 'u-1' };

  const beacon = authorizeToken({ getHeader: () => null, bodyToken: token, roomParam: 'ABC234' });
  assert.equal(beacon.error, undefined, 'a body token is accepted when no header is present');
  assert.equal(beacon.claims.name, 'Candidate');

  // A header still wins, so an ordinary fetch behaves exactly as before.
  const viaHeader = authorizeToken({
    getHeader: (name) => (name === 'authorization' ? `Bearer ${token}` : null),
    bodyToken: 'forged.token',
  });
  assert.equal(viaHeader.claims.role, 'candidate');

  assert.equal(authorizeToken({ getHeader: () => null, bodyToken: 'abc.def' }).error.status, 401);
  assert.equal(authorizeToken({ getHeader: () => null }).error.status, 401);

  // Ownership: name + role + user id all have to match, so knowing a socket id
  // is not enough to evict its owner.
  const socket = { name: 'Candidate', role: 'candidate', userId: 'u-1' };
  assert.equal(ownsParticipant(socket, claims), true);
  assert.equal(ownsParticipant(socket, { ...claims, userId: 'u-2' }), false, 'same name, different account');
  assert.equal(ownsParticipant({ ...socket, role: 'interviewer' }, claims), false);
  assert.equal(ownsParticipant({ ...socket, name: 'Someone else' }, claims), false);
  assert.equal(ownsParticipant(null, claims), false);
  assert.equal(ownsParticipant(socket, null), false);
  // A guest has no user id; two guests with the same display name are not equal
  // to a signed-in account that happens to share it.
  assert.equal(ownsParticipant({ ...socket, userId: null }, claims), false);
});
