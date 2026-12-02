// The serverless web tier exposes the same safe problem catalog as the engine.
// The index owns hidden fixtures and reference solutions; this route returns
// only the public list projection so those fields never enter a browser bundle.
import {
  PROBLEM_FACETS,
  problemListItem,
  problemStats,
  searchProblems,
} from 'sparkpad-shared/problems-index';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const splitList = (value) =>
  String(value || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const query = params.get('q') || params.get('search') || '';
  const filters = {
    difficulty: splitList(params.get('difficulty')),
    tags: splitList(params.get('tags')),
    company: params.get('company') || undefined,
    maxMinutes: params.get('maxMinutes') || undefined,
    language: params.get('language') || undefined,
    sort: params.get('sort') || undefined,
    limit: params.get('limit') || undefined,
    offset: params.get('offset') || undefined,
  };
  const result = searchProblems(query, filters);
  const items = result.items.map(problemListItem);
  const filtered = Boolean(query) || [...params.keys()].length > 0;

  if (!filtered) return Response.json(items);
  return Response.json({ ...result, items, facets: PROBLEM_FACETS, stats: problemStats() });
}
