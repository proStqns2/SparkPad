// ─────────────────────────────────────────────────────────────────────────────
// testcases.mjs — the test-case model and the judge that turns a raw execution
// result into a verdict.
//
// The engine runs code; this module decides what "correct" means. Keeping the
// comparison rules in the shared package means the browser can preview the
// verdict instantly (optimistic UI) and the server can recompute it authorita-
// tively without the two ever disagreeing.
// ─────────────────────────────────────────────────────────────────────────────
import { v } from './validation.mjs';

export const VERDICTS = ['passed', 'failed', 'error', 'timeout', 'skipped'];

export const COMPARISON_MODES = ['exact', 'trimmed', 'tokens', 'float', 'json', 'unordered'];

export const testCaseSchema = v.object({
  id: v.string().min(1).max(80),
  name: v.string().min(1).max(120),
  stdin: v.string().max(64_000).default(''),
  expectedStdout: v.string().max(64_000).default(''),
  hidden: v.boolean().default(false),
  weight: v.number().min(0).max(100).default(1),
  timeoutMs: v.number().int().min(50).max(60_000).default(5_000),
  mode: v.enum(COMPARISON_MODES).default('trimmed'),
  tolerance: v.number().min(0).max(1).default(1e-6),
  explanation: v.string().max(2_000).default(''),
});

/** A single run as produced by the executor (or a compatible sandbox). */
export const runResultSchema = v.object({
  stdout: v.string().default(''),
  stderr: v.string().default(''),
  exitCode: v.number().int().nullish(),
  timeMs: v.number().nullish(),
  memoryKb: v.number().nullish(),
  timedOut: v.boolean().default(false),
  engine: v.string().default('local'),
});

/** Normalise line endings and strip the trailing newline editors add. */
export function normalizeOutput(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n+$/, '');
}

/** Split into tokens on whitespace — the comparison most judges use. */
export function tokenizeOutput(text) {
  return normalizeOutput(text).split(/\s+/).filter(Boolean);
}

function numbersFrom(text) {
  const matches = normalizeOutput(text).match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) || [];
  return matches.map(Number);
}

function floatsClose(a, b, tolerance) {
  if (a === b) return true;
  const scale = Math.max(Math.abs(a), Math.abs(b), 1);
  return Math.abs(a - b) <= tolerance * scale;
}

/** First position where two texts differ, for the "expected … got …" detail. */
export function firstDifference(expected, actual) {
  const e = normalizeOutput(expected).split('\n');
  const a = normalizeOutput(actual).split('\n');
  const lines = Math.max(e.length, a.length);
  for (let i = 0; i < lines; i += 1) {
    const left = e[i];
    const right = a[i];
    if (left === right) continue;
    if (left === undefined) return { line: i + 1, column: 0, expected: '', actual: right, reason: 'extra output' };
    if (right === undefined) return { line: i + 1, column: 0, expected: left, actual: '', reason: 'missing output' };
    let column = 0;
    while (column < left.length && column < right.length && left[column] === right[column]) column += 1;
    return {
      line: i + 1,
      column: column + 1,
      expected: left.slice(column, column + 60),
      actual: right.slice(column, column + 60),
      reason: 'mismatch',
    };
  }
  return null;
}

/**
 * Compare a program's stdout to the expected output.
 * @returns {{equal: boolean, mode: string, detail: string, diff?: object}}
 */
