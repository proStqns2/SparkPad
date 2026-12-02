// ─────────────────────────────────────────────────────────────────────────────
// rubric.mjs — the evaluation model shared by the interviewer panel, the
// engine (which enforces that candidates never see it) and the report builder.
//
// An evaluation is deliberately more than three numbers: it carries per-
// dimension scores, observed signals, a recommendation and private notes, and
// every consumer must agree on how those combine into a final verdict. That
// arithmetic lives here, once, with tests.
// ─────────────────────────────────────────────────────────────────────────────
import { v } from './validation.mjs';

export const SCORE_MIN = 0;
export const SCORE_MAX = 10;

/**
 * The five dimensions a SparkPad scorecard measures. `weight` is the default
 * contribution to the weighted score; a template can override the weights.
 */
export const RUBRIC_DIMENSIONS = [
  {
    id: 'technicalScore',
    key: 'technical',
    label: 'Technical depth',
    blurb: 'Correctness, data-structure choice, complexity awareness.',
    weight: 0.35,
    anchors: [
      { score: 2, text: 'Needs the solution spelled out; struggles with core primitives.' },
      { score: 5, text: 'Solves the happy path with a workable approach.' },
      { score: 8, text: 'Clean, correct solution; reasons about edge cases unprompted.' },
      { score: 10, text: 'Optimal and idiomatic; explains trade-offs and alternatives.' },
    ],
  },
  {
    id: 'problemSolvingScore',
    key: 'problemSolving',
    label: 'Problem solving',
    blurb: 'Decomposition, hypothesis formation, recovery from dead ends.',
    weight: 0.25,
    anchors: [
      { score: 2, text: 'Jumps into code without a plan; gets stuck and stays stuck.' },
      { score: 5, text: 'Plans once prompted; recovers with a hint.' },
      { score: 8, text: 'Breaks the problem down, tests hypotheses, self-corrects.' },
      { score: 10, text: 'Reframes the problem, finds invariants, drives to a proof.' },
    ],
  },
  {
    id: 'communicationScore',
    key: 'communication',
    label: 'Communication',
    blurb: 'Thinking aloud, clarity, listening, asking the right questions.',
    weight: 0.2,
    anchors: [
      { score: 2, text: 'Silent or scattered; needs repeated prompting.' },
      { score: 5, text: 'Explains when asked; answers are mostly clear.' },
      { score: 8, text: 'Narrates decisions, clarifies ambiguity early.' },
      { score: 10, text: 'Structures the conversation, adapts depth to the listener.' },
    ],
  },
  {
    id: 'codeQualityScore',
    key: 'codeQuality',
    label: 'Code quality',
    blurb: 'Naming, structure, tests, readability under time pressure.',
    weight: 0.1,
    anchors: [
      { score: 2, text: 'Unstructured, no naming discipline, no verification.' },
      { score: 5, text: 'Readable with some cleanup needed; tests the main case.' },
      { score: 8, text: 'Well-factored, names intent, verifies edge cases.' },
      { score: 10, text: 'Production-shaped: clear interfaces, deliberate tests.' },
    ],
  },
  {
    id: 'collaborationScore',
    key: 'collaboration',
    label: 'Collaboration',
    blurb: 'Receptiveness to hints, pair-programming flow, shared ownership.',
    weight: 0.1,
    anchors: [
      { score: 2, text: 'Defensive or dismissive; ignores input.' },
      { score: 5, text: 'Accepts hints but does not build on them.' },
      { score: 8, text: 'Integrates feedback quickly and credits the other side.' },
      { score: 10, text: 'Elevates the pair: asks for review, iterates in the open.' },
    ],
  },
];

export const DIMENSION_BY_ID = Object.fromEntries(RUBRIC_DIMENSIONS.map((d) => [d.id, d]));
export const DIMENSION_IDS = RUBRIC_DIMENSIONS.map((d) => d.id);

