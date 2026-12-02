// The problem catalogue is data, but it is also a public API. Test its joins,
// filters and candidate-safe redaction as a single contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PROBLEMS,
  PROBLEM_BY_ID,
  PROBLEM_INDEX,
  PROBLEM_FACETS,
  REFERENCE_SOLUTIONS,
  searchProblems,
  problemListItem,
  problemDetail,
  relatedProblems,
  problemStats,
  problemAsContext,
} from '../index.mjs';
import { TEMPLATES } from '../templates.mjs';

test('the enriched bank has unique ids and preserves every template reference', () => {
  assert.equal(ALL_PROBLEMS.length, 20);
  assert.equal(new Set(ALL_PROBLEMS.map((problem) => problem.id)).size, ALL_PROBLEMS.length);
  for (const problem of ALL_PROBLEMS) {
    assert.equal(PROBLEM_INDEX[problem.id], problem);
    assert.equal(PROBLEM_BY_ID[problem.id].id, problem.id);
    assert.ok(problem.title && problem.statement.length > 40);
    assert.ok(Array.isArray(problem.tags));
    assert.ok(Array.isArray(problem.testCases));
  }
  for (const template of TEMPLATES) {
    for (const section of template.sections) {
      for (const id of section.problemIds) assert.ok(PROBLEM_INDEX[id], `${template.id}/${section.id} references missing ${id}`);
    }
  }
});

test('test cases have valid, problem-scoped ids and parse through their runtime schema', () => {
  for (const problem of ALL_PROBLEMS) {
    const ids = new Set();
    for (const testCase of problem.testCases) {
      assert.ok(testCase.id && testCase.name);
      assert.ok(!ids.has(testCase.id), `duplicate case ${problem.id}/${testCase.id}`);
      ids.add(testCase.id);
      assert.equal(typeof testCase.hidden, 'boolean');
      assert.ok(testCase.timeoutMs >= 50);
    }
  }
});

test('search ranks, filters, paginates and returns stable metadata', () => {
  const twoSum = searchProblems('two sum', { limit: 20 });
  assert.equal(twoSum.total, 1);
  assert.equal(twoSum.items[0].id, 'two-sum');

  const hashProblems = searchProblems('', { tags: ['Hash Map'], difficulty: 'Medium', limit: 100 });
  assert.ok(hashProblems.total > 0);
  assert.ok(hashProblems.items.every((problem) => problem.difficulty === 'Medium' && problem.tags.includes('Hash Map')));

  const google = searchProblems('', { company: 'Google', limit: 100 });
  assert.ok(google.total > 0);
  assert.ok(google.items.every((problem) => problem.companies.includes('Google')));

  const pythonOnly = searchProblems('', { language: 'python', limit: 100 });
  assert.ok(pythonOnly.items.every((problem) => problem.languages.includes('python')));
  const page = searchProblems('', { sort: 'title', offset: 2, limit: 3 });
  assert.equal(page.items.length, 3);
  assert.deepEqual(page.items.map((problem) => problem.title), [...page.items.map((problem) => problem.title)].sort((a, b) => a.localeCompare(b)));
  assert.equal(searchProblems('', { offset: 1_000, limit: 10 }).items.length, 0);
  assert.ok(searchProblems('', { sort: 'difficulty-desc', limit: 100 }).items[0].difficulty === 'Hard');
});

test('public list cards omit statements, hint text, test fixtures and solution source', () => {
  const item = problemListItem(PROBLEM_INDEX['longest-substring-without-repeating-characters']);
  assert.equal(item.id, 'longest-substring-without-repeating-characters');
  assert.ok(item.hintCount > 0);
  for (const privateField of ['hints', 'statement', 'testCases', 'solution', 'searchable']) {
    assert.equal(privateField in item, false, `${privateField} should not ship in the catalog card`);
  }
  assert.deepEqual(problemListItem('does-not-exist'), null);
});

test('candidate detail redacts hidden input, expected output, hints and solution source', () => {
  const detail = problemDetail('longest-substring-without-repeating-characters');
  assert.ok(detail);
  assert.ok(detail.visibleTestCount > 0);
  assert.ok(detail.hiddenTestCount > 0);
  assert.equal(detail.solution, null);
  assert.deepEqual(detail.solutionLanguages.sort(), ['javascript', 'python']);
  assert.deepEqual(detail.hints, []);
  assert.ok(detail.hintCount > 0);
  const hidden = detail.testCases.find((testCase) => testCase.hidden);
  assert.ok(hidden);
  assert.equal(hidden.stdin, undefined);
  assert.equal(hidden.expectedStdout, undefined);
  assert.equal(hidden.explanation, undefined);

  const interviewer = problemDetail('longest-substring-without-repeating-characters', {
    includeSolution: true,
    revealHidden: true,
    revealHints: true,
  });
  assert.match(interviewer.solution.python, /def longest_unique/);
  assert.equal(interviewer.hints.length, interviewer.hintCount);
  assert.ok(interviewer.testCases.find((testCase) => testCase.hidden).stdin);
  assert.equal(interviewer.visibleTestCount + interviewer.hiddenTestCount, interviewer.testCases.length);
  assert.equal(problemDetail('does-not-exist'), null);
});

test('SQL details expose schema and sample rows, not fake executable test cases', () => {
  const sql = problemDetail('top-earners-per-department', { includeSolution: true });
  assert.ok(sql.schema);
  assert.ok(sql.sampleRows);
  assert.equal(sql.testCases.length, 0);
  assert.match(sql.solution.sql, /ROW_NUMBER/);
  assert.deepEqual(sql.solutionLanguages, ['sql']);
});

test('related problems and compact AI context are useful and bounded', () => {
  const related = relatedProblems('two-sum', 4);
  assert.ok(related.length > 0 && related.length <= 4);
  assert.ok(related.every((problem) => problem.id !== 'two-sum'));
  assert.deepEqual(relatedProblems('missing'), []);

  const problem = PROBLEM_INDEX['two-sum'];
  const context = problemAsContext(problem, { maxStatement: 60 });
  assert.match(context, /Two Sum/);
  assert.ok(context.length < problemAsContext(problem).length);
  assert.match(context, /Tags:/);
});

test('facets and global statistics reflect the same source of truth', () => {
  const stats = problemStats();
  assert.equal(stats.total, ALL_PROBLEMS.length);
  assert.equal(Object.values(stats.byDifficulty).reduce((sum, count) => sum + count, 0), ALL_PROBLEMS.length);
  assert.equal(stats.withSolutions, Object.keys(REFERENCE_SOLUTIONS).length);
  assert.ok(stats.testCases > 50);
  assert.ok(stats.tags > 0 && stats.companies > 0 && stats.languages > 0);
  assert.equal(PROBLEM_FACETS.difficulty.reduce((sum, facet) => sum + facet.count, 0), ALL_PROBLEMS.length);
  assert.ok(PROBLEM_FACETS.tags.every((facet) => facet.count > 0));
});
