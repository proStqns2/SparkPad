import test from 'node:test';
import assert from 'node:assert/strict';
import { mintRoomToken, verifyToken } from '@sparkpad/ai';
import { GET as listProblems } from '../src/app/api/problems/route.js';
import { GET as getProblem } from '../src/app/api/problems/[id]/route.js';
import { GET as getSolution } from '../src/app/api/problems/[id]/solution/route.js';
import { POST as joinRoom } from '../src/app/api/rooms/[roomCode]/join/route.js';

async function json(response) {
  return { status: response.status, body: await response.json() };
}

function postRequest(code, body, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request(`https://sparkpad.test/api/rooms/${code}/join`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

test('serverless problem catalog returns safe list cards and searchable facets', async () => {
  const plain = await json(await listProblems(new Request('https://sparkpad.test/api/problems')));
  assert.ok(Array.isArray(plain.body));
  assert.ok(plain.body.length > 0);
  assert.ok(plain.body.every((item) => !('statement' in item) && !('hints' in item) && !('testCases' in item) && !('solution' in item)));

  const filtered = await json(await listProblems(new Request('https://sparkpad.test/api/problems?q=anagram&difficulty=Medium')));
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.total, 1);
  assert.equal(filtered.body.items[0].id, 'group-anagrams');
  assert.ok(filtered.body.facets.difficulty.length > 0);
});

test('serverless problem detail redacts hint text, hidden fixtures and solutions', async () => {
  const result = await json(await getProblem(new Request('https://sparkpad.test/api/problems/longest-substring'), {
    params: { id: 'longest-substring-without-repeating-characters' },
  }));
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.hints, []);
  assert.ok(result.body.hintCount > 0);
  assert.equal(result.body.solution, null);
  assert.ok(result.body.testCases.filter((item) => item.hidden).every((item) => !('stdin' in item) && !('expectedStdout' in item)));

  const missing = await json(await getProblem(new Request('https://sparkpad.test/api/problems/missing'), { params: { id: 'missing' } }));
  assert.equal(missing.status, 404);
});

test('serverless join refuses unsigned interviewer roles and candidate-token upgrades', async () => {
  const unsigned = await json(await joinRoom(
    postRequest('K7M2P9Q', { role: 'interviewer', userId: 'host-123' }),
    { params: { roomCode: 'K7M2P9Q' } },
  ));
  assert.equal(unsigned.status, 403);

  const candidate = await json(await joinRoom(
    postRequest('K7M2P9Q', { role: 'candidate', userId: 'host-123' }),
    { params: { roomCode: 'K7M2P9Q' } },
  ));
  assert.equal(candidate.status, 200);
  assert.equal(candidate.body.role, 'candidate');

  const escalated = await json(await joinRoom(
    postRequest('K7M2P9Q', { role: 'interviewer', userId: 'host-123' }, candidate.body.token),
    { params: { roomCode: 'K7M2P9Q' } },
  ));
  assert.equal(escalated.status, 403);
});

test('serverless owner token can rejoin only its room and preserves owner capability', async () => {
  const owner = mintRoomToken({ code: 'K7M2P9Q', role: 'interviewer', userId: 'host-123', owner: true });
  const rejoin = await json(await joinRoom(
    postRequest('K7M2P9Q', { role: 'interviewer', name: 'Host' }, owner.token),
    { params: { roomCode: 'K7M2P9Q' } },
  ));
  assert.equal(rejoin.status, 200);
  assert.equal(rejoin.body.role, 'interviewer');
  assert.equal(verifyToken(rejoin.body.token)?.owner, true);

  const crossRoom = await json(await joinRoom(
    postRequest('D4TH3R9', { role: 'interviewer', name: 'Host' }, owner.token),
    { params: { roomCode: 'D4TH3R9' } },
  ));
  assert.equal(crossRoom.status, 403);
});

test('reference-solution route requires a signed owner token and returns private material only', async () => {
  const candidate = mintRoomToken({ code: 'K7M2P9Q', role: 'candidate', name: 'Candidate' });
  const denied = await json(await getSolution(
    new Request('https://sparkpad.test/api/problems/longest-substring/solution', {
      headers: { authorization: `Bearer ${candidate.token}` },
    }),
    { params: { id: 'longest-substring-without-repeating-characters' } },
  ));
  assert.equal(denied.status, 403);

  const owner = mintRoomToken({ code: 'K7M2P9Q', role: 'interviewer', name: 'Host', owner: true });
  const allowed = await json(await getSolution(
    new Request('https://sparkpad.test/api/problems/longest-substring/solution', {
      headers: { authorization: `Bearer ${owner.token}` },
    }),
    { params: { id: 'longest-substring-without-repeating-characters' } },
  ));
  assert.equal(allowed.status, 200);
  assert.match(allowed.body.solution.python, /def longest_unique/);
  assert.equal('testCases' in allowed.body, false);
});
