// POST /api/rooms/:roomCode/join — resolve a room code and mint a scoped token.
//
// Without an engine there is no registry to check the code against, so a code
// is accepted when it is well formed. The requested role is still untrusted:
// interviewer access requires the signed, same-room owner token returned by
// room creation. The stateless tier does not store shared room state, but its
// private Supabase signaling channel still carries live call metadata.
import { capabilities, clientIceServers, mintRoomToken, normalizeCode } from '@sparkpad/ai';
import { verifyToken } from '@sparkpad/ai/tokens';
import { resolveJoinAccess } from 'sparkpad-shared/room-access';
import { jsonError, readJson } from '../../../ai/_shared.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CODE = /^[A-HJ-KM-NP-Z2-9]{4,12}$/;

export async function POST(request, { params }) {
  const code = normalizeCode(params.roomCode);
  const body = await readJson(request);
  if (body === null) return jsonError(400, 'invalid_body', 'The request body is not valid JSON.');

  const { role = 'candidate', userId = null, name = 'Guest' } = body;

  if (!CODE.test(code)) {
    return jsonError(400, 'invalid_code', 'Room codes are 4–12 characters: letters and digits, no I, L, O, 0 or 1.');
  }

  const authorization = String(request.headers.get('authorization') || '');
  const presentedToken = authorization.toLowerCase().startsWith('bearer ')
    ? authorization.slice(7).trim()
    : String(request.headers.get('x-spark-token') || '').trim();
  const access = resolveJoinAccess({
    room: { code },
    requestedRole: role,
    claims: verifyToken(presentedToken),
    requestedUserId: userId,
  });
  if (!access.ok) {
    return jsonError(403, access.error, 'Only the room owner can join as interviewer. Open the room with its owner link.');
  }

  // A verified owner or host token is a same-room capability. Re-minting it as
  // owner preserves that capability so reloads and re-entry continue to work.
  const { token, claims } = mintRoomToken({
    code,
    role: access.role,
    userId: access.userId,
    name,
    owner: access.owner || access.isHost,
  });

  return Response.json({
    room: {
      code,
      title: 'Interview room',
      language: 'python',
      status: 'waiting',
      participants: 1,
      files: 2,
      problem: null,
      activeFileId: null,
    },
    role: claims.role,
    token,
    iceServers: clientIceServers(),
    capabilities: capabilities(),
  });
}
