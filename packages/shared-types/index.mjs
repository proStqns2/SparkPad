// ─────────────────────────────────────────────────────────────────────────────
// packages/shared-types/index.mjs — the package barrel.
//
// Exports are explicit (not `export *`) so a rename in one domain module can
// never silently shadow an export from another. If two modules ever collide,
// this file fails loudly instead of producing last-one-wins ambiguity.
//
// Sub-modules are also importable directly (`sparkpad-shared/validation`), which
// keeps tree-shaking honest: a page that only needs the problem bank does not
// pull in the rubric engine.
// ─────────────────────────────────────────────────────────────────────────────

// ── Operational transformation ───────────────────────────────────────────────
export {
  RETAIN,
  INSERT,
  DELETE,
  Op,
  opLength,
  opDelta,
  pad,
  insertLength,
  chop,
  normalize,
  transform,
  opKey,
  makeSid,
  tagOp,
  compose,
  invert,
  applyOp,
  diffToOp,
  addressedLength,
  transformIndex,
  transformSelection,
  isValidOp,
  describeOp,
} from './ot.mjs';

// ── Language catalogue ───────────────────────────────────────────────────────
export {
  LANGUAGES,
  LANGUAGE_BY_ID,
  EXECUTABLE_LANGUAGES,
  DEFAULT_STARTER_FILES,
  getLanguage,
  languageByExtension,
  boilerplateFor,
  fromMonacoId,
} from './languages.mjs';

// ── Interview problem bank ───────────────────────────────────────────────────
export {
  PROBLEMS,
  PROBLEM_BY_ID,
  DIFFICULTY_ORDER,
  problemBoilerplate,
} from './problems.mjs';

// ── Problem bank queries, solutions and metadata ─────────────────────────────
export {
  ALL_PROBLEMS,
  PROBLEM_INDEX,
  PROBLEM_TAGS,
  PROBLEM_COMPANIES,
  PROBLEM_LANGUAGES,
  PROBLEM_FACETS,
  SORT_OPTIONS,
  DIFFICULTIES,
  searchProblems,
  problemListItem,
  problemDetail,
  relatedProblems,
  problemStats,
  problemAsContext,
} from './problems-index.mjs';

export { REFERENCE_SOLUTIONS, PROBLEM_EXTRAS } from './problem-solutions.mjs';

// ── Validation ───────────────────────────────────────────────────────────────
export {
  v,
  Schema,
  ValidationError,
  formatIssues,
  issuesToFieldErrors,
  firstFieldErrors,
  serializeIssues,
  parseOr,
} from './validation.mjs';

// ── Evaluation rubric ────────────────────────────────────────────────────────
export {
  RUBRIC_DIMENSIONS,
  DIMENSION_BY_ID,
  DIMENSION_IDS,
  SIGNALS,
  SIGNAL_BY_ID,
  RECOMMENDATIONS,
  RECOMMENDATION_BY_ID,
  RECOMMENDATION_IDS,
  RECOMMENDATION_THRESHOLDS,
  SCORE_MIN,
  SCORE_MAX,
  evaluationSchema,
  evaluationPatchSchema,
  defaultEvaluation,
  normalizeEvaluation,
  normalizeWeights,
  weightedScore,
  recommendFromScore,
  signalBalance,
  summarizeEvaluation,
  calibrate,
  anchorFor,
  applyEvaluationPatch,
} from './rubric.mjs';

// ── Interview templates ──────────────────────────────────────────────────────
export {
  TEMPLATES,
  TEMPLATE_BY_ID,
  TEMPLATE_TAGS,
  INTERVIEW_LEVELS,
  LEVEL_BY_ID,
  SECTION_KINDS,
  SECTION_ACCENTS,
  DISCUSSION_PROMPTS,
  PROMPT_BY_ID,
  templateSchema,
  templateSchedule,
  instantiate,
  suggestTemplates,
  validateTemplate,
} from './templates.mjs';

