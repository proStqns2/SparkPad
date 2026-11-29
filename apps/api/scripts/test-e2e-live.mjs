// Live end-to-end check against a running engine: two socket clients in one
// room, verify presence, OT code sync, chat, whiteboard, timer, problem push
// and scratchpad privacy.
import { io } from 'socket.io-client';

const BASE = process.env.BASE || 'http://127.0.0.1:3000';

const post = async (path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} → ${res.status} ${JSON.stringify(json)}`);
  return json;
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(predicate, label, timeout = 6000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await wait(40);
  }
  throw new Error(`timeout waiting for ${label}`);
}

// autoConnect:false so every listener can be attached *before* the server's
// initial `room:state` packet is flushed on connect.
function makeClient(token) {
  const socket = io(BASE, { auth: { token }, transports: ['websocket'], reconnection: false, autoConnect: false });
  socket.on('room:missing', ({ room }) => console.log(`  · room:missing for ${room}`));
  socket.on('error:action', (e) => console.log('  · error:action', e));
  const connected = new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('socket connect timeout')), 8000);
    socket.on('connect', () => {
      clearTimeout(to);
      resolve(socket);
    });
    socket.on('connect_error', (err) => {
      clearTimeout(to);
      reject(err);
    });
  });
  return { socket, connected };
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const created = await post('/api/rooms', { title: 'E2E Interview', language: 'python', name: 'Interviewer' });
const code = created.roomCode;
const ivToken = created.token;
const candJoin = await post(`/api/rooms/${code}/join`, { role: 'candidate', name: 'Candidate' });

const ivClient = makeClient(ivToken);
const candClient = makeClient(candJoin.token);
const iv = ivClient.socket;
const cand = candClient.socket;

const ivState = [];
const candState = [];
const candChat = [];
const ivChat = [];
const candStrokes = [];
let pushedProblem = null;
let timerState = null;
let candSawScratchpad = null;

iv.on('room:state', (p) => ivState.push(p));
cand.on('room:state', (p) => candState.push(p));
cand.on('chat:message', (m) => candChat.push(m));
iv.on('chat:message', (m) => ivChat.push(m));
cand.on('whiteboard:stroke', (s) => candStrokes.push(s));
cand.on('problem:pushed', (p) => {
  pushedProblem = p;
});
iv.on('timer:state', (t) => {
  timerState = t;
});
cand.on('room:state', (p) => {
  if (p.state?.scratchpad) candSawScratchpad = p.state.scratchpad;
});

iv.connect();
cand.connect();
await Promise.all([ivClient.connected, candClient.connected]);
await waitFor(() => ivState.length && candState.length, 'initial room state');
const state = candState[0]?.state;
check('room state delivered to both clients', ivState.length === 1 && candState.length === 1);
check('candidate sees solution + test_cases + notes files', (state?.files || []).length >= 3, JSON.stringify((state?.files || []).map((f) => f.name)));
check('candidate does NOT receive scratchpad', !('scratchpad' in (state || {})) && !candSawScratchpad);
check('candidate does NOT receive evaluation', !('evaluation' in (state || {})));

await waitFor(() => ivState[0] && (ivState[0].state.presence || []).length >= 1, 'presence'); // presence of self

// ── OT code sync ────────────────────────────────────────────────────────────
// Wire protocol (matches src/lib/collabClient.js):
//   code:op      { fileId, op: <full-length op array>, baseRevision }
//   code:ack     { revision }                       → author
//   code:op      { op, revision, author }           → everyone else
// Ops are full-length part arrays: [{type:'retain',n}, {type:'insert',text},
// {type:'delete',n}], with the op tagged via a `sid` property on the array.
const fileId = ivState[0].state.activeFileId || ivState[0].state.files[0].id;
const fileBase = ivState[0].state.files.find((f) => f.id === fileId).content ?? '';


const { applyOp, makeSid } = await import('sparkpad-shared/ot');

let candidateDoc = fileBase;
const acks = [];
const resyncs = [];
iv.on('code:ack', (ack) => acks.push(ack));
cand.on('code:resync', (r) => resyncs.push(r));
cand.on('code:op', (payload) => {
  if (payload?.fileId !== fileId || !payload?.op) return;
  candidateDoc = applyOp(candidateDoc, payload.op);
});

// interviewer appends a comment at the tail of the document
const ivInsert = [{ type: 'retain', n: fileBase.length }, { type: 'insert', text: '\n# added by interviewer\n' }];
ivInsert.sid = makeSid('iv', 1);
iv.emit('code:op', { fileId, op: ivInsert, baseRevision: 0 });
await waitFor(() => acks.length === 1 || resyncs.length, 'interviewer ack');

// candidate inserts at the head, on top of the acked revision
await wait(120);
const candInsert = [{ type: 'insert', text: 'from the candidate\n' }, { type: 'retain', n: fileBase.length + ivInsert[1].text.length }];
candInsert.sid = makeSid('cand', 1);
cand.emit('code:op', { fileId, op: candInsert, baseRevision: acks[0]?.revision ?? 0 });
// An author never receives its own op back — apply it locally, exactly as
// CollabClient.applyLocal does, then wait for the server to confirm revision 2.
candidateDoc = applyOp(candidateDoc, candInsert);
await waitFor(() => candidateDoc.includes('from the candidate'), 'candidate local apply', 4000);
await wait(350);

const serverRoom = await fetch(`${BASE}/api/rooms/${code}`, { headers: { authorization: `Bearer ${ivToken}` } }).then((r) => r.json());
const serverFiles = serverRoom.state?.files || serverRoom.room?.files || [];
const serverDoc = serverFiles.find((f) => f.id === fileId)?.content ?? serverFiles[0]?.content ?? '';
check('engine rejects nothing valid (no resync)', resyncs.length === 0, JSON.stringify(resyncs[0] || null));
check(
  'engine merges both ops into the canonical doc',
  serverDoc.includes('from the candidate') && serverDoc.includes('added by interviewer'),
  JSON.stringify(serverDoc.slice(0, 48)),
);
check(
  'candidate mirror converges with the server doc',
  candidateDoc === serverDoc,
  candidateDoc === serverDoc ? 'identical' : `mirror=${candidateDoc.length}b server=${serverDoc.length}b`,
);
check('engine acknowledges with a monotonic revision', acks[0]?.revision === 1 && acks.every((a) => a.fileId === fileId), `revs=${acks.map((a) => a.revision).join(',')}`);

// ── chat ────────────────────────────────────────────────────────────────────
iv.emit('chat:send', { body: 'Hello from the interviewer' });
await waitFor(() => candChat.some((m) => m.body === 'Hello from the interviewer'), 'chat delivery');
check('chat fans out to the other client', candChat.some((m) => m.body === 'Hello from the interviewer'));

// ── whiteboard ──────────────────────────────────────────────────────────────
const stroke = { id: 's1', tool: 'pen', color: '#00f5d4', width: 3, points: [[0, 0], [10, 10]], author: 'Interviewer' };
iv.emit('whiteboard:stroke', { stroke });
await waitFor(() => candStrokes.some((s) => (s.stroke?.id || s.id) === 's1'), 'whiteboard stroke');
check('whiteboard stroke relays', candStrokes.some((s) => (s.stroke?.id || s.id) === 's1'));

// ── timer ───────────────────────────────────────────────────────────────────
iv.emit('timer:control', { action: 'start', seconds: 600 });
await waitFor(() => timerState !== null, 'timer state');
check('timer control broadcasts state', Boolean(timerState?.running ?? timerState?.timer?.running));

// ── problem push + language boilerplate ─────────────────────────────────────
iv.emit('problem:push', { problemId: 'valid-parentheses', language: 'python' });
await waitFor(() => pushedProblem !== null, 'problem push');
check('problem push reaches candidate', Boolean(pushedProblem?.problem?.title), pushedProblem?.problem?.title);

// ── scratchpad privacy ──────────────────────────────────────────────────────
iv.emit('scratchpad:update', { content: 'Private: candidate struggled with closures.' });
await wait(300);
const candAgain = [];
cand.on('room:state', (p) => candAgain.push(p));
const leaked = candAgain.some((p) => JSON.stringify(p).includes('struggled with closures')) ||
  candSawScratchpad !== null;
check('scratchpad update never leaks to candidate', !leaked);

// ── execution ───────────────────────────────────────────────────────────────
const exec = await fetch(`${BASE}/api/execute`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${ivToken}` },
  body: JSON.stringify({ language: 'python', source: 'print(sum(range(5)))', stdin: '', roomCode: code }),
}).then((r) => r.json());
check('execution returns stdout', String(exec.stdout).trim() === '10', `engine=${exec.engine} time=${exec.timeMs}ms`);
check('execution reports timing + memory fields', typeof exec.timeMs === 'number' && exec.memoryKb !== undefined);

iv.disconnect();
cand.disconnect();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
