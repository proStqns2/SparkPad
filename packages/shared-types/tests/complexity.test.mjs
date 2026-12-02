// Static complexity analysis is a heuristic, so lock down both the result and
// the evidence it reports — especially for common false-positive patterns.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPLEXITY_ORDER,
  stripNoise,
  loopDepth,
  findRecursion,
  estimateComplexity,
  compareComplexity,
  matchesReference,
  explainComplexity,
} from '../complexity.mjs';

test('comments and strings do not masquerade as loops or URLs as comments', () => {
  const source = `const url = "https://example.com"; // while (fake) {\n// for (let i = 0; i < n; i++) {}\nconst text = 'for (x in y)';`;
  const stripped = stripNoise(source, 'javascript');
  assert.match(stripped, /const url/);
  assert.doesNotMatch(stripped, /https:\/\/|example\.com/, 'string contents are replaced with spaces, not copied');
  assert.doesNotMatch(stripped, /fake|example\.com|while\s*\(/);
  assert.equal(loopDepth(source, 'javascript'), 0);
  assert.equal(estimateComplexity(source, 'javascript').time.notation, 'O(1)');
});

test('loop depth handles Python indentation, comprehensions and brace syntax', () => {
  assert.equal(loopDepth('for x in xs:\n    for y in ys:\n        work(x, y)', 'python'), 2);
  assert.equal(loopDepth('out = [x for x in values]', 'python'), 1);
  assert.equal(loopDepth('pairs = [(x, y) for x in xs for y in ys]', 'python'), 2);
  assert.equal(loopDepth('const out = xs.map(x => x * 2).filter(Boolean);', 'javascript'), 1);
  assert.equal(loopDepth('for (const x of xs) { for (const y of ys) { work(x, y); } }', 'javascript'), 2);
});

test('estimates constant, linear, nested, logarithmic and sort work', () => {
  assert.equal(estimateComplexity('x = a + b', 'python').time.notation, 'O(1)');
  assert.equal(estimateComplexity('for x in xs:\n    print(x)', 'python').time.notation, 'O(n)');
  assert.equal(estimateComplexity('for x in xs:\n    for y in ys:\n        print(x, y)', 'python').time.notation, 'O(n²)');
  assert.equal(estimateComplexity('while lo < hi:\n    mid = (lo + hi) // 2', 'python').time.notation, 'O(log n)');
  assert.equal(estimateComplexity('const result = input.map(x => x * 2);', 'javascript').time.notation, 'O(n)');
  assert.equal(estimateComplexity('return sorted(values)', 'python').time.notation, 'O(n log n)');
  assert.equal(estimateComplexity('').time.notation, 'O(?)');
  assert.ok(COMPLEXITY_ORDER.indexOf('O(n log n)') < COMPLEXITY_ORDER.indexOf('O(n²)'));
});

test('recursion and membership checks contribute evidence and caveats', () => {
  const fib = `def fib(n):\n    if n < 2: return n\n    return fib(n - 1) + fib(n - 2)`;
  assert.deepEqual(findRecursion(fib, 'python'), ['fib']);
  const recursive = estimateComplexity(fib, 'python');
  assert.equal(recursive.time.notation, 'O(2ⁿ)');
  assert.ok(recursive.reasons.some((reason) => reason.kind === 'branching-recursion'));

  const nestedMembership = estimateComplexity('for x in rows:\n    for y in rows:\n        if y in list_values: pass', 'python');
  assert.ok(nestedMembership.caveats.some((caveat) => caveat.includes('membership')));
  assert.equal(matchesReference(estimateComplexity('while lo < hi:\n mid = (lo + hi) // 2'), 'O(log n)').matched, true);
  assert.equal(matchesReference(estimateComplexity('x=1'), 'unknown').matched, null);
  assert.match(explainComplexity(recursive), /Time O\(2ⁿ\)/);
});

test('estimates compare by asymptotic rank with a stable tie break', () => {
  const fast = estimateComplexity('x = 1');
  const slow = estimateComplexity('for x in xs:\n    for y in ys: pass');
  assert.ok(compareComplexity(fast, slow) < 0);
  assert.equal(compareComplexity(fast, fast), 0);
});
