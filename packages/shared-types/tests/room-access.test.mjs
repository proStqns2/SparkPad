import test from 'node:test';
import assert from 'node:assert/strict';
import { isInterviewerOwner, resolveJoinAccess } from '../room-access.mjs';

const room = { code: 'K7M2P9Q', hostId: 'host-123' };
const claims = (overrides = {}) => ({
  room: room.code,
  role: 'interviewer',
  userId: 'host-123',
  owner: true,
  isHost: true,
  ...overrides,
});

test('interviewer authority requires an explicit signed owner or host capability', () => {
  assert.equal(isInterviewerOwner(claims()), true);
  assert.equal(isInterviewerOwner(claims({ owner: false, isHost: true })), true);
  assert.equal(isInterviewerOwner(claims({ owner: false, isHost: false })), false);
  assert.equal(isInterviewerOwner({ role: 'candidate', owner: true }), false);
});

test('same-room signed owner token can reclaim the interviewer seat', () => {
  assert.deepEqual(
    resolveJoinAccess({ room, requestedRole: 'interviewer', claims: claims() }),
    { ok: true, role: 'interviewer', userId: 'host-123', owner: true, isHost: true },
  );
});

test('a host-scoped token remains interviewer-authorized without owner capability', () => {
  const access = resolveJoinAccess({ room, requestedRole: 'interviewer', claims: claims({ owner: false, isHost: true }) });
  assert.equal(access.ok, true);
  assert.equal(access.role, 'interviewer');
  assert.equal(access.owner, false);
});

test('role query/body alone cannot elevate a candidate', () => {
  const access = resolveJoinAccess({
    room,
    requestedRole: 'interviewer',
    claims: { room: room.code, role: 'candidate', userId: 'candidate-1' },
  });
  assert.deepEqual(access, { ok: false, status: 403, error: 'interviewer_access_required' });
});

test('a valid owner token for another room cannot authorize this room', () => {
  const access = resolveJoinAccess({ room, requestedRole: 'interviewer', claims: claims({ room: 'OTHER99' }) });
  assert.equal(access.ok, false);
  assert.equal(access.status, 403);
});

test('an unverified caller-supplied owner id is stripped before token minting', () => {
  const access = resolveJoinAccess({ room, requestedRole: 'candidate', requestedUserId: room.hostId });
  assert.equal(access.ok, true);
  assert.equal(access.role, 'candidate');
  assert.equal(access.userId, null);
});

test('first-time candidate identity is retained when it is not the room owner', () => {
  const access = resolveJoinAccess({ room, requestedRole: 'candidate', requestedUserId: 'candidate-1' });
  assert.equal(access.ok, true);
  assert.equal(access.userId, 'candidate-1');
});

test('a signed owner who explicitly joins as candidate cannot be silently re-elevated', () => {
  const access = resolveJoinAccess({ room, requestedRole: 'candidate', claims: claims() });
  assert.equal(access.ok, true);
  assert.equal(access.role, 'candidate');
  assert.equal(access.userId, null);
  assert.equal(access.owner, false);
});