export function compareOutput(actual, expected, { mode = 'trimmed', tolerance = 1e-6 } = {}) {
  const a = normalizeOutput(actual);
  const e = normalizeOutput(expected);

  if (mode === 'exact') {
    const equal = String(actual ?? '') === String(expected ?? '');
    return equal
      ? { equal: true, mode, detail: 'Byte-identical output' }
      : { equal: false, mode, detail: 'Output is not byte-identical', diff: firstDifference(expected, actual) };
  }

  if (mode === 'trimmed') {
    if (a === e) return { equal: true, mode, detail: 'Output matches' };
    return { equal: false, mode, detail: 'Output differs', diff: firstDifference(expected, actual) };
  }

  if (mode === 'tokens') {
    const at = tokenizeOutput(actual);
    const et = tokenizeOutput(expected);
    if (at.length === et.length && at.every((token, i) => token === et[i])) {
      return { equal: true, mode, detail: 'Tokens match' };
    }
    const index = at.findIndex((token, i) => token !== et[i]);
    return {
      equal: false,
      mode,
      detail: index === -1 ? `Expected ${et.length} tokens, got ${at.length}` : `Token ${index + 1} differs`,
      diff: {
        line: 0,
        column: index + 1,
        expected: et[index] ?? '',
        actual: at[index] ?? '',
        reason: index === -1 ? 'length' : 'token',
      },
    };
  }

  if (mode === 'float') {
    const an = numbersFrom(actual);
    const en = numbersFrom(expected);
    if (an.length !== en.length) {
      return { equal: false, mode, detail: `Expected ${en.length} numbers, got ${an.length}` };
    }
    for (let i = 0; i < an.length; i += 1) {
      if (!floatsClose(an[i], en[i], tolerance)) {
        return {
          equal: false,
          mode,
          detail: `Number ${i + 1} is outside tolerance`,
          diff: { line: 0, column: i + 1, expected: String(en[i]), actual: String(an[i]), reason: 'float' },
        };
      }
    }
    return { equal: true, mode, detail: `All numbers within ${tolerance}` };
  }

  if (mode === 'json') {
    try {
      const aj = JSON.parse(a || 'null');
      const ej = JSON.parse(e || 'null');
      const equal = stableStringify(aj) === stableStringify(ej);
      return equal
        ? { equal: true, mode, detail: 'JSON structures match' }
        : { equal: false, mode, detail: 'JSON structures differ', diff: firstDifference(stableStringify(ej), stableStringify(aj)) };
    } catch (error) {
      return { equal: false, mode, detail: `Output is not valid JSON: ${error.message}` };
    }
  }

  if (mode === 'unordered') {
    const at = tokenizeOutput(actual).sort();
    const et = tokenizeOutput(expected).sort();
    if (at.length === et.length && at.every((token, i) => token === et[i])) {
      return { equal: true, mode, detail: 'Tokens match as a multiset' };
    }
    return { equal: false, mode, detail: 'Token multisets differ' };
  }

  return { equal: false, mode, detail: `Unknown comparison mode "${mode}"` };
}

/** Deterministic JSON for structural comparison (key order independent). */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

/**
 * Judge one test case against one run.
 * A non-zero exit code or a timeout fails the case regardless of stdout: a
 * program that prints the right answer and then crashes is not a pass.
 */
export function judgeTestCase(testCase, run) {
  const tc = testCaseSchema.parse({ id: 'case', name: 'case', ...testCase });
  const result = runResultSchema.parse({ ...run });

  if (result.timedOut) {
    return {
      id: tc.id,
      name: tc.name,
      hidden: tc.hidden,
      status: 'timeout',
      weight: tc.weight,
      timeMs: result.timeMs ?? null,
      memoryKb: result.memoryKb ?? null,
      detail: `Exceeded ${tc.timeoutMs} ms`,
      stdout: tc.hidden ? '' : result.stdout.slice(0, 4_000),
    };
  }

  if (typeof result.exitCode === 'number' && result.exitCode !== 0) {
    return {
      id: tc.id,
      name: tc.name,
      hidden: tc.hidden,
      status: 'error',
      weight: tc.weight,
      timeMs: result.timeMs ?? null,
      memoryKb: result.memoryKb ?? null,
      detail: `Exited with code ${result.exitCode}`,
      stderr: tc.hidden ? '' : result.stderr.slice(0, 4_000),
      stdout: tc.hidden ? '' : result.stdout.slice(0, 4_000),
    };
  }

  const comparison = compareOutput(result.stdout, tc.expectedStdout, { mode: tc.mode, tolerance: tc.tolerance });
  return {
    id: tc.id,
    name: tc.name,
    hidden: tc.hidden,
    status: comparison.equal ? 'passed' : 'failed',
    weight: tc.weight,
    timeMs: result.timeMs ?? null,
    memoryKb: result.memoryKb ?? null,
    detail: comparison.detail,
    diff: tc.hidden ? undefined : comparison.diff,
    stdout: tc.hidden ? '' : result.stdout.slice(0, 4_000),
    expected: tc.hidden ? '' : tc.expectedStdout.slice(0, 4_000),
  };
}

