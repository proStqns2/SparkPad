// Winnowed source fingerprints are explainable signals, never an opaque score.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashString,
  tokenize,
  kgrams,
  winnow,
  fingerprint,
  jaccard,
  containment,
  compareSources,
  compareSubmissions,
  structuralProfile,
  explainComparison,
} from '../plagiarism.mjs';

const original = `def total(values):
    result = 0
    for value in values:
        result += value
    return result

print(total([1, 2, 3, 4]))`;
const renamed = `def add_all(numbers):
    answer = 0
    for number in numbers:
        answer += number
    return answer

print(add_all([5, 6, 7, 8]))`;
const different = `def reverse_words(text):
    words = text.split()
    return " ".join(words[::-1])

print(reverse_words(input()))`;

test('stable hashing and identifier-normalised tokenisation', () => {
  assert.equal(hashString('sparkpad'), hashString('sparkpad'));
  const a = tokenize('def add(x): return x + 1', 'python');
  const b = tokenize('def sum(y): return y + 99', 'python');
  assert.deepEqual(a, b);
  assert.ok(!tokenize('print("secret phrase")', 'python').includes('secret'));
});

test('k-grams and winnowing retain deterministic fingerprint locations', () => {
  const grams = kgrams(['a', 'b', 'c', 'd'], 2);
  assert.deepEqual(grams, ['a b', 'b c', 'c d']);
  const chosen = winnow(grams, 2);
  assert.ok(chosen.length > 0);
  assert.ok(chosen.every((entry) => grams[entry.index] === entry.gram));
  assert.deepEqual(winnow([]), []);
  assert.ok(fingerprint(original).fingerprints.size > 0);
});

test('Jaccard, containment and source comparison separate copied code', () => {
  assert.equal(jaccard(new Set([1, 2]), new Set([2, 3])), 1 / 3);
  assert.equal(containment(new Set([1, 2]), new Set([2, 3])), 0.5);
  assert.equal(jaccard(new Set(), new Set()), 0);

  const copied = compareSources(original, renamed, { languageId: 'python' });
  assert.equal(copied.verdict, 'near-identical');
  assert.ok(copied.shared > 0);
  assert.ok(copied.sharedGrams.length > 0);
  const separate = compareSources(original, different, { languageId: 'python' });
  assert.ok(separate.score < copied.score);
  assert.match(explainComparison(copied), /near-identical/i);
});

test('submission pairs form useful connected components without returning source code', () => {
  const report = compareSubmissions([
    { id: 'a', author: 'Ada', source: original },
    { id: 'b', author: 'Grace', source: renamed },
    { id: 'c', author: 'Linus', source: different },
  ]);
  assert.equal(report.submissions, 3);
  assert.ok(report.flagged.some((pair) => pair.left === 'a' && pair.right === 'b'));
  assert.ok(report.clusters.some((cluster) => cluster.includes('a') && cluster.includes('b')));
  assert.equal('source' in report.pairs[0], false);
  assert.ok(report.pairs[0].leftAuthor);
});

test('structural profiles count code shape after comment stripping', () => {
  const profile = structuralProfile(original, 'python');
  assert.ok(profile.lines >= 5);
  assert.equal(profile.loops, 1);
  assert.equal(profile.functions, 1);
  assert.equal(structuralProfile('// for (x) {}\nconst text = "if";', 'javascript').loops, 0);
});
