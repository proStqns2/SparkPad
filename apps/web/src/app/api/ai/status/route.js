// GET /api/ai/status — capability probe. Never needs a token: the landing page
// and the panel both call it before anyone has joined a room.
import { AGENT_LIST, aiStatus, isConfigured } from '@sparkpad/ai';
import { config } from '@sparkpad/ai/config';

export const runtime = 'nodejs';
// Cheap and env-derived; let the platform cache it per deployment.
export const revalidate = 60;

export async function GET() {
  return Response.json({
    ...aiStatus(),
    agents: AGENT_LIST,
    offlineMode: !isConfigured(),
    // Which server answered. Useful when a room is hosted by the engine and the
    // AI by Vercel — the two must agree on ENGINE_SECRET for tokens to verify.
    runtime: 'next',
    limits: {
      requestsPerHour: config.ai.maxRequestsPerHour,
      maxInputChars: config.ai.maxInputChars,
    },
  });
}
