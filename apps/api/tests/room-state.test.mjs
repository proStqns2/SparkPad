import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluationFromPersistedRow, Room } from '../server/roomStore.js';
import { PROBLEM_BY_ID } from 'sparkpad-shared/problems';

const problemId = 'longest-substring-without-repeating-characters';

function makeRoom(problem = PROBLEM_BY_ID[problemId]) {
  return new Room({
    code: 'K7M2P9Q',
    title: 'Security test room',
    language: 'python',
    hostId: 'host-1',
    hostName: 'Interviewer',
    problem,
  });
}

test('candidate room state contains only explicitly revealed hints and no private evaluation data', () => {
  const room = makeRoom();
  room.scratchpad = 'interviewer-only notes';
  room.evaluation.privateNotes = 'private rubric notes';

  const hidden = room.stateFor('candidate', 'candidate-socket');
  assert.equal(hidden.problem.solution, null);
  assert.deepEqual(hidden.problem.hints, []);
  assert.deepEqual(hidden.problem.revealedHints, []);
  assert.equal('scratchpad' in hidden, false);
  assert.equal('evaluation' in hidden, false);
  assert.ok(hidden.problem.testCases.filter((item) => item.hidden).every((item) =>
    !('stdin' in item) && !('expectedStdout' in item)));

  room.revealedHintIndices.add(0);
  const revealed = room.stateFor('candidate', 'candidate-socket');
  assert.deepEqual(revealed.problem.revealedHintIndices, [0]);
  assert.deepEqual(revealed.problem.revealedHints, [{ index: 0, hint: room.problem.hints[0] }]);
  assert.deepEqual(revealed.problem.hints, [], 'unrevealed hint list remains redacted');
  room.destroy();
});

test('interviewer room state retains private problem and rubric material', () => {
  const room = makeRoom();
  room.scratchpad = 'interviewer-only notes';
  room.evaluation.privateNotes = 'private rubric notes';

  const state = room.stateFor('interviewer', 'owner-socket');
  assert.ok(state.problem.hints.length > 0);
  assert.ok(state.problem.solution?.python);
  assert.equal(state.scratchpad, 'interviewer-only notes');
  assert.equal(state.evaluation.privateNotes, 'private rubric notes');
  room.destroy();
});

test('persisted five-dimension rubric rows rehydrate into the shared evaluation shape', () => {
  const updatedAt = Date.parse('2026-11-15T12:00:00.000Z');
  const evaluation = evaluationFromPersistedRow({
    interviewer_id: 'owner-1',
    technical_score: 8,
    communication_score: 7,
    problem_solving_score: 9,
    code_quality_score: 6,
    collaboration_score: 5,
    private_notes: 'private',
    recommendation: 'hire',
    signals: ['clarifies-ambiguity'],
    summary: 'Strong, careful approach.',
    rubric: { custom: { score: 4 } },
    updated_at: new Date(updatedAt).toISOString(),
  });
  assert.equal(evaluation.technicalScore, 8);
  assert.equal(evaluation.codeQualityScore, 6);
  assert.equal(evaluation.collaborationScore, 5);
  assert.equal(evaluation.privateNotes, 'private');
  assert.equal(evaluation.recommendation, 'hire');
  assert.equal(evaluation.updatedAt, updatedAt);
  assert.equal(evaluation.updatedBy, 'owner-1');
  assert.equal(evaluation.rubric.custom.score, 4);
  assert.deepEqual(evaluation.signals, ['clarifies-ambiguity']);
});

test('candidate edit permissions are authoritative room state and file positions stay contiguous', () => {
  const room = makeRoom(null);
  const files = room.listFiles();
  assert.equal(room.stateFor('candidate').candidateCanEdit, true);

  room.candidateCanEdit = false;
  assert.equal(room.stateFor('candidate').candidateCanEdit, false);
  assert.ok(room.moveFile(files.at(-1).id, 0));
  assert.deepEqual(room.listFiles().map((file) => file.position), [0, 1, 2]);
  assert.equal(room.listFiles()[0].id, files.at(-1).id);

  assert.equal(room.deleteFile(files[1].id), true);
  assert.deepEqual(room.listFiles().map((file) => file.position), [0, 1]);
  room.destroy();
});
