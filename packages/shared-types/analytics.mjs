// ─────────────────────────────────────────────────────────────────────────────
// analytics.mjs — the statistics the analytics dashboard, the report builder
// and the calibration view need. Pure functions over plain arrays, so the
// engine can aggregate and the browser can re-derive the same numbers from a
// cached payload without a second round trip.
// ─────────────────────────────────────────────────────────────────────────────
import { weightedScore } from './rubric.mjs';

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);

export function sum(values) {
  return values.reduce((total, value) => total + (isNum(value) ? value : 0), 0);
}

export function mean(values) {
  const numbers = values.filter(isNum);
  return numbers.length ? sum(numbers) / numbers.length : 0;
}

export function median(values) {
  const numbers = values.filter(isNum).sort((a, b) => a - b);
  if (!numbers.length) return 0;
  const mid = Math.floor(numbers.length / 2);
  return numbers.length % 2 ? numbers[mid] : (numbers[mid - 1] + numbers[mid]) / 2;
}

/** Linear-interpolated percentile (p in 0..1). */
export function percentile(values, p) {
  const numbers = values.filter(isNum).sort((a, b) => a - b);
  if (!numbers.length) return 0;
  const clamped = Math.max(0, Math.min(1, p));
  const index = clamped * (numbers.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return numbers[lower];
  return numbers[lower] + (numbers[upper] - numbers[lower]) * (index - lower);
}

export function quartiles(values) {
  return { q1: percentile(values, 0.25), q2: median(values), q3: percentile(values, 0.75) };
}

export function variance(values) {
  const numbers = values.filter(isNum);
  if (numbers.length < 2) return 0;
  const avg = mean(numbers);
  return numbers.reduce((total, value) => total + (value - avg) ** 2, 0) / (numbers.length - 1);
}

export function stddev(values) {
  return Math.sqrt(variance(values));
}

export function zScore(value, values) {
  const sd = stddev(values);
  return sd === 0 ? 0 : (value - mean(values)) / sd;
}

export function min(values) {
  const numbers = values.filter(isNum);
  return numbers.length ? Math.min(...numbers) : 0;
}

export function max(values) {
  const numbers = values.filter(isNum);
  return numbers.length ? Math.max(...numbers) : 0;
}

export function mode(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  let best = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/** Equal-width histogram. Returns `{ bins: [{from, to, count}], max }`. */
export function histogram(values, binCount = 10) {
  const numbers = values.filter(isNum);
  if (!numbers.length) return { bins: [], max: 0 };
  const count = Math.max(1, Math.min(100, Math.floor(Number(binCount) || 1)));
  const lo = min(numbers);
  const hi = max(numbers);
  const width = hi === lo ? 1 : (hi - lo) / count;
  const bins = Array.from({ length: count }, (_, index) => ({
    from: lo + index * width,
    to: lo + (index + 1) * width,
    count: 0,
  }));
  for (const value of numbers) {
    const index = Math.min(count - 1, Math.floor((value - lo) / width));
    bins[index].count += 1;
  }
  return { bins, max: Math.max(...bins.map((bin) => bin.count)) };
}

/** Simple moving average; the first `window - 1` points are averaged over less data. */
export function movingAverage(values, window = 7) {
  const out = [];
  for (let i = 0; i < values.length; i += 1) {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1);
    out.push(mean(slice));
  }
  return out;
}

export function exponentialMovingAverage(values, alpha = 0.3) {
  const out = [];
  let previous = null;
  for (const value of values) {
    previous = previous === null ? value : alpha * value + (1 - alpha) * previous;
    out.push(previous);
  }
  return out;
}

/** Least-squares fit. `points` is `[{x, y}]` or `[[x, y]]`. */
export function linearRegression(points) {
  const pairs = points.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p)).filter((p) => isNum(p.x) && isNum(p.y));
  const n = pairs.length;
  if (n < 2) return { slope: 0, intercept: n === 1 ? pairs[0].y : 0, r2: 0, n };
  const mx = mean(pairs.map((p) => p.x));
  const my = mean(pairs.map((p) => p.y));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const { x, y } of pairs) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = sxx === 0 || syy === 0 ? 0 : (sxy ** 2) / (sxx * syy);
  return { slope, intercept, r2, n };
}