/** Observable behaviours an interviewer can tick while the session runs. */
export const SIGNALS = [
  { id: 'clarifies-ambiguity', dimension: 'communication', polarity: 'positive', label: 'Clarified ambiguity before coding' },
  { id: 'states-complexity', dimension: 'technical', polarity: 'positive', label: 'Stated time/space complexity unprompted' },
  { id: 'tests-edge-cases', dimension: 'codeQuality', polarity: 'positive', label: 'Tested edge cases' },
  { id: 'names-invariants', dimension: 'problemSolving', polarity: 'positive', label: 'Named the invariant or recurrence' },
  { id: 'recovers-from-bug', dimension: 'problemSolving', polarity: 'positive', label: 'Diagnosed a failing case methodically' },
  { id: 'uses-hint-well', dimension: 'collaboration', polarity: 'positive', label: 'Built on a hint instead of just taking it' },
  { id: 'writes-tests-first', dimension: 'codeQuality', polarity: 'positive', label: 'Wrote a test before the implementation' },
  { id: 'optimises-prematurely', dimension: 'problemSolving', polarity: 'negative', label: 'Optimised before having a working solution' },
  { id: 'ignores-hints', dimension: 'collaboration', polarity: 'negative', label: 'Ignored or argued with a hint' },
  { id: 'silent-coding', dimension: 'communication', polarity: 'negative', label: 'Coded silently for long stretches' },
  { id: 'no-verification', dimension: 'codeQuality', polarity: 'negative', label: 'Declared done without running anything' },
  { id: 'off-by-one-loop', dimension: 'technical', polarity: 'negative', label: 'Repeated off-by-one mistakes in loop bounds' },
];

export const SIGNAL_BY_ID = Object.fromEntries(SIGNALS.map((s) => [s.id, s]));

export const RECOMMENDATIONS = [
  { id: 'pending', label: 'Pending', rank: 0, hire: null },
  { id: 'strong_hire', label: 'Strong hire', rank: 5, hire: true },
  { id: 'hire', label: 'Hire', rank: 4, hire: true },
  { id: 'lean_hire', label: 'Lean hire', rank: 3, hire: true },
  { id: 'lean_no_hire', label: 'Lean no hire', rank: 2, hire: false },
  { id: 'no_hire', label: 'No hire', rank: 1, hire: false },
  { id: 'strong_no_hire', label: 'Strong no hire', rank: 0, hire: false },
];

export const RECOMMENDATION_BY_ID = Object.fromEntries(RECOMMENDATIONS.map((r) => [r.id, r]));
export const RECOMMENDATION_IDS = RECOMMENDATIONS.map((r) => r.id);

/** Score → recommendation thresholds on the 0–10 weighted scale. */
export const RECOMMENDATION_THRESHOLDS = [
  { min: 8.5, id: 'strong_hire' },
  { min: 7.0, id: 'hire' },
  { min: 5.8, id: 'lean_hire' },
  { min: 4.5, id: 'lean_no_hire' },
  { min: 2.5, id: 'no_hire' },
  { min: 0, id: 'strong_no_hire' },
];

const score = () => v.number().int().min(SCORE_MIN).max(SCORE_MAX);

/** Validation schema for a partial evaluation update (interviewer panel). */
export const evaluationPatchSchema = v.object({
  technicalScore: score().optional(),
  problemSolvingScore: score().optional(),
  communicationScore: score().optional(),
  codeQualityScore: score().optional(),
  collaborationScore: score().optional(),
  privateNotes: v.string().max(20_000).optional(),
  recommendation: v.enum(RECOMMENDATION_IDS).optional(),
  signals: v.array(v.enum(SIGNALS.map((s) => s.id))).max(SIGNALS.length).optional(),
  rubric: v.record(v.any()).optional(),
  summary: v.string().max(4_000).optional(),
});

export const evaluationSchema = evaluationPatchSchema.extend({
  updatedAt: v.number().optional(),
  updatedBy: v.string().nullish(),
});

export function defaultEvaluation() {
  return {
    technicalScore: 0,
    problemSolvingScore: 0,
    communicationScore: 0,
    codeQualityScore: 0,
    collaborationScore: 0,
    privateNotes: '',
    recommendation: 'pending',
    signals: [],
    rubric: {},
    summary: '',
    updatedAt: 0,
    updatedBy: null,
  };
}

function clampScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(SCORE_MIN, Math.min(SCORE_MAX, Math.round(n)));
}

/**
 * Normalise anything that claims to be an evaluation into the canonical shape.
 * Unknown keys are kept in `rubric` rather than dropped, so a newer client can
 * round-trip data an older engine does not understand yet.
 */
export function normalizeEvaluation(input = {}, previous = defaultEvaluation()) {
  const base = { ...defaultEvaluation(), ...previous };
  const next = { ...base };

  for (const id of DIMENSION_IDS) {
    if (input[id] !== undefined) next[id] = clampScore(input[id]);
  }
  if (typeof input.privateNotes === 'string') next.privateNotes = input.privateNotes.slice(0, 20_000);
  if (typeof input.summary === 'string') next.summary = input.summary.slice(0, 4_000);
  if (typeof input.recommendation === 'string' && RECOMMENDATION_BY_ID[input.recommendation]) {
    next.recommendation = input.recommendation;
  }
  if (Array.isArray(input.signals)) {
    next.signals = [...new Set(input.signals.filter((id) => SIGNAL_BY_ID[id]))];
  }
  if (input.rubric && typeof input.rubric === 'object' && !Array.isArray(input.rubric)) {
    next.rubric = { ...base.rubric, ...input.rubric };
  }
  next.updatedAt = Number.isFinite(input.updatedAt) ? input.updatedAt : Date.now();
  if (input.updatedBy !== undefined) next.updatedBy = input.updatedBy || null;
  return next;
}

/** Normalise a weight map; missing dimensions fall back to the defaults. */
export function normalizeWeights(weights = {}) {
  const merged = {};
  let total = 0;
  for (const dimension of RUBRIC_DIMENSIONS) {
    const raw = weights[dimension.id] ?? weights[dimension.key] ?? dimension.weight;
    const value = Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Number(raw) : dimension.weight;
    merged[dimension.id] = value;
    total += value;
  }
  if (total <= 0) {
    for (const dimension of RUBRIC_DIMENSIONS) merged[dimension.id] = dimension.weight;
    total = RUBRIC_DIMENSIONS.reduce((sum, d) => sum + d.weight, 0);
  }
  for (const id of DIMENSION_IDS) merged[id] = merged[id] / total;
  return merged;
}

/**
 * Weighted 0–10 score. Only dimensions that were actually scored (non-zero)
 * contribute, so a rubric the interviewer half-filled is not silently dragged
 * down by the untouched dimensions.
 */
export function weightedScore(evaluation, weights = {}) {
  const normalized = normalizeWeights(weights);
  let sum = 0;
  let used = 0;
  for (const id of DIMENSION_IDS) {
    const value = clampScore(evaluation?.[id] ?? 0);
    if (value <= 0) continue;
    sum += value * normalized[id];
    used += normalized[id];
  }
  if (used === 0) return 0;
  return Math.round((sum / used) * 100) / 100;
}

/** The recommendation implied by the weighted score (ignores an explicit one). */
export function recommendFromScore(score) {
  for (const threshold of RECOMMENDATION_THRESHOLDS) {
    if (score >= threshold.min) return threshold.id;
  }
  return 'no_hire';
}

/** Positive minus negative signals, per dimension. */
export function signalBalance(evaluation) {
  const balance = {};
  for (const dimension of RUBRIC_DIMENSIONS) balance[dimension.key] = 0;
  for (const id of evaluation?.signals || []) {
    const signal = SIGNAL_BY_ID[id];
    if (!signal) continue;
    balance[signal.dimension] += signal.polarity === 'positive' ? 1 : -1;
  }
  return balance;
}

