// ─────────────────────────────────────────────────────────────────────────────
// packages/database/src/sql.js — the typed SQL surface.
//
// Every table, view, function and enum the application is allowed to touch is
// named here once. Call sites compose strings from these constants instead of
// writing SQL literals, which means:
//   • a column rename is a one-line change plus a compiler-free grep,
//   • a table that does not exist in the migrations cannot be referenced,
//   • the test suite can assert that every name below appears in the SQL.
//
// This module is deliberately dependency-free so the browser bundle can import
// the constants without pulling in a Postgres driver.
// ─────────────────────────────────────────────────────────────────────────────

/** Table names, exactly as they exist in `public`. */
export const TABLES = Object.freeze({
  profiles: 'profiles',
  interviewRooms: 'interview_rooms',
  roomFiles: 'room_files',
  interviewEvaluations: 'interview_evaluations',
  executionLogs: 'execution_logs',
  roomChatMessages: 'room_chat_messages',
  aiConversations: 'ai_conversations',
  agentFeedback: 'agent_feedback',
  speechRecordings: 'speech_recordings',
});

/** Views created by migration 0002. Read-only by convention. */
export const VIEWS = Object.freeze({
  roomOverview: 'room_overview',
  roomEvaluationSummary: 'room_evaluation_summary',
});

/** Stored functions (RPCs). */
export const FUNCTIONS = Object.freeze({
  roomByCode: 'room_by_code',
  myRoomHistory: 'my_room_history',
  searchRooms: 'search_rooms',
  pruneOldData: 'prune_old_data',
  generateRoomCode: 'generate_room_code',
});

/**
 * The closed vocabularies. These mirror CHECK constraints in the migrations;
 * the test suite compares them so the two cannot drift.
 */
export const ENUMS = Object.freeze({
  profileRole: Object.freeze(['interviewer', 'candidate']),
  themePreference: Object.freeze(['obsidian', 'spark']),
  roomStatus: Object.freeze(['active', 'completed']),
  recommendation: Object.freeze(['pending', 'strong_hire', 'hire', 'lean_hire', 'lean_no_hire', 'no_hire', 'strong_no_hire']),
  agent: Object.freeze(['interviewer', 'reviewer', 'coach', 'architect']),
  speechKind: Object.freeze(['dictation', 'narration']),
  chatRole: Object.freeze(['interviewer', 'candidate']),
});

/**
 * Room codes. The alphabet deliberately omits every character a person can
 * misread on a call: I, L, O (vs 1, 0) and 0, 1 themselves. A code is read aloud
 * in an interview, so "was that an I or a 1" is a real support ticket.
 *
 * Must stay in sync with the generator in migration 0001 and the CHECK
 * constraint that migration creates — the test suite compares all three.
 */
export const ROOM_CODE_PATTERN = /^[A-HJ-KM-NP-Z2-9]{4,12}$/;

/** Rubric dimensions, in the order the UI shows them. */
export const RUBRIC_DIMENSIONS = Object.freeze([
  'technical_score',
  'communication_score',
  'problem_solving_score',
  'code_quality_score',
  'collaboration_score',
]);

/** How long browser-side caches may treat a room snapshot as fresh. */
export const ROOM_SNAPSHOT_TTL_MS = 15_000;

/**
 * Build a PostgREST select string for a table, asserting that the columns
 * requested are non-empty. PostgREST treats `select=` (empty) as "all columns",
 * which silently defeats least-privilege views — so this refuses instead.
 *
 * @param {string[]} columns
 * @param {{count?: 'exact'|'planned'|'estimated'}} [options]
 * @returns {string}
 */
export function selectColumns(columns, options = {}) {
  if (!Array.isArray(columns) || columns.length === 0) {
    throw new Error('selectColumns: refusing an empty select list (PostgREST would return every column).');
  }
  for (const column of columns) {
    if (typeof column !== 'string' || !/^[a-z_][a-z0-9_]*(:[a-z_][a-z0-9_]*)?$/.test(column)) {
      throw new Error(`selectColumns: "${column}" is not a plain column reference.`);
    }
  }
  const list = columns.join(',');
  return options.count ? `${list}` : list;
}

/**
 * PostgREST orders an `in.(...)` filter by the order of the list, so a malformed
 * value is an injection risk. Validate every element against a shape.
 *
 * @param {string[]} values
 * @param {RegExp} [pattern]
 * @returns {string} PostgREST list literal, e.g. `(a,b,c)`
 */
export function inList(values, pattern = /^[A-Za-z0-9_.:-]{1,64}$/) {
  if (!Array.isArray(values) || values.length === 0) return '(null)';
  for (const value of values) {
    if (typeof value !== 'string' || !pattern.test(value)) {
      throw new Error(`inList: "${String(value)}" does not match ${pattern}`);
    }
  }
  return `(${values.join(',')})`;
}

export default { TABLES, VIEWS, FUNCTIONS, ENUMS, RUBRIC_DIMENSIONS, selectColumns, inList };
