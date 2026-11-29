// GET /api/rooms/:roomCode — echo the caller's claims for this room.
//
// The engine returns live state here. Without one, the honest answer is the
// validated claim itself plus the capability list, so the client can render the
// workspace immediately and label what is unavailable instead of timing out.
import { capabilities, normalizeCode } from '@sparkpad/ai';
import { authorizeToken, tokenFromHeaders } from '@sparkpad/ai/tokens';
import { jsonError } from '../../ai/_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const roomCode = normalizeCode(params.roomCode);
  const auth = authorizeToken({
    getHeader: (name) => request.headers.get(name),
    roomParam: roomCode,
  });
  if (auth.error) return jsonError(auth.error.status, auth.error.error, auth.error.message);

  const { claims } = auth;
  return Response.json({
    room: {
      code: roomCode,
      title: 'Interview room',
      language: 'python',
      status: 'waiting',
      participants: 1,
      files: 2,
      problem: null,
      activeFileId: null,
    },
    role: claims.role,
    token: tokenFromHeaders((name) => request.headers.get(name)),
    capabilities: capabilities(),
    // Kept explicit: the client uses this to switch to local sandbox mode.
    realtime: false,
  });
}