/** A short, human-readable digest used in reports and the interviewer panel. */
export function summarizeEvaluation(evaluation, weights = {}) {
  const normalized = normalizeWeights(weights);
  const score = weightedScore(evaluation, normalized);
  const suggested = recommendFromScore(score);
  const final = evaluation?.recommendation && evaluation.recommendation !== 'pending'
    ? evaluation.recommendation
    : suggested;

  const strongest = [...RUBRIC_DIMENSIONS]
    .filter((d) => (evaluation?.[d.id] ?? 0) > 0)
    .sort((a, b) => (evaluation[b.id] ?? 0) - (evaluation[a.id] ?? 0))[0];
  const weakest = [...RUBRIC_DIMENSIONS]
    .filter((d) => (evaluation?.[d.id] ?? 0) > 0)
    .sort((a, b) => (evaluation[a.id] ?? 0) - (evaluation[b.id] ?? 0))[0];

  const balance = signalBalance(evaluation);
  const positives = (evaluation?.signals || []).filter((id) => SIGNAL_BY_ID[id]?.polarity === 'positive').length;
  const negatives = (evaluation?.signals || []).length - positives;

  return {
    score,
    suggested,
    recommendation: final,
    recommendationLabel: RECOMMENDATION_BY_ID[final]?.label || 'Pending',
    agreesWithScore: final === suggested,
    hire: RECOMMENDATION_BY_ID[final]?.hire ?? null,
    strongest: strongest ? { id: strongest.id, label: strongest.label, score: evaluation[strongest.id] } : null,
    weakest: weakest ? { id: weakest.id, label: weakest.label, score: evaluation[weakest.id] } : null,
    signals: { positive: positives, negative: negatives, balance },
    completion: Math.round(
      (DIMENSION_IDS.filter((id) => (evaluation?.[id] ?? 0) > 0).length / DIMENSION_IDS.length) * 100,
    ),
  };
}

/**
 * Compare an evaluation against a cohort (other evaluations of the same
 * template) and report how harsh or generous the interviewer was.
 * `cohort` is an array of evaluations; `stats` comes from analytics.mjs.
 */
export function calibrate(evaluation, cohort = [], weights = {}) {
  if (!cohort.length) return { available: false, reason: 'No cohort to compare against.' };
  const own = weightedScore(evaluation, weights);
  const scores = cohort.map((entry) => weightedScore(entry, weights)).sort((a, b) => a - b);
  const mean = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  const variance = scores.reduce((sum, value) => sum + (value - mean) ** 2, 0) / scores.length;
  const stddev = Math.sqrt(variance);
  const below = scores.filter((value) => value < own).length;
  const percentile = Math.round((below / scores.length) * 100);
  const z = stddev === 0 ? 0 : Math.round(((own - mean) / stddev) * 100) / 100;
  let tendency = 'calibrated';
  if (z >= 0.8) tendency = 'generous';
  else if (z <= -0.8) tendency = 'strict';
  return {
    available: true,
    own,
    mean: Math.round(mean * 100) / 100,
    stddev: Math.round(stddev * 100) / 100,
    percentile,
    z,
    tendency,
    cohortSize: cohort.length,
  };
}

/** Anchor text for the score closest to `value`, for the slider tooltip. */
export function anchorFor(dimensionId, value) {
  const dimension = DIMENSION_BY_ID[dimensionId];
  if (!dimension) return null;
  let best = dimension.anchors[0];
  for (const anchor of dimension.anchors) {
    const distance = Math.abs(anchor.score - value);
    const bestDistance = Math.abs(best.score - value);
    // On an exact midpoint, prefer the higher anchor: it gives the slider's
    // tooltip a clear forward-looking label rather than the lower of two ties.
    if (distance < bestDistance || (distance === bestDistance && anchor.score > best.score)) best = anchor;
  }
  return best;
}

/** Merge a patch from the panel into an existing evaluation, safely. */
export function applyEvaluationPatch(current, patch) {
  const parsed = evaluationPatchSchema.safeParse(patch ?? {});
  if (!parsed.ok) return { ok: false, issues: parsed.issues, evaluation: current };
  return { ok: true, evaluation: normalizeEvaluation(parsed.value, current) };
}

export default {
  RUBRIC_DIMENSIONS,
  SIGNALS,
  RECOMMENDATIONS,
  defaultEvaluation,
  normalizeEvaluation,
  weightedScore,
  recommendFromScore,
  summarizeEvaluation,
  calibrate,
};
