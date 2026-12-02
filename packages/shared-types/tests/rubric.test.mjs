// rubric.mjs — scoring arithmetic, normalisation and calibration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RUBRIC_DIMENSIONS,
  DIMENSION_IDS,
  SIGNALS,
  RECOMMENDATIONS,
  RECOMMENDATION_IDS,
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
  evaluationPatchSchema,
} from '../rubric.mjs';

const full = (value) => ({
  technicalScore: value,
  problemSolvingScore: value,
  communicationScore: value,
  codeQualityScore: value,
  collaborationScore: value,
});

test('dimension weights sum to one', () => {
  const total = RUBRIC_DIMENSIONS.reduce((sum, dimension) => sum + dimension.weight, 0);
  assert.ok(Math.abs(total - 1) < 1e-9, `weights sum to ${total}`);
  assert.equal(DIMENSION_IDS.length, 5);
  for (const dimension of RUBRIC_DIMENSIONS) {
    assert.ok(dimension.anchors.length >= 3);
    assert.ok(dimension.anchors.every((anchor) => anchor.score >= 0 && anchor.score <= 10));
  }
});

test('normalizeWeights rescales any positive map to sum to one', () => {
  const weights = normalizeWeights({ technicalScore: 2, problemSolvingScore: 2, communicationScore: 1 });
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.equal(weights.technicalScore, weights.problemSolvingScore);
  assert.ok(weights.communicationScore < weights.technicalScore);

  const fallback = normalizeWeights({ technicalScore: -5 });
  const fallbackTotal = Object.values(fallback).reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(fallbackTotal - 1) < 1e-9, 'a non-positive map falls back to the defaults');
});

test('weightedScore ignores unscored dimensions and is bounded', () => {
  assert.equal(weightedScore(defaultEvaluation()), 0);
  assert.equal(weightedScore(full(8)), 8);
  assert.equal(weightedScore({ technicalScore: 10 }), 10);
  assert.equal(weightedScore({ technicalScore: 10, communicationScore: 0 }), 10, 'a zero dimension is unscored, not a zero');
  assert.equal(weightedScore(full(11)), 10, 'scores are clamped on the way in');
  assert.equal(weightedScore(full(-3)), 0);
});

test('weightedScore honours custom weights', () => {
  const evaluation = { technicalScore: 10, communicationScore: 0 };
  const technicalHeavy = weightedScore(evaluation, { technicalScore: 1 });
  assert.equal(technicalHeavy, 10);
  const mixed = weightedScore({ technicalScore: 10, communicationScore: 4 }, { technicalScore: 0.5, communicationScore: 0.5 });
  assert.equal(mixed, 7);
});

test('recommendation thresholds are ordered and cover the range', () => {
  assert.equal(recommendFromScore(9), 'strong_hire');
  assert.equal(recommendFromScore(8.5), 'strong_hire');
  assert.equal(recommendFromScore(7.5), 'hire');
  assert.equal(recommendFromScore(6), 'lean_hire');
  assert.equal(recommendFromScore(5), 'lean_no_hire');
  assert.equal(recommendFromScore(4), 'no_hire');
  assert.equal(recommendFromScore(0), 'strong_no_hire');
  assert.equal(RECOMMENDATION_IDS.length, RECOMMENDATIONS.length);
  assert.ok(RECOMMENDATIONS.every((entry) => RECOMMENDATION_IDS.includes(entry.id)));
});

test('normalizeEvaluation clamps, filters and preserves unknown rubric keys', () => {
  const base = defaultEvaluation();
  const next = normalizeEvaluation(
    {
      technicalScore: 42,
      communicationScore: 'x',
      privateNotes: 'n'.repeat(30_000),
      recommendation: 'not-a-thing',
      signals: ['clarifies-ambiguity', 'clarifies-ambiguity', 'nope'],
      rubric: { custom: 1 },
      updatedBy: 'user-1',
    },
    { ...base, rubric: { existing: true } },
  );
  assert.equal(next.technicalScore, 10);
  assert.equal(next.communicationScore, 0);
  assert.equal(next.privateNotes.length, 20_000);
  assert.equal(next.recommendation, 'pending');
  assert.deepEqual(next.signals, ['clarifies-ambiguity']);
  assert.deepEqual(next.rubric, { existing: true, custom: 1 });
  assert.equal(next.updatedBy, 'user-1');
  assert.ok(next.updatedAt > 0);
});

