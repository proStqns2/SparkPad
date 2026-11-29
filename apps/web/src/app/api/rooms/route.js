// POST /api/rooms — create a room and mint the owner's token.
//
// On a serverless deployment there is no engine process to hold the room, so
// the room *is* the signed token: the code, the role and the owner are claims.
// That is enough to open the workspace, hand a candidate a link, and keep the
// AI and speech working. Realtime collaboration needs the engine; the response
// says so in `capabilities` rather than letting the browser find out later.
import {
  capabilities,
  clientIceServers,
  generateCode,
  mintRoomToken,
  roomSummary,
} from '@sparkpad/ai';
import { LANGUAGE_BY_ID } from 'sparkpad-shared/languages';
import { jsonError, readJson } from '../ai/_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const body = await readJson(request);
  if (body === null) return jsonError(400, 'invalid_body', 'The request body is not valid JSON.');

  const {
    title = 'Untitled interview',
    language = 'python',
    problemId = null,
    userId = null,
    name = 'Interviewer',
    code: requestedCode,
  } = body;

  if (!LANGUAGE_BY_ID[language]) {
    return jsonError(400, 'invalid_language', 'Unknown language id.');
  }

  // The dashboard may pass a code it generated locally; accept it only if it
  // satisfies the same rule the database CHECK constraint enforces.
  const code = requestedCode ? String(requestedCode).toUpperCase() : generateCode();
  if (!/^[A-HJ-KM-NP-Z2-9]{4,12}$/.test(code)) {
    return jsonError(400, 'invalid_code', 'That room code contains an ambiguous character.');
  }

  const { token, claims } = mintRoomToken({ code, role: 'interviewer', userId, name, owner: true });

  return Response.json(
    {
      room: roomSummary({ code, title, language }),
      roomCode: code,
      roomId: null, // assigned by the engine when one is present
      token,
      role: claims.role,
      inviteUrl: `/room/${code}?role=candidate`,
      iceServers: clientIceServers(),
      capabilities: capabilities(),
    },
    { status: 201 },
  );
}