/**
 * Roll a list of judged cases into one score.
 * Weighted: a heavy edge-case is worth more than the sample, and hidden cases
 * count exactly like visible ones — they are only hidden from the candidate.
 */
export function summarizeResults(results) {
  const total = results.length;
  const counts = { passed: 0, failed: 0, error: 0, timeout: 0, skipped: 0 };
  let weightTotal = 0;
  let weightPassed = 0;
  let slowest = 0;
  let peakMemory = 0;

  for (const result of results) {
    counts[result.status] = (counts[result.status] || 0) + 1;
    const weight = Number.isFinite(result.weight) ? result.weight : 1;
    weightTotal += weight;
    if (result.status === 'passed') weightPassed += weight;
    if (result.timeMs && result.timeMs > slowest) slowest = result.timeMs;
    if (result.memoryKb && result.memoryKb > peakMemory) peakMemory = result.memoryKb;
  }

  const score = weightTotal === 0 ? 0 : Math.round((weightPassed / weightTotal) * 100);
  let status = 'passed';
  if (counts.error || counts.timeout) status = 'error';
  else if (counts.failed) status = 'failed';
  else if (total === 0) status = 'skipped';

  const firstFailure = results.find((r) => r.status !== 'passed' && r.status !== 'skipped');
  return {
    total,
    ...counts,
    score,
    status,
    slowestMs: slowest,
    peakMemoryKb: peakMemory,
    firstFailure: firstFailure ? { id: firstFailure.id, name: firstFailure.name, status: firstFailure.status, detail: firstFailure.detail } : null,
  };
}

/** Pick and order the cases to run: visible first, then hidden, capped. */
export function runPlan(testCases, { maxCases = 50, includeHidden = true } = {}) {
  const parsed = testCases.map((tc) => testCaseSchema.parse(tc));
  const visible = parsed.filter((tc) => !tc.hidden);
  const hidden = includeHidden ? parsed.filter((tc) => tc.hidden) : [];
  const limit = Math.max(0, Math.min(200, Math.floor(Number(maxCases) || 0)));
  return [...visible, ...hidden].slice(0, limit);
}

// ── Text serialisation ──────────────────────────────────────────────────────
// A tiny format an interviewer can type by hand in the test-cases file:
//
//   ### case: sample
//   in:
//   3
//   1 2 3
//   out:
//   6
//
//   ### case: edge (hidden)
//   in:
//   0
//   out:
//   0

const CASE_HEADER = /^###\s*case:\s*(.+?)\s*(\(([^)]*)\))?\s*$/i;

/**
 * Parse either a JSON array of test cases or the `### case:` text format.
 * Never throws: malformed cases are reported in `errors` and skipped.
 */