/** 'up' | 'down' | 'flat' with a relative-change threshold. */
export function trend(values, { threshold = 0.05 } = {}) {
  if (values.length < 2) return { direction: 'flat', change: 0, slope: 0 };
  const points = values.map((value, index) => ({ x: index, y: value }));
  const { slope } = linearRegression(points);
  const first = values[0] || 0;
  const last = values[values.length - 1] || 0;
  const change = first === 0 ? (last === 0 ? 0 : 1) : (last - first) / Math.abs(first);
  let direction = 'flat';
  if (change > threshold) direction = 'up';
  else if (change < -threshold) direction = 'down';
  return { direction, change: Math.round(change * 1000) / 1000, slope: Math.round(slope * 1000) / 1000 };
}

const BUCKET_MS = {
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
  month: 2_592_000_000,
};

/**
 * Bucket timestamped events into a dense series (no gaps), ready for a chart.
 * @param {Array<{at: number}>} events
 */
export function bucketByTime(events, { bucket = 'day', from, to, value = () => 1 } = {}) {
  const size = BUCKET_MS[bucket] || BUCKET_MS.day;
  const times = events.map((event) => event.at).filter(isNum);
  if (!times.length && from === undefined) return [];
  const start = from ?? Math.min(...times);
  const end = to ?? Math.max(...times);
  const first = Math.floor(start / size) * size;
  const last = Math.floor(end / size) * size;
  const series = new Map();
  for (let t = first; t <= last; t += size) series.set(t, { at: t, value: 0, count: 0 });
  for (const event of events) {
    if (!isNum(event.at)) continue;
    const key = Math.floor(event.at / size) * size;
    if (key < first || key > last) continue;
    const entry = series.get(key);
    const amount = value(event);
    if (!isNum(amount)) continue;
    entry.count += 1;
    entry.value += amount;
  }
  return [...series.values()].sort((a, b) => a.at - b.at);
}

/** Scale a series into 0..1 for sparklines. */
export function normalizeSeries(values) {
  const lo = min(values);
  const hi = max(values);
  if (hi === lo) return values.map(() => 0.5);
  return values.map((value) => (value - lo) / (hi - lo));
}

/**
 * Derive the headline metrics of one interview session.
 * Everything is optional; missing inputs become zero rather than NaN.
 */
export function sessionMetrics(session = {}) {
  const startedAt = session.startedAt ?? 0;
  const endedAt = session.endedAt ?? Date.now();
  const durationMs = Math.max(0, endedAt - startedAt);
  const runs = session.runs || [];
  const successfulRuns = runs.filter((run) => run.exitCode === 0 && !run.timedOut).length;
  const edits = session.edits || 0;
  const chat = session.chat || [];
  const candidateMessages = chat.filter((message) => message.role === 'candidate').length;

  return {
    durationMinutes: Math.round(durationMs / 60_000),
    runs: runs.length,
    successfulRuns,
    runSuccessRate: runs.length ? Math.round((successfulRuns / runs.length) * 100) : 0,
    avgRunMs: Math.round(mean(runs.map((run) => run.timeMs).filter(isNum))),
    edits,
    editsPerMinute: durationMs ? Math.round((edits / (durationMs / 60_000)) * 10) / 10 : 0,
    chatMessages: chat.length,
    candidateMessages,
    strokes: session.strokes || 0,
    problemsAttempted: session.problemsAttempted || 0,
    hintsUsed: session.hintsUsed || 0,
    timeToFirstRunMs: Number.isFinite(session.firstRunAt) ? Math.max(0, session.firstRunAt - startedAt) : null,
  };
}

