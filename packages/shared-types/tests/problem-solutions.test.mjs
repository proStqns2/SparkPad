// Execute every Python and JavaScript reference implementation against the
// shipped judge cases. This catches drift between the statement, solution and
// expected output before either app can expose a broken problem.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { PROBLEMS } from '../problems.mjs';
import { REFERENCE_SOLUTIONS } from '../problem-solutions.mjs';
import { judgeTestCase } from '../testcases.mjs';

const RUNTIMES = {
  python: (source, stdin, timeoutMs) => spawnSync('python3', ['-c', source], { input: stdin, encoding: 'utf8', timeout: timeoutMs }),
  javascript: (source, stdin, timeoutMs) => spawnSync(process.execPath, ['-e', source], { input: stdin, encoding: 'utf8', timeout: timeoutMs }),
};

for (const problem of PROBLEMS) {
  const solution = REFERENCE_SOLUTIONS[problem.id];
  if (!solution) continue;
  for (const language of Object.keys(RUNTIMES)) {
    if (!solution[language]) continue;
    test(`${problem.id}: ${language} reference passes every public and hidden case`, () => {
      for (const testCase of problem.testCases || []) {
        const timeoutMs = Math.max(1_000, Math.min(10_000, testCase.timeoutMs + 1_000));
        const run = RUNTIMES[language](solution[language], testCase.stdin, timeoutMs);
        const timedOut = Boolean(run.error && run.error.code === 'ETIMEDOUT');
        const result = judgeTestCase(testCase, {
          stdout: run.stdout || '',
          stderr: run.stderr || run.error?.message || '',
          exitCode: timedOut ? null : run.status,
          timeMs: 0,
          timedOut,
          engine: `node-test:${language}`,
        });
        assert.equal(
          result.status,
          'passed',
          `${problem.id}/${language}/${testCase.id}: ${result.detail}; stderr=${(run.stderr || run.error?.message || '').slice(0, 240)}; stdout=${JSON.stringify(run.stdout)}`,
        );
      }
    });
  }
}
