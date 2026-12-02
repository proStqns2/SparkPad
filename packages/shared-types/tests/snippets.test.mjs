// A snippet is a ready-to-insert, named, language-tagged piece of working code.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SNIPPETS,
  SNIPPET_BY_ID,
  SNIPPET_LANGUAGES,
  SNIPPET_TAGS,
  snippetsForLanguage,
  searchSnippets,
  snippetsAsContext,
} from '../snippets.mjs';

test('snippet catalogue has unique, non-empty records and correct facets', () => {
  assert.equal(SNIPPETS.length, 34);
  assert.equal(new Set(SNIPPETS.map((snippet) => snippet.id)).size, SNIPPETS.length);
  for (const snippet of SNIPPETS) {
    assert.equal(SNIPPET_BY_ID[snippet.id], snippet);
    assert.ok(snippet.title && snippet.description && snippet.code.trim());
    assert.ok(snippet.language && snippet.tags.length > 0 && snippet.complexity);
    assert.doesNotMatch(snippet.code, /TODO: implement|Your solution here/);
  }
  assert.ok(SNIPPET_LANGUAGES.includes('python'));
  assert.ok(SNIPPET_LANGUAGES.includes('sql'));
  assert.ok(SNIPPET_TAGS.includes('graph'));
});

test('language and free-text filters return ranked results', () => {
  const python = snippetsForLanguage('python');
  assert.ok(python.length > 0);
  assert.ok(python.every((snippet) => snippet.language === 'python'));

  const results = searchSnippets('binary search', { language: 'python', limit: 5 });
  assert.ok(results.length > 0);
  assert.equal(results[0].id, 'py-binary-search');
  assert.ok(results.every((snippet) => snippet.language === 'python'));
  assert.ok(searchSnippets('', { tag: 'shortest-path' }).every((snippet) => snippet.tags.includes('shortest-path')));
  assert.deepEqual(searchSnippets('unlikely-to-exist'), []);
});

test('AI context rendering respects its character budget and includes attribution', () => {
  const snippet = SNIPPET_BY_ID['py-binary-search'];
  const context = snippetsAsContext([snippet], { maxChars: snippet.code.length + 200 });
  assert.match(context, /Binary search/);
  assert.match(context, /python/);
  assert.ok(context.length <= snippet.code.length + 200);
  assert.equal(snippetsAsContext([snippet], { maxChars: 1 }), '');
  assert.equal(snippetsAsContext([]), '');
});