/** Score distribution for a set of evaluations. */
export function scoreDistribution(evaluations, weights = {}) {
  const scores = evaluations.map((evaluation) => weightedScore(evaluation, weights));
  const { bins, max: peak } = histogram(scores, 10);
  return {
    count: scores.length,
    mean: Math.round(mean(scores) * 100) / 100,
    median: Math.round(median(scores) * 100) / 100,
    stddev: Math.round(stddev(scores) * 100) / 100,
    p10: Math.round(percentile(scores, 0.1) * 100) / 100,
    p90: Math.round(percentile(scores, 0.9) * 100) / 100,
    bins: bins.map((bin) => ({ from: Math.round(bin.from * 10) / 10, to: Math.round(bin.to * 10) / 10, count: bin.count })),
    peak,
  };
}

/**
 * How each interviewer scores relative to the pool. A z-score above 0.8 is
 * generous, below -0.8 strict; the UI shows this so calibration conversations
 * start from data.
 */
export function interviewerCalibration(evaluations, weights = {}) {
  const byInterviewer = new Map();
  for (const evaluation of evaluations) {
    const key = evaluation.interviewerId || evaluation.updatedBy || 'unknown';
    if (!byInterviewer.has(key)) byInterviewer.set(key, []);
    byInterviewer.get(key).push(weightedScore(evaluation, weights));
  }
  const pool = evaluations.map((evaluation) => weightedScore(evaluation, weights));
  const poolMean = mean(pool);
  const poolStd = stddev(pool);

  return [...byInterviewer.entries()].map(([interviewerId, scores]) => {
    const avg = mean(scores);
    const z = poolStd === 0 ? 0 : (avg - poolMean) / poolStd;
    return {
      interviewerId,
      interviews: scores.length,
      mean: Math.round(avg * 100) / 100,
      spread: Math.round(stddev(scores) * 100) / 100,
      z: Math.round(z * 100) / 100,
      tendency: z >= 0.8 ? 'generous' : z <= -0.8 ? 'strict' : 'calibrated',
    };
  });
}

/** Conversion funnel: `stages` is `[{ id, label, count }]` in order. */
export function funnel(stages) {
  const top = stages[0]?.count || 0;
  return stages.map((stage, index) => {
    const previous = index === 0 ? stage.count : stages[index - 1].count;
    return {
      ...stage,
      fromTop: top ? Math.round((stage.count / top) * 1000) / 10 : 0,
      fromPrevious: previous ? Math.round((stage.count / previous) * 1000) / 10 : 0,
      dropOff: previous ? Math.round(((previous - stage.count) / previous) * 1000) / 10 : 0,
    };
  });
}

/** Group rows by a key selector into `{ key: [rows] }`. */
export function groupBy(rows, selector) {
  const out = new Map();
  for (const row of rows) {
    const key = typeof selector === 'function' ? selector(row) : row?.[selector];
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(row);
  }
  return out;
}

/** Top-N keys by count, with "other" folded in. */
export function topKeys(rows, selector, limit = 5) {
  const counts = groupBy(rows, selector);
  const sorted = [...counts.entries()]
    .map(([key, items]) => ({ key, count: items.length }))
    .sort((a, b) => b.count - a.count);
  const head = sorted.slice(0, limit);
  const tail = sorted.slice(limit);
  if (tail.length) head.push({ key: 'other', count: tail.reduce((total, entry) => total + entry.count, 0) });
  return head;
}

export function formatPercent(value, digits = 0) {
  if (!isNum(value)) return '—';
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatDelta(value, digits = 1) {
  if (!isNum(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${(value * 100).toFixed(digits)}%`;
}

/** Round to `digits` decimals without floating-point dust. */
export function round(value, digits = 2) {
  if (!isNum(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export default {
  mean,
  median,
  percentile,
  stddev,
  histogram,
  movingAverage,
  linearRegression,
  trend,
  bucketByTime,
  sessionMetrics,
  scoreDistribution,
  interviewerCalibration,
  funnel,
};
