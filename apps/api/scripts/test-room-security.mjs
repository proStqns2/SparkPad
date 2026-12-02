// HTTP + Socket.IO security checks against a live SparkPad engine:
// BASE=http://127.0.0.1:3000 npm run test:security --workspace @sparkpad/api
import { io } from 'socket.io-client';
import { PROTOCOL_VERSION } from 'sparkpad-shared/events';

// Load the repository secret before dynamically importing the signer; this
// script must mint a deliberately ownerless legacy token for regression checks.
await import('../server/config.js');
const { signToken } = await import('@sparkpad/ai/tokens');

const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const results = [];

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition) });
  console.log(`  ${condition ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function connect(token, protocolVersion = PROTOCOL_VERSION) {
  const socket = io(BASE, {
    auth: { token, protocolVersion },
    transports: ['websocket'],
    reconnection: false,
    timeout: 4_000,
  });
  socket.protocolPackets = [];
  socket.on('room:protocol', (packet) => socket.protocolPackets.push(packet));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error('socket connection timed out'));
    }, 5_000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      socket.close();
      reject(error);
    });
  });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const created = await request('/api/rooms', {
  method: 'POST',
  body: { title: 'Room access security', language: 'python', problemId: 'longest-substring-without-repeating-characters', userId: 'host-123', name: 'Host' },
});
if (created.status !== 201 || !created.data?.token) {
  throw new Error(`Room creation failed (${created.status}): ${JSON.stringify(created.data)}`);
}
const { roomCode, token: ownerToken } = created.data;
const roomPath = `/api/rooms/${encodeURIComponent(roomCode)}/join`;

const forgedInterviewer = await request(roomPath, {
  method: 'POST',
  body: { role: 'interviewer', userId: 'host-123', name: 'Impersonator' },
});
check('role and userId in an unsigned body cannot claim interviewer', forgedInterviewer.status === 403, `HTTP ${forgedInterviewer.status}`);

const candidate = await request(roomPath, {
  method: 'POST',
  body: { role: 'candidate', userId: 'host-123', name: 'Candidate' },
});
check('a candidate cannot claim the creator identity', candidate.status === 200 && candidate.data?.role === 'candidate');

const candidateEscalation = await request(roomPath, {
  method: 'POST',
  token: candidate.data?.token,
  body: { role: 'interviewer', userId: 'host-123', name: 'Candidate' },
});
check('a candidate room token cannot be upgraded by changing the requested role', candidateEscalation.status === 403, `HTTP ${candidateEscalation.status}`);

const ownerRejoin = await request(roomPath, {
  method: 'POST',
  token: ownerToken,
  body: { role: 'interviewer', name: 'Host' },
});
check('same-room signed owner token can reclaim interviewer access', ownerRejoin.status === 200 && ownerRejoin.data?.role === 'interviewer');

const legacyInterviewerToken = signToken({
  room: roomCode,
  role: 'interviewer',
  name: 'Legacy forged seat',
  owner: false,
  isHost: false,
});
const legacyEnd = await request(`/api/rooms/${encodeURIComponent(roomCode)}/end`, {
  method: 'POST',
  token: legacyInterviewerToken,
});
check('ownerless legacy interviewer tokens cannot end a room', legacyEnd.status === 403, `HTTP ${legacyEnd.status}`);

const publicProblem = await request('/api/problems/longest-substring-without-repeating-characters');
const hiddenCases = (publicProblem.data?.testCases || []).filter((testCase) => testCase.hidden);
check('public problem detail never returns reference solution', publicProblem.status === 200 && publicProblem.data?.solution === null);
check('hidden test inputs and expected outputs are redacted', hiddenCases.every((testCase) => !('stdin' in testCase) && !('expectedStdout' in testCase)));

const candidateSolution = await request('/api/problems/longest-substring-without-repeating-characters/solution', { token: candidate.data?.token });
const ownerSolution = await request('/api/problems/longest-substring-without-repeating-characters/solution', { token: ownerToken });
check('candidate cannot fetch a reference solution', candidateSolution.status === 403, `HTTP ${candidateSolution.status}`);
check('room owner can fetch the private reference solution', ownerSolution.status === 200 && Boolean(ownerSolution.data?.solution));

const otherRoom = await request('/api/rooms', {
  method: 'POST',
  body: { title: 'Second room', language: 'python', name: 'Other host' },
});
const crossRoom = await request(`/api/rooms/${encodeURIComponent(otherRoom.data.roomCode)}/join`, {
  method: 'POST',
  token: ownerToken,
  body: { role: 'interviewer', name: 'Host' },
});
check('an owner token is scoped to its own room', crossRoom.status === 403, `HTTP ${crossRoom.status}`);

const crossRoomState = await request(`/api/rooms/${encodeURIComponent(otherRoom.data.roomCode)}`, { token: ownerToken });
const crossRoomEnd = await request(`/api/rooms/${encodeURIComponent(otherRoom.data.roomCode)}/end`, {
  method: 'POST',
  token: ownerToken,
});
const crossRoomExecute = await request('/api/execute', {
  method: 'POST',
  token: candidate.data.token,
  body: {
    language: 'python',
    source: 'print(1)',
    stdin: '',
    roomCode: otherRoom.data.roomCode,
  },
});
check('HTTP state, lifecycle and execution routes reject cross-room token use',
  crossRoomState.status === 403 && crossRoomEnd.status === 403 && crossRoomExecute.status === 403,
  `state=${crossRoomState.status} end=${crossRoomEnd.status} execute=${crossRoomExecute.status}`);

const [ownerSocket, candidateSocket, otherRoomSocket] = await Promise.all([
  connect(ownerToken),
  connect(candidate.data.token),
  connect(otherRoom.data.token),
]);
await wait(50);
check(
  'Socket.IO clients negotiate the shared application protocol',
  ownerSocket.protocolPackets[0]?.compatible === true &&
    ownerSocket.protocolPackets[0]?.negotiatedVersion === PROTOCOL_VERSION,
);

const incompatibleProtocolError = await new Promise((resolve) => {
  const socket = io(BASE, {
    auth: { token: ownerToken, protocolVersion: PROTOCOL_VERSION + 1 },
    transports: ['websocket'],
    reconnection: false,
    timeout: 4_000,
  });
  const timer = setTimeout(() => {
    socket.close();
    resolve(null);
  }, 5_000);
  socket.once('connect_error', (error) => {
    clearTimeout(timer);
    socket.close();
    resolve(error);
  });
});
check(
  'unsupported Socket.IO application protocol versions are refused during handshake',
  incompatibleProtocolError?.message === 'unsupported_protocol',
);

let sameRoomSignal = null;
let crossRoomSignal = null;
let candidateActionError = null;
let candidateHintError = null;
let candidateHintReveal = null;
let unsupportedEventError = null;
candidateSocket.on('webrtc:offer', (payload) => { sameRoomSignal = payload; });
otherRoomSocket.on('webrtc:offer', (payload) => { crossRoomSignal = payload; });
candidateSocket.on('hint:revealed', (payload) => { candidateHintReveal = payload; });
candidateSocket.on('error:action', (payload) => {
  candidateActionError = payload;
  if (payload?.message === 'Interviewer-only action.') candidateHintError = payload;
  if (payload?.message === 'Unsupported action.') unsupportedEventError = payload;
});

ownerSocket.emit('webrtc:offer', {
  to: candidateSocket.id,
  from: 'forged-socket-id',
  fromRole: 'candidate',
  sdp: { type: 'offer', sdp: 'v=0\\r\\n' },
});
await wait(150);
check(
  'same-room WebRTC signal is relayed with server-authenticated sender identity',
  sameRoomSignal?.from === ownerSocket.id && sameRoomSignal?.fromRole === 'interviewer',
);

ownerSocket.emit('webrtc:offer', {
  to: otherRoomSocket.id,
  sdp: { type: 'offer', sdp: 'v=0\\r\\n' },
});
await wait(150);
check('a peer in another room cannot receive a targeted WebRTC signal', crossRoomSignal === null);

candidateSocket.emit('hint:send', {
  problemId: 'longest-substring-without-repeating-characters',
  index: 0,
});
await wait(100);
check('candidate sockets cannot reveal interviewer-only hints',
  Boolean(candidateHintError) && candidateHintReveal === null);

candidateSocket.emit('notes:update', { content: 'unsupported extension' });
await wait(100);
check('unregistered Socket.IO extensions are rejected explicitly, not silently ignored',
  unsupportedEventError?.message === 'Unsupported action.');

candidateSocket.emit('timer:control', { action: 'start', seconds: 60 });
await wait(100);
check('candidate socket cannot invoke interviewer-only actions', Boolean(candidateActionError));

let legacySocketRejected = false;
try {
  const legacySocket = await connect(legacyInterviewerToken);
  legacySocket.close();
} catch (error) {
  legacySocketRejected = String(error.message).includes('interviewer_owner_required');
}
check('ownerless legacy interviewer token cannot connect to privileged socket channels', legacySocketRejected);

ownerSocket.disconnect();
candidateSocket.disconnect();
otherRoomSocket.disconnect();

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} room security checks passed`);
process.exit(failed.length ? 1 : 0);