// ── Snippet library ──────────────────────────────────────────────────────────
export {
  SNIPPETS,
  SNIPPET_BY_ID,
  SNIPPET_LANGUAGES,
  SNIPPET_TAGS,
  snippetsForLanguage,
  searchSnippets,
  snippetsAsContext,
} from './snippets.mjs';

// ── Test cases and judging ───────────────────────────────────────────────────
export {
  VERDICTS,
  COMPARISON_MODES,
  testCaseSchema,
  runResultSchema,
  normalizeOutput,
  tokenizeOutput,
  firstDifference,
  compareOutput,
  stableStringify,
  judgeTestCase,
  summarizeResults,
  runPlan,
  parseTestSuite,
  serializeTestSuite,
  publicView,
  formatSummary,
} from './testcases.mjs';

// ── Complexity estimation ────────────────────────────────────────────────────
export {
  COMPLEXITY_ORDER,
  estimateComplexity,
  compareComplexity,
  matchesReference,
  explainComplexity,
  loopDepth,
  findRecursion,
  stripNoise,
} from './complexity.mjs';

// ── Similarity / plagiarism ──────────────────────────────────────────────────
export {
  fingerprint,
  compareSources,
  compareSubmissions,
  tokenize,
  kgrams,
  winnow,
  jaccard,
  containment,
  structuralProfile,
  explainComparison,
} from './plagiarism.mjs';

// ── Analytics ────────────────────────────────────────────────────────────────
export {
  sum,
  mean,
  median,
  percentile,
  quartiles,
  variance,
  stddev,
  zScore,
  min,
  max,
  mode,
  histogram,
  movingAverage,
  exponentialMovingAverage,
  linearRegression,
  trend,
  bucketByTime,
  normalizeSeries,
  sessionMetrics,
  scoreDistribution,
  interviewerCalibration,
  funnel,
  topKeys,
  formatPercent,
  formatDelta,
  round,
} from './analytics.mjs';

// ── Internationalisation ─────────────────────────────────────────────────────
export {
  LOCALES,
  LOCALE_IDS,
  LOCALE_BY_ID,
  DEFAULT_LOCALE,
  DICTIONARIES,
  createTranslator,
  detectLocale,
  normalizeLocale,
  isRtl,
  missingKeys,
  extraKeys,
} from './i18n.mjs';

// ── Socket protocol ──────────────────────────────────────────────────────────
export {
  PROTOCOL_VERSION,
  MIN_SUPPORTED_PROTOCOL,
  CLIENT_EVENTS,
  CLIENT_EVENT_NAMES,
  SERVER_EVENTS,
  SERVER_EVENT_NAMES,
  INTERVIEWER_ONLY_EVENTS,
  isClientEvent,
  isInterviewerOnly,
  validateEvent,
  negotiateProtocol,
  describeProtocol,
} from './events.mjs';

// ── Room access policy ───────────────────────────────────────────────────────
export { isInterviewerOwner, resolveJoinAccess } from './room-access.mjs';

// ── General helpers ──────────────────────────────────────────────────────────
export {
  noop,
  identity,
  compose as composeFunctions,
  pipe,
  clamp,
  lerp,
  remap,
  range,
  chunk,
  unique,
  groupBy,
  sortBy,
  pick,
  omit,
  deepEqual,
  deepClone,
  deepMerge,
  get,
  set,
  hashString,
  slugify,
  uid,
  uuid,
  safeJsonParse,
  debounce,
  throttle,
  memoize,
  sleep,
  retry,
  withTimeout,
  shuffle,
  randomChoice,
  fuzzyIncludes,
  formatBytes,
  formatDuration,
  truncateMiddle,
  isPlainObject,
  tryAsync,
} from './fn.mjs';

// `sol` (a private comment-prefix helper inside problems.mjs) is deliberately
// NOT re-exported here: it is an implementation detail, and a bare `sol` at the
// barrel would be meaningless. Import it from 'sparkpad-shared/problems' if a
// tool ever genuinely needs it.

export const SHARED_PACKAGE_VERSION = '2.0.0';
