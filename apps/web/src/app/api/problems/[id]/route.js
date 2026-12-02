// Candidate-safe problem detail for the serverless web tier.
import { problemDetail } from 'sparkpad-shared/problems-index';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request, { params }) {
  const detail = problemDetail(params.id, { includeSolution: false, revealHidden: false, revealHints: false });
  if (!detail) return Response.json({ error: 'not_found' }, { status: 404 });
  return Response.json(detail);
}