test('signalBalance counts positives minus negatives per dimension', () => {
  const balance = signalBalance({ signals: ['clarifies-ambiguity', 'silent-coding', 'states-complexity', 'ignores-hints'] });
  assert.equal(balance.communication, 0);
  assert.equal(balance.technical, 1);
  assert.equal(balance.collaboration, -1);
  assert.equal(SIGNALS.length >= 10, true);
});

test('summarizeEvaluation reports the strongest, weakest and completion', () => {
  const summary = summarizeEvaluation({
    technicalScore: 9,
    problemSolvingScore: 6,
    communicationScore: 8,
    codeQualityScore: 0,
    collaborationScore: 0,
    signals: ['states-complexity', 'no-verification'],
    recommendation: 'pending',
  });
  assert.equal(summary.strongest.id, 'technicalScore');
  assert.equal(summary.weakest.id, 'problemSolvingScore');
  assert.equal(summary.completion, 60);
  assert.equal(summary.signals.positive, 1);
  assert.equal(summary.signals.negative, 1);
  assert.equal(summary.suggested, summary.recommendation, 'pending falls back to the score-implied recommendation');
  assert.equal(summary.agreesWithScore, true);
});

test('an explicit recommendation that contradicts the score is flagged', () => {
  const summary = summarizeEvaluation({ ...full(9), recommendation: 'no_hire' });
  assert.equal(summary.recommendation, 'no_hire');
  assert.equal(summary.suggested, 'strong_hire');
  assert.equal(summary.agreesWithScore, false);
  assert.equal(summary.hire, false);
});

test('calibrate compares an evaluation with a cohort', () => {
  const cohort = [full(5), full(6), full(6), full(7), full(8)];
  const generous = calibrate(full(9), cohort);
  assert.equal(generous.available, true);
  assert.equal(generous.tendency, 'generous');
  assert.ok(generous.percentile >= 80);
  const strict = calibrate(full(4), cohort);
  assert.equal(strict.tendency, 'strict');
  assert.equal(calibrate(full(6), []).available, false);
  const flat = calibrate(full(6), [full(6), full(6), full(6)]);
  assert.equal(flat.tendency, 'calibrated');
  assert.equal(flat.z, 0);
});

test('anchorFor returns the closest behavioural anchor', () => {
  assert.equal(anchorFor('technicalScore', 9).score, 10);
  assert.equal(anchorFor('technicalScore', 1).score, 2);
  assert.equal(anchorFor('nope', 5), null);
});

test('applyEvaluationPatch validates before merging', () => {
  const current = defaultEvaluation();
  const ok = applyEvaluationPatch(current, { technicalScore: 7, signals: ['states-complexity'] });
  assert.equal(ok.ok, true);
  assert.equal(ok.evaluation.technicalScore, 7);

  const bad = applyEvaluationPatch(current, { technicalScore: 99 });
  assert.equal(bad.ok, false);
  assert.equal(bad.evaluation, current, 'a rejected patch leaves the evaluation untouched');
  assert.ok(bad.issues.length > 0);

  const unknownSignal = applyEvaluationPatch(current, { signals: ['made-up'] });
  assert.equal(unknownSignal.ok, false, 'signals are validated against the catalogue');
});

test('the patch schema rejects wrong types and out-of-range values', () => {
  assert.equal(evaluationPatchSchema.safeParse({ technicalScore: 11 }).ok, false);
  assert.equal(evaluationPatchSchema.safeParse({ technicalScore: 1.5 }).ok, false);
  assert.equal(evaluationPatchSchema.safeParse({ recommendation: 'maybe' }).ok, false);
  assert.equal(evaluationPatchSchema.safeParse({ privateNotes: 12 }).ok, false);
  assert.equal(evaluationPatchSchema.safeParse({}).ok, true);
});
