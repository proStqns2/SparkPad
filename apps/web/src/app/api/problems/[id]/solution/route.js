// Reference solutions are private interviewer tools, never a candidate payload.
import { problemDetail } from 'sparkpad-shared/problems-index';
import { isInterviewerOwner } from 'sparkpad-shared/room-access';
import { verifyToken } from '@sparkpad/ai/tokens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function bearer(request) {
  const authorization = String(request.headers.get('authorization') || '');
  if (authorization.toLowerCase().startsWith('bearer ')) return authorization.slice(7).trim();
  return String(request.headers.get('x-spark-token') || '').trim();
}

export async function GET(request, { params }) {
  const claims = verifyToken(bearer(request));
  if (!claims) {
    return Response.json({ error: 'unauthorized', message: 'Missing or expired room token.' }, { status: 401 });
  }
  if (!isInterviewerOwner(claims)) {
    return Response.json({ error: 'owner_only' }, { status: 403 });
  }

  const detail = problemDetail(params.id, {
    includeSolution: true,
    revealHidden: true,
    revealHints: true,
  });
  if (!detail?.solution) return Response.json({ error: 'solution_not_found' }, { status: 404 });
  return Response.json({ id: detail.id, solution: detail.solution, solutionLanguages: detail.solutionLanguages });
}
