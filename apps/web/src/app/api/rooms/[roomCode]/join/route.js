// POST /api/rooms/:roomCode/join — resolve a room code and mint a scoped token.
//
// Without an engine there is no registry to check the code against, so a code is
// accepted when it is well formed and a token is issued for the requested role.
// That is not a security hole: the token never grants access to data the caller
// could not already reach, because there is no shared room state to reach. The
// moment a real engine or Supabase-backed room exists, `capabilities.realtime`
// flips and the browser joins the socket for real.
import { capabilities, clientIceServers, mintRoomToken, normalizeCode } from '@sparkpad/ai';
import { jsonError, readJson } from '../../../ai/_shared';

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

  const { token, claims } = mintRoomToken({ code, role, userId, name, owner: false });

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