export function parseTestSuite(source = '') {
  const text = String(source || '').trim();
  if (!text) return { cases: [], errors: [] };

  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.cases;
      if (!Array.isArray(list)) return { cases: [], errors: ['JSON must be an array of test cases'] };
      const cases = [];
      const errors = [];
      list.forEach((entry, index) => {
        const result = testCaseSchema.safeParse({ id: `case-${index + 1}`, name: `Case ${index + 1}`, ...entry });
        if (result.ok) cases.push(result.value);
        else errors.push(`Case ${index + 1}: ${result.issues.map((i) => i.message).join(', ')}`);
      });
      return { cases, errors };
    } catch (error) {
      return { cases: [], errors: [`Invalid JSON: ${error.message}`] };
    }
  }

  const cases = [];
  const errors = [];
  const lines = text.split(/\r?\n/);
  let current = null;
  let section = null;
  let buffer = [];

  const flush = () => {
    if (!current) return;
    const content = buffer.join('\n').replace(/\n+$/, '');
    if (section === 'in') current.stdin = content;
    else if (section === 'out') current.expectedStdout = content;
    else if (section === 'note') current.explanation = content;
    buffer = [];
  };

  const finish = () => {
    flush();
    if (!current) return;
    const result = testCaseSchema.safeParse(current);
    if (result.ok) cases.push(result.value);
    else errors.push(`${current.name || 'Unnamed case'}: ${result.issues.map((i) => i.message).join(', ')}`);
    current = null;
    section = null;
  };

  for (const line of lines) {
    const header = line.match(CASE_HEADER);
    if (header) {
      finish();
      const flags = (header[3] || '').toLowerCase();
      const index = cases.length + errors.length + 1;
      current = {
        id: `case-${index}`,
        name: header[1],
        stdin: '',
        expectedStdout: '',
        hidden: flags.includes('hidden'),
        weight: 1,
        timeoutMs: 5_000,
        mode: 'trimmed',
        tolerance: 1e-6,
        explanation: '',
      };
      const weightMatch = flags.match(/weight\s*=\s*([\d.]+)/);
      if (weightMatch) current.weight = Number(weightMatch[1]);
      const timeoutMatch = flags.match(/timeout\s*=\s*(\d+)/);
      if (timeoutMatch) current.timeoutMs = Number(timeoutMatch[1]);
      const modeMatch = flags.match(/mode\s*=\s*([a-z]+)/);
      if (modeMatch) current.mode = modeMatch[1];
      continue;
    }
    if (!current) continue;
    const marker = line.trim().toLowerCase();
    if (marker === 'in:' || marker === 'input:') {
      flush();
      section = 'in';
      continue;
    }
    if (marker === 'out:' || marker === 'output:') {
      flush();
      section = 'out';
      continue;
    }
    if (marker === 'note:') {
      flush();
      section = 'note';
      continue;
    }
    buffer.push(line);
  }
  finish();

  return { cases, errors };
}

/** Inverse of `parseTestSuite` for the text format. */
export function serializeTestSuite(cases, { includeHidden = true } = {}) {
  return cases
    .filter((tc) => includeHidden || !tc.hidden)
    .map((tc) => {
      const flags = [];
      if (tc.hidden) flags.push('hidden');
      if (tc.weight && tc.weight !== 1) flags.push(`weight=${tc.weight}`);
      if (tc.timeoutMs && tc.timeoutMs !== 5_000) flags.push(`timeout=${tc.timeoutMs}`);
      if (tc.mode && tc.mode !== 'trimmed') flags.push(`mode=${tc.mode}`);
      const header = `### case: ${tc.name}${flags.length ? ` (${flags.join(', ')})` : ''}`;
      const parts = [header, 'in:', tc.stdin || '', 'out:', tc.expectedStdout || ''];
      if (tc.explanation) parts.push('note:', tc.explanation);
      return parts.join('\n');
    })
    .join('\n\n');
}

/** Cases as an API payload, with hidden content redacted for candidates. */
export function publicView(cases, { revealHidden = false } = {}) {
  return cases.map((tc) =>
    tc.hidden && !revealHidden
      ? { id: tc.id, name: tc.name, hidden: true, weight: tc.weight, timeoutMs: tc.timeoutMs }
      : { ...tc },
  );
}

/** A one-line label for the run panel: "7/10 passed · 92% · 310 ms". */
export function formatSummary(summary) {
  if (!summary || summary.total === 0) return 'No test cases';
  const parts = [`${summary.passed}/${summary.total} passed`, `${summary.score}%`];
  if (summary.slowestMs) parts.push(`${summary.slowestMs} ms`);
  return parts.join(' · ');
}

export default {
  testCaseSchema,
  normalizeOutput,
  compareOutput,
  judgeTestCase,
  summarizeResults,
  parseTestSuite,
  serializeTestSuite,
  runPlan,
};
