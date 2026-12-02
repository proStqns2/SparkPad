// ─────────────────────────────────────────────────────────────────────────────
// problems-index.mjs — the queryable view of the problem bank.
//
// problems.mjs owns the content; this module joins it with reference solutions
// and metadata, validates the test cases once at import time, and exposes the
// search / filter / sort the problem browser, the engine's REST API and the AI
// retrieval layer all share.
// ─────────────────────────────────────────────────────────────────────────────
import { PROBLEMS, PROBLEM_BY_ID, DIFFICULTY_ORDER, problemBoilerplate } from './problems.mjs';
import { REFERENCE_SOLUTIONS, PROBLEM_EXTRAS } from './problem-solutions.mjs';
import { testCaseSchema, publicView } from './testcases.mjs';

export const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

function enrich(problem) {
  const extras = PROBLEM_EXTRAS[problem.id] || {};
  const solution = REFERENCE_SOLUTIONS[problem.id] || null;
  const cases = Array.isArray(problem.testCases) ? problem.testCases : [];

  // Validate once, at import. A malformed case in the bank is a bug that must
  // surface in CI, not at 3 a.m. during an interview.
  const testCases = cases.map((testCase, index) => {
    const parsed = testCaseSchema.safeParse({ id: `${problem.id}-${index + 1}`, ...testCase });
    if (!parsed.ok) {
      throw new Error(
        `Invalid test case #${index + 1} for problem "${problem.id}": ${parsed.issues.map((i) => i.message).join(', ')}`,
      );
    }
    return parsed.value;
  });

  return {
    ...problem,
    companies: problem.companies || extras.companies || [],
    followUps: problem.followUps || extras.followUps || [],
    testCases,
    hasSolution: Boolean(solution),
    languages: Object.keys(problem.boilerplate || {}),
    searchable: [
      problem.title,
      problem.tags.join(' '),
      (problem.companies || extras.companies || []).join(' '),
      problem.difficulty,
    ]
      .join(' ')
      .toLowerCase(),
  };
}

/** Every problem, enriched. */
export const ALL_PROBLEMS = PROBLEMS.map(enrich);

export const PROBLEM_INDEX = Object.fromEntries(ALL_PROBLEMS.map((problem) => [problem.id, problem]));

export const PROBLEM_TAGS = [...new Set(ALL_PROBLEMS.flatMap((problem) => problem.tags))].sort();

export const PROBLEM_COMPANIES = [...new Set(ALL_PROBLEMS.flatMap((problem) => problem.companies))].sort();

export const PROBLEM_LANGUAGES = [...new Set(ALL_PROBLEMS.flatMap((problem) => problem.languages))].sort();

/** Counts by difficulty, tag and company — powers the filter sidebar. */
export const PROBLEM_FACETS = {
  difficulty: DIFFICULTIES.map((difficulty) => ({
    value: difficulty,
    count: ALL_PROBLEMS.filter((problem) => problem.difficulty === difficulty).length,
  })),
  tags: PROBLEM_TAGS.map((tag) => ({
    value: tag,
    count: ALL_PROBLEMS.filter((problem) => problem.tags.includes(tag)).length,
  })),
  companies: PROBLEM_COMPANIES.map((company) => ({
    value: company,
    count: ALL_PROBLEMS.filter((problem) => problem.companies.includes(company)).length,
  })),
};

export const SORT_OPTIONS = [
  { id: 'recommended', label: 'Recommended' },
  { id: 'difficulty-asc', label: 'Easiest first' },
  { id: 'difficulty-desc', label: 'Hardest first' },
  { id: 'time-asc', label: 'Quickest first' },
  { id: 'title', label: 'Title A–Z' },
];

/**
 * Search and filter the bank.
 *
 * @param {string} query free text over title, tags, companies and difficulty
 * @param {object} [filters]
 * @param {string|string[]} [filters.difficulty]
 * @param {string[]} [filters.tags]      every listed tag must be present
 * @param {string} [filters.company]
 * @param {number} [filters.maxMinutes]
 * @param {string} [filters.language]    only problems with boilerplate in it
 * @param {string} [filters.sort]
 * @param {number} [filters.limit]
 * @param {number} [filters.offset]
 */
export function searchProblems(query = '', filters = {}) {
  const terms = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const difficulties = filters.difficulty
    ? (Array.isArray(filters.difficulty) ? filters.difficulty : [filters.difficulty]).filter(Boolean)
    : [];
  const tags = filters.tags || [];
  const company = filters.company || null;
  const maxMinutes = Number(filters.maxMinutes) || 0;
  const language = filters.language || null;

  const matched = ALL_PROBLEMS.filter((problem) => {
    if (difficulties.length && !difficulties.includes(problem.difficulty)) return false;
    if (tags.length && !tags.every((tag) => problem.tags.includes(tag))) return false;
    if (company && !problem.companies.includes(company)) return false;
    if (maxMinutes && problem.estimatedMinutes > maxMinutes) return false;
    if (language && !problem.languages.includes(language)) return false;
    if (terms.length && !terms.every((term) => problem.searchable.includes(term))) return false;
    return true;
  });

  const sorted = [...matched];
  switch (filters.sort) {
    case 'difficulty-asc':
      sorted.sort((a, b) => DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty] || a.title.localeCompare(b.title));
      break;
    case 'difficulty-desc':
      sorted.sort((a, b) => DIFFICULTY_ORDER[b.difficulty] - DIFFICULTY_ORDER[a.difficulty] || a.title.localeCompare(b.title));
      break;
    case 'time-asc':
      sorted.sort((a, b) => a.estimatedMinutes - b.estimatedMinutes || a.title.localeCompare(b.title));
      break;
    case 'title':
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      // "Recommended": shorter and easier first — the order an interviewer
      // actually reaches for when picking a warm-up.
      sorted.sort(
        (a, b) =>
          DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty] ||
          a.estimatedMinutes - b.estimatedMinutes ||
          a.title.localeCompare(b.title),
      );
  }

  const offset = Math.max(0, Number(filters.offset) || 0);
  const limit = Math.max(1, Math.min(200, Number(filters.limit) || 50));
  return {
    total: sorted.length,
    offset,
    limit,
    items: sorted.slice(offset, offset + limit),
  };
}

