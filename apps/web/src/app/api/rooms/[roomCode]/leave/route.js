// POST /api/rooms/:roomCode/leave — "my tab is closing" for the Next-only tier.
//
// The engine keeps the participant list in memory, so it can drop the socket
// and tell the other peer. A Next-only deployment has no such list: presence
// lives in Supabase Realtime and disappears when the channel untracks. The
// request still has to succeed, though — `navigator.sendBeacon` cannot show an
// error to anyone, and a 404 in the console is how a working close looks like a
// bug. So this validates the token, says plainly that the release happens on the
// Realtime side, and never fails a closing tab.
import { authorizeToken } from '@sparkpad/ai/tokens';
import { jsonError } from '../../../ai/_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
  const roomCode = String(params.roomCode || '').toUpperCase();
  // `sendBeacon` cannot set headers, so the token arrives in the body. Ignore
  // anything unparseable: this endpoint never fails a closing tab.
  const body = await request.json().catch(() => ({}));
  const auth = authorizeToken({
    getHeader: (name) => request.headers.get(name),
    bodyToken: body?.token,
    roles: ['interviewer', 'candidate'],
    roomParam: roomCode,
  });
  if (auth.error) return jsonError(auth.error.status, auth.error.error, auth.error.message);

  // The body is advisory (it names the socket that is closing); the token is
  // what authorizes the call, so a malformed body is not worth a 400.
  return Response.json({
    ok: true,
    left: false,
    handledBy: 'realtime',
    note: 'Presence is released by the Realtime channel when the page closes.',
  });
}
