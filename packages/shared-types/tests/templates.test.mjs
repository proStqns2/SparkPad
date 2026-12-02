// Templates are executable interview plans, not static marketing content.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM_BY_ID } from '../problems.mjs';
import { SIGNAL_BY_ID } from '../rubric.mjs';
import {
  TEMPLATES,
  TEMPLATE_BY_ID,
  TEMPLATE_TAGS,
  INTERVIEW_LEVELS,
  PROMPT_BY_ID,
  templateSchema,
  templateSchedule,
  instantiate,
  suggestTemplates,
  validateTemplate,
} from '../templates.mjs';

test('all built-in templates validate and have unique, resolvable sections', () => {
  assert.equal(TEMPLATES.length, 11);
  assert.equal(new Set(TEMPLATES.map((template) => template.id)).size, TEMPLATES.length);
  for (const template of TEMPLATES) {
    assert.equal(TEMPLATE_BY_ID[template.id], template);
    assert.equal(templateSchema.safeParse(template).ok, true);
    assert.ok(template.sectionMinutes > 0);
    assert.ok(Math.abs(Object.values(template.rubricWeights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9);
    assert.equal(new Set(template.sections.map((section) => section.id)).size, template.sections.length);
    for (const section of template.sections) {
      assert.ok(section.minutes > 0);
      for (const id of section.problemIds) assert.ok(PROBLEM_BY_ID[id], `${template.id} references ${id}`);
      for (const id of section.signals) assert.ok(SIGNAL_BY_ID[id], `${template.id} references signal ${id}`);
    }
  }
  assert.ok(TEMPLATE_TAGS.includes('Algorithms'));
  assert.ok(INTERVIEW_LEVELS.some((level) => level.id === 'senior'));
  assert.ok(PROMPT_BY_ID.ownership);
});

test('templateSchedule allocates exact minute budgets without mutating the template', () => {
  const template = TEMPLATES[0];
  const before = JSON.stringify(template);
  for (const durationMinutes of [10, 17, 45, 60, 120, 240]) {
    const schedule = templateSchedule(template, { durationMinutes });
    assert.equal(schedule.durationMinutes, durationMinutes);
    assert.equal(schedule.sections.reduce((sum, section) => sum + section.minutes, 0), durationMinutes);
    assert.equal(schedule.sections[0].startsAtMinute, 0);
    for (let i = 1; i < schedule.sections.length; i += 1) {
      assert.equal(schedule.sections[i].startsAtMinute, schedule.sections[i - 1].endsAtMinute);
    }
    assert.equal(schedule.sections.at(-1).endsAtMinute, durationMinutes);
    assert.ok(schedule.sections.every((section) => section.minutes >= 1));
  }
  assert.equal(JSON.stringify(template), before);
});

test('instantiate creates a deduplicated, room-ready plan with normalized rubric weights', () => {
  const plan = instantiate(TEMPLATES[0], {
    title: 'Custom screen',
    language: 'typescript',
    durationMinutes: 37,
    problemIds: ['two-sum'],
    candidateName: 'Ada',
    interviewerName: 'Grace',
    rubricWeights: { technicalScore: 0.8 },
    now: 1234,
  });
  assert.equal(plan.title, 'Custom screen');
  assert.equal(plan.language, 'typescript');
  assert.equal(plan.durationMinutes, 37);
  assert.equal(plan.createdAt, 1234);
  assert.equal(plan.candidateName, 'Ada');
  assert.equal(new Set(plan.problemIds).size, plan.problemIds.length);
  assert.ok(plan.problemIds.includes('two-sum'));
  assert.ok(Math.abs(Object.values(plan.rubricWeights).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(plan.schedule.sections.at(-1).endsAtMinute, 37);
});

test('suggestions explain level, topic and duration fit; invalid levels are harmless', () => {
  const suggestions = suggestTemplates({ level: 'mid', tags: ['SQL'], minutes: 60, limit: 3 });
  assert.ok(suggestions.length > 0 && suggestions.length <= 3);
  assert.ok(suggestions[0].score >= suggestions.at(-1).score);
  assert.ok(suggestions.some((entry) => entry.template.id === 'data-sql'));
  assert.ok(suggestions.some((entry) => entry.reasons.length > 0));
  assert.doesNotThrow(() => suggestTemplates({ level: 'made-up', limit: 2 }));
  assert.equal(suggestTemplates({ level: 'made-up', limit: 2 }).length, 0);
});

test('validateTemplate returns schema, semantic and budget warnings instead of throwing', () => {
  const valid = validateTemplate(TEMPLATES[0]);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.warnings, []);

  const missingProblem = structuredClone(TEMPLATES[0]);
  missingProblem.sections[0].problemIds = ['not-in-bank'];
  const invalid = validateTemplate(missingProblem);
  assert.equal(invalid.ok, false);
  assert.match(invalid.issues[0].message, /Unknown problem/);

  const overBudget = structuredClone(TEMPLATES[0]);
  overBudget.durationMinutes = 10;
  const warned = validateTemplate(overBudget);
  assert.equal(warned.ok, true);
  assert.ok(warned.warnings[0].includes('minutes'));

  const badShape = validateTemplate({ id: '!', name: 'x' });
  assert.equal(badShape.ok, false);
  assert.ok(badShape.issues.length > 0);
});
