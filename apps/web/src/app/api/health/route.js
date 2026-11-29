// GET /api/health — liveness probe.
//
// The engine answers this too. Having it here means an uptime check, the browser
// and CI all get a truthful answer on any deployment, including one that is
// only the Next app.
import { capabilities } from '@sparkpad/ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({
    ok: true,
    service: 'sparkpad-web',
    runtime: 'next',
    uptimeSeconds: Math.round(process.uptime()),
    capabilities: capabilities(),
  });
}
