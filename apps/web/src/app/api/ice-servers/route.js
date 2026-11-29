// GET /api/ice-servers — STUN/TURN configuration for the browser.
//
// The credentials are public by nature (a browser must send them to the TURN
// server), but they still belong on the server rather than baked into the
// bundle: they can be rotated without a rebuild, and one deployment cannot
// leak another's relay quota. Serving them also lets the client say *honestly*
// whether a relay exists — a call between two mobile carriers fails without
// one, and "no connection" with no explanation is the bug we keep shipping.
import { clientIceServers, iceCapabilities } from '@sparkpad/ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const iceServers = clientIceServers();
  const { relay, stunCount, turnCount } = iceCapabilities(iceServers);

  return Response.json(
    {
      iceServers,
      relay,
      stunCount,
      turnCount,
      note: relay
        ? 'STUN plus a TURN relay: calls work across different networks.'
        : 'STUN only: calls connect only when both peers can reach each other directly. Two different mobile carriers will usually fail.',
    },
    {
      // Long enough to save a request per call, short enough that a rotated
      // credential is picked up without a redeploy.
      headers: { 'cache-control': 'public, max-age=300, s-maxage=300' },
    },
  );
}
