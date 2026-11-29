// Live check for the two things a closing tab and a rotating credential need:
//
//   1. `POST /api/rooms/:code/leave` accepts the shape `navigator.sendBeacon`
//      actually sends (no Authorization header, token in the body) and tells the
//      other peer; and it refuses to evict anyone whose socket it cannot prove
//      belongs to the caller.
//   2. `GET /api/ice-servers` reports the same relay state the health probe does.
//
// Run against a live engine:  BASE=http://127.0.0.1:3311 npm run test:leave
import { io } from 'socket.io-client';

const BASE = process.env.BASE || 'http://127.0.0.1:3000';

const post = async (path, body, headers = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(predicate, label, timeout = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await wait(40);
  }
  throw new Error(`timeout waiting for ${label}`);
}

// ── ICE contract ────────────────────────────────────────────────────────────
const ice = await fetch(`${BASE}/api/ice-servers`).then((r) => r.json());
const iceHealth = await fetch(`${BASE}/api/health/ice`).then((r) => r.json());
check('ice-servers lists at least one STUN server', (ice.iceServers || []).length > 0, `stun=${ice.stunCount}`);
check(
  'relay flag agrees between /api/ice-servers and /api/health/ice',
  ice.relay === iceHealth.relay,
  `relay=${ice.relay}`,
);

// ── leave ───────────────────────────────────────────────────────────────────
const created = await post('/api/rooms', { title: 'Leave check', language: 'python', name: 'Interviewer' });
const code = created.json.roomCode;
const joined = await post(`/api/rooms/${code}/join`, { role: 'candidate', name: 'Candidate' });

const makeClient = (token) =>
  io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false, autoConnect: false });
const interviewer = makeClient(created.json.token);
const candidate = makeClient(joined.json.token);
const leftEvents = [];
interviewer.on('presence:left', (payload) => leftEvents.push(payload));

await Promise.all(
  [interviewer, candidate].map(
    (socket) => new Promise((resolve) => { socket.on('connect', resolve); socket.connect(); }),
  ),
);
await wait(400);

// The beacon body: what `navigator.sendBeacon` can send. No header at all.
const beacon = await post(`/api/rooms/${code}/leave`, { socketId: candidate.id, token: joined.json.token });
check('beacon-shaped leave is accepted', beacon.status === 200 && beacon.json?.left === true, JSON.stringify(beacon.json));
await waitFor(() => leftEvents.length > 0, 'presence:left');
check(
  'the other peer is told the socket left',
  leftEvents[0]?.socketId === candidate.id,
  `${leftEvents[0]?.name}`,
);

// A candidate that guesses the interviewer's socket id must not evict them.
const hostile = await post(
  `/api/rooms/${code}/leave`,
  { socketId: interviewer.id },
  { authorization: `Bearer ${joined.json.token}` },
);
await wait(300);
check(
  'a candidate cannot evict a socket it does not own',
  hostile.json?.left === false && leftEvents.length === 1,
  `left=${hostile.json?.left}`,
);

const anonymous = await post(`/api/rooms/${code}/leave`, { socketId: interviewer.id });
check('an unauthenticated leave is refused', anonymous.status === 401, String(anonymous.status));

const forged = await post(`/api/rooms/${code}/leave`, { socketId: interviewer.id, token: 'forged.token' });
check('a forged body token is refused', forged.status === 401, String(forged.status));

interviewer.disconnect();
candidate.disconnect();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
