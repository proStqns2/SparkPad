// Contract tests for the code both apps import. ot.mjs already has a fuzz
// harness in apps/api/scripts/test-ot.mjs; these assertions cover the parts that
// harness does not: the language table the UI and the executor must agree on,
// and the invariants the barrel export depends on.
import test from 'node:test';
import assert from 'node:assert/strict';

import { LANGUAGES, LANGUAGE_BY_ID, languageByExtension } from '../languages.mjs';
import { PROBLEMS } from '../problems.mjs';
import { applyOp, diffToOp, compose, transform } from '../ot.mjs';

test('thirteen languages, unique ids and unique Monaco modes', () => {
  assert.equal(LANGUAGES.length, 13, 'the product promises 13 languages');
  const ids = new Set(LANGUAGES.map((l) => l.id));
  assert.equal(ids.size, 13, 'language ids must be unique');
  for (const lang of LANGUAGES) {
    assert.ok(lang.id && lang.label, `language ${JSON.stringify(lang)} is missing id/label`);
    assert.ok(lang.monaco, `${lang.id} has no Monaco mode, so the editor cannot highlight it`);
  }
});

test('every language is editable, and the runnable ones have starter code', () => {
  for (const lang of LANGUAGES) {
    assert.ok(lang.extension, `${lang.id} has no file extension`);
    // Three tiers exist and the UI depends on all three:
    //   judge0Id set        → Run executes it on the server
    //   judge0Id null, code → editable with starter code, not server-executable
    //                         (html: it renders, it does not "run")
    //   judge0Id null, blank → a notes lane (markdown, plaintext)
    assert.ok(lang.editable, `${lang.id} must be editable`);
    if (lang.judge0Id === null && lang.boilerplate === '') {
      assert.ok(
        ['markdown', 'plaintext'].includes(lang.id),
        `${lang.id} is neither runnable nor a writing lane, yet has no starter code`,
      );
      continue;
    }
    assert.ok(
      typeof lang.boilerplate === 'string' && lang.boilerplate.length > 0,
      `${lang.id} has no boilerplate — a candidate would face an empty file`,
    );
  }
  const runnable = LANGUAGES.filter((l) => l.judge0Id !== null);
  assert.equal(runnable.length, 10, `expected 10 server-runnable languages, found ${runnable.length}`);
});

test('LANGUAGE_BY_ID and languageByExtension resolve every language', () => {
  for (const lang of LANGUAGES) {
    assert.equal(LANGUAGE_BY_ID[lang.id], lang, `LANGUAGE_BY_ID is missing ${lang.id}`);
    assert.equal(languageByExtension(`solution${lang.extension}`), lang, `extension ${lang.extension} does not resolve`);
  }
  // An unknown extension must not throw: it means "plain text", not a crash.
  // The helper returns null (not undefined) — callers use `?? LANGUAGE_BY_ID.plaintext`.
  assert.equal(languageByExtension('notes.zzz'), null);
  assert.equal(languageByExtension(''), null);
});

test('no two languages claim the same extension', () => {
  const seen = new Map();
  for (const lang of LANGUAGES) {
    assert.ok(!seen.has(lang.extension), `${lang.extension} is claimed by both ${seen.get(lang.extension)} and ${lang.id}`);
    seen.set(lang.extension, lang.id);
  }
});

test('the problem bank is non-empty and every problem is solvable in the editor', () => {
  assert.ok(PROBLEMS.length > 0, 'the problem bank is empty');
  for (const problem of PROBLEMS) {
    assert.ok(problem.id && problem.title, 'a problem is missing id/title');
    assert.ok(typeof problem.statement === 'string' && problem.statement.length > 40, `${problem.id} has no statement`);
  }
  const ids = new Set(PROBLEMS.map((p) => p.id));
  assert.equal(ids.size, PROBLEMS.length, 'problem ids must be unique');
});

test('OT round-trip: diffToOp then applyOp reproduces the text exactly', () => {
  const cases = [
    ['', 'hello'],
    ['hello', ''],
    ['abcdef', 'abXYZdef'],
    ['aaa', 'aaaa'],
    ['line1\nline2', 'line1\ninserted\nline2'],
    ['  spaced  ', ' spaced '],
  ];
  for (const [before, after] of cases) {
    const op = diffToOp(before, after);
    assert.equal(applyOp(before, op), after, `op did not reproduce ${JSON.stringify(after)}`);
  }
});

test('compose is associative on a chain of edits', () => {
  const base = 'the quick brown fox';
  const a = diffToOp(base, 'the quick red fox');
  const b = diffToOp('the quick red fox', 'a quick red fox');
  const c = diffToOp('a quick red fox', 'a quick red fox!');

  const left = compose(compose(a, b), c);
  const right = compose(a, compose(b, c));
  assert.equal(applyOp(base, left), applyOp(base, right), 'compose must be associative');
});

test('transform converges regardless of which side is applied first', () => {
  const base = '0123456789';
  const mine = diffToOp(base, '0123XYZ456789');
  const theirs = diffToOp(base, '0123456789abc');

  const [minePrime, theirsPrime] = transform(mine, theirs);
  const a = applyOp(applyOp(base, mine), theirsPrime);
  const b = applyOp(applyOp(base, theirs), minePrime);
  assert.equal(a, b, 'concurrent edits must converge to the same document');
});
