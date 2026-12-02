// Pure analytics functions used by dashboards and reports.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
  groupBy,
  topKeys,
  formatPercent,
  formatDelta,
  round,
} from '../analytics.mjs';

test('descriptive statistics ignore non-finite values and handle empty sets', () => {
  assert.equal(sum([1, 2, 3, Infinity]), 6);
  assert.equal(mean([1, 2, 3]), 2);
  assert.equal(mean([]), 0);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(percentile([1, 2, 3], 0.25), 1.5);
  assert.deepEqual(quartiles([1, 2, 3]), { q1: 1.5, q2: 2, q3: 2.5 });
  assert.equal(variance([1, 2, 3]), 1);
  assert.equal(stddev([1, 2, 3]), 1);
  assert.equal(zScore(3, [1, 2, 3]), 1);
  assert.equal(zScore(3, [3, 3]), 0);
  assert.equal(min([]), 0);
  assert.equal(max([1, 9, 2]), 9);
  assert.equal(mode(['a', 'b', 'a']), 'a');
  assert.equal(mode([]), null);
});

test('histograms, moving averages and normalized series are bounded', () => {
  const chart = histogram([1, 2, 3, 4], 3);
  assert.equal(chart.bins.length, 3);
  assert.deepEqual(chart.bins.map((bin) => bin.count), [1, 1, 2]);
  assert.equal(histogram([], 5).bins.length, 0);
  assert.equal(histogram([3, 3, 3], 0).bins.length, 1);
  assert.deepEqual(movingAverage([1, 2, 3], 2), [1, 1.5, 2.5]);
  assert.deepEqual(exponentialMovingAverage([1, 2, 3], 0.5), [1, 1.5, 2.25]);
  assert.deepEqual(normalizeSeries([2, 4, 6]), [0, 0.5, 1]);
  assert.deepEqual(normalizeSeries([5, 5]), [0.5, 0.5]);
});

test('regression and trend capture increasing and flat sequences', () => {
  const fit = linearRegression([[1, 2], [2, 4], [3, 6]]);
  assert.equal(fit.slope, 2);
  assert.equal(fit.intercept, 0);
  assert.equal(fit.r2, 1);
  assert.equal(trend([10, 11, 12]).direction, 'up');
  assert.equal(trend([5, 5, 5]).direction, 'flat');
  assert.equal(trend([12, 11, 9]).direction, 'down');
});

test('time buckets are dense, sorted and respect explicit bounds', () => {
  const day = 86_400_000;
  const series = bucketByTime(
    [{ at: 0, amount: 2 }, { at: day + 5, amount: 3 }, { at: day * 3, amount: 9 }, { at: day * 5, amount: 99 }],
    { bucket: 'day', from: 0, to: day * 3, value: (event) => event.amount },
  );
  assert.equal(series.length, 4);
  assert.deepEqual(series.map((entry) => entry.count), [1, 1, 0, 1]);
  assert.deepEqual(series.map((entry) => entry.value), [2, 3, 0, 9]);
});

test('session metrics, score distributions and calibration use the shared rubric', () => {
  const metrics = sessionMetrics({
    startedAt: 0,
    endedAt: 120_000,
    firstRunAt: 30_000,
    edits: 12,
    runs: [{ exitCode: 0, timeMs: 5 }, { exitCode: 1, timeMs: 15 }, { exitCode: 0, timedOut: true, timeMs: 20 }],
    chat: [{ role: 'candidate' }, { role: 'interviewer' }],
    strokes: 3,
    problemsAttempted: 1,
    hintsUsed: 2,
  });
  assert.equal(metrics.durationMinutes, 2);
  assert.equal(metrics.successfulRuns, 1);
  assert.equal(metrics.runSuccessRate, 33);
  assert.equal(metrics.timeToFirstRunMs, 30_000);
  assert.equal(metrics.candidateMessages, 1);
  assert.equal(metrics.editsPerMinute, 6);

  const evaluations = [
    { updatedBy: 'a', technicalScore: 8, problemSolvingScore: 8 },
    { updatedBy: 'b', technicalScore: 6, problemSolvingScore: 6 },
    { updatedBy: 'b', technicalScore: 8, problemSolvingScore: 8 },
  ];
  const distribution = scoreDistribution(evaluations);
  assert.equal(distribution.count, 3);
  assert.equal(distribution.mean, 7.33);
  assert.equal(distribution.bins.reduce((sum, bin) => sum + bin.count, 0), 3);
  assert.ok(interviewerCalibration(evaluations).length === 2);
});

test('funnel, grouping and presentation helpers handle empty and populated data', () => {
  const stages = funnel([{ id: 'applied', count: 100 }, { id: 'screen', count: 40 }, { id: 'offer', count: 10 }]);
  assert.equal(stages[1].fromTop, 40);
  assert.equal(stages[2].fromPrevious, 25);
  assert.equal(stages[2].dropOff, 75);
  assert.equal(groupBy([{ team: 'a' }, { team: 'a' }, { team: 'b' }], 'team').get('a').length, 2);
  assert.deepEqual(topKeys(['a', 'a', 'b', 'c', 'c'], (value) => value, 1), [{ key: 'a', count: 2 }, { key: 'other', count: 3 }]);
  assert.equal(formatPercent(0.42), '42%');
  assert.equal(formatDelta(-0.125), '-12.5%');
  assert.equal(round(1.23456, 2), 1.23);
});
