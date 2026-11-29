// GET /api/ai/agents — the agent catalogue, for clients that want metadata
// without the full capability probe.
import { AGENT_LIST, isConfigured } from '@sparkpad/ai';

export const runtime = 'nodejs';
export const revalidate = 300;

export async function GET() {
  return Response.json({ agents: AGENT_LIST, configured: isConfigured() });
}
