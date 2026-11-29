// POST /api/ai/analyze — static analysis only. No model, no key, always works.
// The AI panel uses this as the offline floor, so it must never require auth
// beyond the room token and must never fail on a well-formed request.
import { analyzeCode } from '@sparkpad/ai';
import { jsonError, readJson, requireRoomToken } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const auth = requireRoomToken(request);
  if (auth.response) return auth.response;

  const body = await readJson(request);
  if (body === null) return jsonError(400, 'invalid_body', 'The request body is not valid JSON.');

  const { source = '', language = 'python', entry = '' } = body;
  if (typeof source !== 'string') {
    return jsonError(400, 'invalid_source', '`source` must be a string.');
  }
  if (source.length > 400_000) {
    return jsonError(413, 'too_large', 'Source exceeds 400 KB.');
  }

  return Response.json(analyzeCode({ source, language, entry }));
}