/**
 * Full detail for one problem. Hidden test cases and the reference solution
 * are redacted unless explicitly requested — that is what keeps a candidate
 * from reading the answer out of the API payload.
 */
export function problemListItem(problemOrId) {
  const problem = typeof problemOrId === 'string'
    ? PROBLEM_INDEX[problemOrId] || PROBLEM_BY_ID[problemOrId]
    : problemOrId;
  if (!problem) return null;
  return {
    id: problem.id,
    title: problem.title,
    difficulty: problem.difficulty,
    tags: [...(problem.tags || [])],
    companies: [...(problem.companies || [])],
    estimatedMinutes: problem.estimatedMinutes || 0,
    hintCount: (problem.hints || []).length,
    referenceComplexity: problem.referenceComplexity || null,
    starterLanguage: problem.starterLanguage || null,
    languages: [...(problem.languages || Object.keys(problem.boilerplate || {}))],
    hasSolution: Boolean(problem.hasSolution || REFERENCE_SOLUTIONS[problem.id]),
  };
}

export function problemDetail(
  id,
  { includeSolution = false, revealHidden = false, revealHints = false } = {},
) {
  const problem = PROBLEM_INDEX[id] || PROBLEM_BY_ID[id];
  if (!problem) return null;
  const enriched = PROBLEM_INDEX[id] || enrich(problem);
  const solution = REFERENCE_SOLUTIONS[id] || null;
  return {
    ...enriched,
    hints: revealHints ? [...(enriched.hints || [])] : [],
    hintCount: (enriched.hints || []).length,
    testCases: publicView(enriched.testCases, { revealHidden }),
    visibleTestCount: enriched.testCases.filter((tc) => !tc.hidden).length,
    hiddenTestCount: enriched.testCases.filter((tc) => tc.hidden).length,
    solution: includeSolution && solution ? solution : null,
    solutionLanguages: solution ? Object.keys(solution).filter((key) => !['approach', 'complexity'].includes(key)) : [],
  };
}

/** Problems that share tags with `id`, closest first. */
export function relatedProblems(id, limit = 4) {
  const problem = PROBLEM_INDEX[id];
  if (!problem) return [];
  const tags = new Set(problem.tags);
  return ALL_PROBLEMS.filter((other) => other.id !== id)
    .map((other) => ({
      problem: other,
      overlap: other.tags.filter((tag) => tags.has(tag)).length + (other.difficulty === problem.difficulty ? 0.5 : 0),
    }))
    .filter((entry) => entry.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || a.problem.title.localeCompare(b.problem.title))
    .slice(0, limit)
    .map((entry) => entry.problem);
}

/** Bank-wide statistics for the dashboard and the landing page. */
export function problemStats() {
  const byDifficulty = { Easy: 0, Medium: 0, Hard: 0 };
  let minutes = 0;
  let testCases = 0;
  for (const problem of ALL_PROBLEMS) {
    byDifficulty[problem.difficulty] = (byDifficulty[problem.difficulty] || 0) + 1;
    minutes += problem.estimatedMinutes || 0;
    testCases += problem.testCases.length;
  }
  return {
    total: ALL_PROBLEMS.length,
    byDifficulty,
    tags: PROBLEM_TAGS.length,
    companies: PROBLEM_COMPANIES.length,
    totalMinutes: minutes,
    averageMinutes: Math.round(minutes / Math.max(1, ALL_PROBLEMS.length)),
    testCases,
    withSolutions: ALL_PROBLEMS.filter((problem) => problem.hasSolution).length,
    languages: PROBLEM_LANGUAGES.length,
  };
}

/** A compact, token-efficient rendering of a problem for an AI prompt. */
export function problemAsContext(problem, { maxStatement = 1_200 } = {}) {
  const statement = problem.statement.length > maxStatement
    ? `${problem.statement.slice(0, maxStatement)}…`
    : problem.statement;
  return [
    `# ${problem.title} (${problem.difficulty}, ~${problem.estimatedMinutes} min)`,
    `Tags: ${problem.tags.join(', ')}`,
    statement,
    problem.referenceComplexity ? `Reference complexity: ${problem.referenceComplexity}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export { PROBLEMS, PROBLEM_BY_ID, DIFFICULTY_ORDER, problemBoilerplate };

export default ALL_PROBLEMS;
