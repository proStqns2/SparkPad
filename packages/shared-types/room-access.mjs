// ─────────────────────────────────────────────────────────────────────────────
// room-access.mjs — resolve room roles from signed capabilities, not form data.
//
// A requested role and caller-supplied user id are untrusted input. The only
// authority to reclaim an interviewer seat is a verified, same-room owner or
// host token. Both the Express engine and the serverless routes use this helper
// so their access rules cannot drift.
// ─────────────────────────────────────────────────────────────────────────────

/** A signed interviewer token carries room-owner authority only when one of these flags is set. */
export function isInterviewerOwner(claims) {
  return Boolean(claims && claims.role === 'interviewer' && (claims.owner === true || claims.isHost === true));
}

/**
 * Resolve a join request using claims that have already been signature-checked.
 * Never pass an unverified request body in the `claims` slot.
 *
 * @param {{room:{code:string,hostId?:string|null},requestedRole?:string,claims?:object|null,requestedUserId?:string|null}} input
 */
export function resolveJoinAccess({ room, requestedRole = 'candidate', claims = null, requestedUserId = null }) {
  const code = String(room?.code || '').toUpperCase();
  const sameRoom = Boolean(claims && String(claims.room || '').toUpperCase() === code);
  const ownerToken = Boolean(sameRoom && isInterviewerOwner(claims));
  const role = requestedRole === 'interviewer' ? 'interviewer' : 'candidate';

  if (role === 'interviewer' && !ownerToken) {
    return { ok: false, status: 403, error: 'interviewer_access_required' };
  }

  // Preserve a verified same-room identity. First-time candidate ids are useful
  // for attribution, but can never be used to impersonate the recorded host.
  let userId = sameRoom ? claims.userId || null : requestedUserId || null;
  if (role === 'candidate' && room?.hostId && userId === room.hostId) userId = null;

  return {
    ok: true,
    role,
    userId,
    owner: role === 'interviewer' && claims.owner === true,
    isHost: role === 'interviewer' && claims.isHost === true,
  };
}

export default resolveJoinAccess;
