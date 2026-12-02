// Comparison rules, judge verdicts and test-suite import/export format.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
} from '../testcases.mjs';

test('test-case and run schemas apply safe defaults and reject invalid values', () => {
  assert.deepEqual(testCaseSchema.parse({ id: 'a', name: 'A' }), {
    id: 'a', name: 'A', stdin: '', expectedStdout: '', hidden: false, weight: 1,
    timeoutMs: 5_000, mode: 'trimmed', tolerance: 1e-6, explanation: '',
  });
  assert.equal(testCaseSchema.safeParse({ id: '', name: 'x' }).ok, false);
  assert.equal(testCaseSchema.safeParse({ id: 'x', name: 'y', mode: 'magic' }).ok, false);
  assert.equal(runResultSchema.parse({}).stdout, '');
  assert.equal(runResultSchema.safeParse({ exitCode: 1.5 }).ok, false);
  assert.deepEqual(VERDICTS, ['passed', 'failed', 'error', 'timeout', 'skipped']);
  assert.ok(COMPARISON_MODES.includes('json'));
});

test('normalization, tokenization and first mismatch are predictable', () => {
  assert.equal(normalizeOutput(' a  \r\nb\t\n\n'), ' a\nb');
  assert.deepEqual(tokenizeOutput('  a\n b  3 '), ['a', 'b', '3']);
  assert.deepEqual(firstDifference('first\nexpected', 'first\nactual'), {
    line: 2, column: 1, expected: 'expected', actual: 'actual', reason: 'mismatch',
  });
  assert.equal(firstDifference('same', 'same'), null);
});

test('all comparison modes enforce their documented semantics', () => {
  assert.equal(compareOutput('x\n', 'x', { mode: 'exact' }).equal, false);
  assert.equal(compareOutput('x  \n', 'x', { mode: 'trimmed' }).equal, true);
  assert.equal(compareOutput('1  2\n3', '1\n2 3', { mode: 'tokens' }).equal, true);
  assert.equal(compareOutput('1 2', '2 1', { mode: 'unordered' }).equal, true);
  assert.equal(compareOutput('1 1', '1 2', { mode: 'unordered' }).equal, false);
  assert.equal(compareOutput('{"b":2,"a":1}', '{"a":1,"b":2}', { mode: 'json' }).equal, true);
  assert.equal(compareOutput('not-json', '{}', { mode: 'json' }).equal, false);
  assert.equal(compareOutput('0.30000001', '0.3', { mode: 'float', tolerance: 1e-6 }).equal, true);
  assert.equal(compareOutput('0.31', '0.3', { mode: 'float', tolerance: 1e-6 }).equal, false);
  assert.equal(compareOutput('x', 'x', { mode: 'unknown' }).equal, false);
  assert.equal(stableStringify({ b: 2, a: 1 }), '{"a":1,"b":2}');
});

test('judge verdicts respect exit status, timeout, weighted output and redaction', () => {
  const visible = { id: 'visible', name: 'Visible', expectedStdout: '42' };
  assert.equal(judgeTestCase(visible, { stdout: '42\n', exitCode: 0 }).status, 'passed');
  assert.equal(judgeTestCase(visible, { stdout: '41', exitCode: 0 }).status, 'failed');
  assert.equal(judgeTestCase(visible, { stdout: '42', exitCode: 1, stderr: 'trace' }).status, 'error');
  assert.equal(judgeTestCase(visible, { stdout: '42', timedOut: true, timeMs: 6_000 }).status, 'timeout');

  const hidden = { id: 'secret', name: 'Hidden', stdin: 'secret input', expectedStdout: 'secret output', hidden: true };
  const hiddenFailure = judgeTestCase(hidden, { stdout: 'secret output', exitCode: 7, stderr: 'secret input from trace' });
  assert.equal(hiddenFailure.status, 'error');
  assert.equal(hiddenFailure.stdout, '');
  assert.equal(hiddenFailure.stderr, '');
  const publicCases = publicView([testCaseSchema.parse(hidden)]);
  assert.equal(publicCases[0].stdin, undefined);
  assert.equal(publicCases[0].expectedStdout, undefined);
  assert.equal(publicView([testCaseSchema.parse(hidden)], { revealHidden: true })[0].stdin, 'secret input');
});

test('weighted summary and visible-first run plan are deterministic', () => {
  const summary = summarizeResults([
    { id: '1', name: 'one', status: 'passed', weight: 1, timeMs: 2 },
    { id: '2', name: 'two', status: 'failed', weight: 3, timeMs: 8 },
    { id: '3', name: 'three', status: 'timeout', weight: 1, timeMs: 20 },
  ]);
  assert.equal(summary.total, 3);
  assert.equal(summary.score, 20);
  assert.equal(summary.status, 'error');
  assert.equal(summary.firstFailure.id, '2');
  assert.equal(summary.slowestMs, 20);
  assert.equal(formatSummary(summary), '1/3 passed · 20% · 20 ms');
  assert.equal(formatSummary({ total: 0 }), 'No test cases');

  const cases = [
    { id: 'hidden', name: 'Hidden', hidden: true },
    { id: 'visible-a', name: 'A', hidden: false },
    { id: 'visible-b', name: 'B', hidden: false },
  ].map((item) => testCaseSchema.parse(item));
  assert.deepEqual(runPlan(cases, { maxCases: 2 }).map((item) => item.id), ['visible-a', 'visible-b']);
  assert.deepEqual(runPlan(cases, { includeHidden: false }).map((item) => item.id), ['visible-a', 'visible-b']);
  assert.deepEqual(runPlan(cases, { maxCases: -1 }), []);
});

test('the handwritten test-suite format round-trips flags and multiline IO', () => {
  const source = `### case: sample\nin:\n1\n2 3\nout:\n6\nnote:\nthree numbers\n\n### case: edge (hidden, weight=2, timeout=9000, mode=tokens)\nin:\n0\nout:\n0`;
  const parsed = parseTestSuite(source);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.cases.length, 2);
  assert.equal(parsed.cases[0].stdin, '1\n2 3');
  assert.equal(parsed.cases[0].explanation, 'three numbers');
  assert.equal(parsed.cases[1].hidden, true);
  assert.equal(parsed.cases[1].weight, 2);
  assert.equal(parsed.cases[1].timeoutMs, 9_000);
  assert.equal(parsed.cases[1].mode, 'tokens');

  const roundTrip = parseTestSuite(serializeTestSuite(parsed.cases));
  assert.deepEqual(roundTrip.errors, []);
  assert.deepEqual(roundTrip.cases, parsed.cases);
  assert.equal(parseTestSuite(serializeTestSuite(parsed.cases, { includeHidden: false })).cases.length, 1);
  assert.match(parseTestSuite('{bad json').errors[0], /Invalid JSON/);
  assert.equal(parseTestSuite('[{"id":"bad","name":"x","timeoutMs":1}]').cases.length, 0);
});
