// GET /api/capabilities — what this deployment can actually do.
//
// The dashboard asks before it promises collaboration. A Vercel deployment is
// the Next app alone: rooms, the IDE, AI and speech all work; realtime
// collaboration needs the engine and is reported honestly.
import { capabilities } from '@sparkpad/ai';

export const runtime = 'nodejs';
// Env-derived and deployment-scoped: safe to cache at the edge.
export const revalidate = 300;

export async function GET() {
  return Response.json(capabilities());
}
