// ─────────────────────────────────────────────────────────────────────────────
// packages/database/tests/sql.test.mjs — the schema contract.
//
// These tests do not need a database. They check the invariants that a database
// cannot check for you: that the constants the app compiles against actually
// exist in the SQL we ship, that the enums match the CHECK constraints, and that
// the things we claim are protected (evaluations, service keys, path traversal)
// really are.
// ─────────────────────────────────────────────────────────────────────────────
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TABLES,
  VIEWS,
  FUNCTIONS,
  ENUMS,
  ROOM_CODE_PATTERN,
  RUBRIC_DIMENSIONS,
  selectColumns,
  inList,
} from '../src/sql.js';
import { readMigrations, splitStatements, planMigrations } from '../src/migrate.mjs';

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = readMigrations();
const ALL_SQL = MIGRATIONS.map((m) => m.sql).join('\n');
const SEED_SQL = readMigrations(path.join(PACKAGE_DIR, 'seed'))
  .map((m) => m.sql)
  .join('\n');

// ── Every identifier the application uses must exist ────────────────────────

test('every table constant is created by a migration', () => {
  for (const table of Object.values(TABLES)) {
    const pattern = new RegExp(`create table if not exists public\\.${table}\\b`, 'i');
    assert.match(ALL_SQL, pattern, `table "${table}" is referenced but never created`);
  }
});

test('every view constant is created by a migration', () => {
  for (const view of Object.values(VIEWS)) {
    const pattern = new RegExp(`create or replace view public\\.${view}\\b`, 'i');
    assert.match(ALL_SQL, pattern, `view "${view}" is referenced but never created`);
  }
});

test('every function constant is created by a migration', () => {
  for (const fn of Object.values(FUNCTIONS)) {
    const pattern = new RegExp(`create or replace function public\\.${fn}\\b`, 'i');
    assert.match(ALL_SQL, pattern, `function "${fn}" is referenced but never created`);
  }
});

// ── Enums must match the CHECK constraints, or the UI offers invalid values ──

test('room status enum matches the CHECK constraint', () => {
  assert.match(ALL_SQL, /status\s+text not null default 'active'/, 'rooms.status default changed');
  for (const value of ENUMS.roomStatus) {
    assert.match(ALL_SQL, new RegExp(`'${value}'`), `status value "${value}" missing from SQL`);
  }
});

test('recommendation enum matches the CHECK constraint', () => {
  for (const value of ENUMS.recommendation) {
    assert.match(ALL_SQL, new RegExp(`'${value}'`), `recommendation "${value}" missing`);
  }
});

test('agent enum matches the agent list the engine exposes', () => {
  // The engine's four agents are interviewer, reviewer, coach, architect.
  assert.deepEqual([...ENUMS.agent], ['interviewer', 'reviewer', 'coach', 'architect']);
  for (const value of ENUMS.agent) {
    assert.match(ALL_SQL, new RegExp(`'${value}'`), `agent "${value}" missing from SQL`);
  }
});

test('speech kind enum matches the dictation/narration constraint', () => {
  assert.deepEqual([...ENUMS.speechKind], ['dictation', 'narration']);
});

test('rubric dimensions all exist as columns', () => {
  for (const column of RUBRIC_DIMENSIONS) {
    assert.match(ALL_SQL, new RegExp(`${column}\\s+int`), `rubric column "${column}" missing`);
  }
});

test('expanded rubric persists all scores, signals and the seven shared verdicts', () => {
  assert.match(ALL_SQL, /add column if not exists signals jsonb/i);
  assert.match(ALL_SQL, /add column if not exists summary text/i);
  for (const verdict of ['lean_hire', 'lean_no_hire']) {
    assert.ok(ENUMS.recommendation.includes(verdict), `application enum is missing ${verdict}`);
    assert.match(ALL_SQL, new RegExp(`'${verdict}'`), `database constraint is missing ${verdict}`);
  }
  const viewStart = ALL_SQL.lastIndexOf('create or replace view public.room_evaluation_summary');
  const weightedView = ALL_SQL.slice(viewStart);
  for (const column of RUBRIC_DIMENSIONS) {
    assert.match(weightedView, new RegExp(`e\\.${column}`), `evaluation summary ignores ${column}`);
  }
  assert.match(weightedView, /security_invoker = true/);
});

// ── Security invariants ────────────────────────────────────────────────────

test('RLS is enabled on every table that holds user data', () => {
  const sensitive = [
    TABLES.profiles,
    TABLES.interviewRooms,
    TABLES.roomFiles,
    TABLES.interviewEvaluations,
    TABLES.executionLogs,
    TABLES.roomChatMessages,
    TABLES.aiConversations,
    TABLES.agentFeedback,
    TABLES.speechRecordings,
  ];
  for (const table of sensitive) {
    assert.match(
      ALL_SQL,
      new RegExp(`alter table public\\.${table}\\s+enable row level security`, 'i'),
      `RLS is not enabled on ${table}`,
    );
  }
});

test('evaluations are never readable by a non-owner', () => {
  const policy = ALL_SQL.slice(ALL_SQL.indexOf('"evaluations interviewer only"'));
  assert.match(policy, /interviewer_id = auth\.uid\(\)/, 'evaluation policy lost its owner check');
  assert.doesNotMatch(policy.slice(0, 400), /using \(true\)/, 'evaluation policy became world-readable');
});

test('the admin client refuses to construct in a browser', async () => {
  // Simulate a browser without a real DOM: the guard only checks `window`.
  const { createAdminClient } = await import('../src/client.mjs');
  const originalWindow = globalThis.window;
  globalThis.window = {};
  try {
    assert.throws(
      () => createAdminClient({ url: 'https://x.supabase.co', serviceKey: 'service-role-key' }),
      /must never run in a browser/,
    );
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test('a missing configuration is a typed outcome, not a throw', async () => {
  const { createAdminClient } = await import('../src/client.mjs');
  const result = createAdminClient({ url: '', serviceKey: '' });
  assert.equal(result.enabled, false);
  assert.equal(result.client, null);
  assert.equal(result.reason, 'missing_url');
});

test('anon scope is allowed in a browser (it is a public key)', async () => {
  const { createServerClient } = await import('../src/client.mjs');
  const originalWindow = globalThis.window;
  globalThis.window = {};
  try {
    // An empty config must not throw even in a browser — the app boots offline.
    const result = createServerClient({ url: '', anonKey: '' });
    assert.equal(result.enabled, false);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test('room file names cannot traverse directories', () => {
  assert.match(ALL_SQL, /room_files_name_is_basename/, 'path-traversal constraint removed');
  assert.match(ALL_SQL, /name not like '%\/%'/, 'forward-slash guard removed');
});

test('prune_old_data is not callable by client roles', () => {
  assert.match(
    ALL_SQL,
    /revoke all on function public\.prune_old_data\(int\) from public, anon, authenticated/,
    'retention function became client-callable',
  );
});

test('views use security_invoker so RLS is not bypassed', () => {
  const viewBlocks = ALL_SQL.match(/create or replace view[\s\S]*?;/gi) || [];
  assert.ok(viewBlocks.length >= 2, 'expected at least two views');
  for (const block of viewBlocks) {
    assert.match(block, /security_invoker = true/, `view bypasses RLS:\n${block.slice(0, 120)}`);
  }
});

// ── Room codes ─────────────────────────────────────────────────────────────

test('room code pattern rejects ambiguous characters', () => {
  assert.equal(ROOM_CODE_PATTERN.test('SPARK7Q'), true);
  assert.equal(ROOM_CODE_PATTERN.test('HSTR42B'), true);
  assert.equal(ROOM_CODE_PATTERN.test('ABC'), false, 'too short');
  assert.equal(ROOM_CODE_PATTERN.test('lowercase'), false, 'not upper case');
  assert.equal(ROOM_CODE_PATTERN.test('ABCDEFGHIJKLMN'), false, 'too long');
  for (const ambiguous of ['I', 'L', 'O', '0', '1']) {
    assert.equal(
      ROOM_CODE_PATTERN.test(`ABC${ambiguous}23`),
      false,
      `"${ambiguous}" must not appear in a room code`,
    );
  }
});

test('the code generator alphabet matches the pattern', () => {
  const match = ALL_SQL.match(/alphabet constant text := '([^']+)'/);
  assert.ok(match, 'generate_room_code alphabet not found');
  const alphabet = match[1];
  assert.equal(alphabet.length, 31, 'alphabet should be 31 unambiguous characters');

  // ROOM_CODE_PATTERN is an anchored regex that requires 4-12 characters, so a
  // single character cannot be tested against it directly (and should not be —
  // /^[A-Z]{4,12}$/.test('A') is false for the right reason). Test the class
  // membership instead.
  const source = ROOM_CODE_PATTERN.source; // ^[A-HJ-KM-NP-Z2-9]{4,12}$
  const charClass = source.slice(source.indexOf('['), source.indexOf(']') + 1);
  for (const char of alphabet) {
    assert.ok(
      new RegExp(`^${charClass}$`).test(char),
      `alphabet character "${char}" is not allowed by ${ROOM_CODE_PATTERN}`,
    );
  }
  assert.doesNotMatch(alphabet, /[ILO01]/, 'alphabet contains an ambiguous character');
});

// ── Query builders ─────────────────────────────────────────────────────────

test('selectColumns refuses an empty list', () => {
  assert.throws(() => selectColumns([]), /empty select list/);
  assert.equal(selectColumns(['id', 'room_code']), 'id,room_code');
});

test('selectColumns rejects anything that is not a plain column', () => {
  assert.throws(() => selectColumns(['id; drop table profiles']), /not a plain column/);
  assert.throws(() => selectColumns(['*']), /not a plain column/);
  assert.equal(selectColumns(['profiles:full_name']), 'profiles:full_name');
});

test('inList validates every element', () => {
  assert.equal(inList(['a', 'b']), '(a,b)');
  assert.equal(inList([]), '(null)');
  assert.throws(() => inList(['ok', "bad value"]), /does not match/);
  assert.throws(() => inList(["x') or ('1"]), /does not match/);
});

// ── Migrations ─────────────────────────────────────────────────────────────

test('migrations are ordered by their numeric prefix', () => {
  const names = MIGRATIONS.map((m) => m.name);
  const numbered = names.every((name) => /^\d{4}_/.test(name));
  assert.ok(numbered, `every migration needs a 4-digit prefix: ${names.join(', ')}`);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en')));
});

test('every migration splits into balanced, non-empty statements', () => {
  for (const migration of MIGRATIONS) {
    const statements = splitStatements(migration.sql);
    assert.ok(statements.length > 0, `${migration.name} produced no statements`);
    for (const statement of statements) {
      assert.ok(statement.length > 8, `${migration.name}: suspiciously short statement "${statement}"`);
      const dollarQuotes = (statement.match(/\$\$/g) || []).length;
      assert.equal(dollarQuotes % 2, 0, `${migration.name}: unbalanced $$ in "${statement.slice(0, 60)}…"`);
    }
  }
});

test('dollar-quoted function bodies survive the splitter intact', () => {
  const migration = MIGRATIONS.find((m) => m.name.startsWith('0002'));
  const statements = splitStatements(migration.sql);
  const lifecycle = statements.find((s) => s.includes('sync_room_lifecycle()'));
  assert.ok(lifecycle, 'sync_room_lifecycle function statement not found');
  assert.match(lifecycle, /create or replace function public\.sync_room_lifecycle/, 'prologue lost');
  assert.match(lifecycle, /end;\s*\$\$$/, 'epilogue lost — the splitter cut the function body');
  // The body's own semicolons must all still be inside this one statement.
  assert.ok(lifecycle.split('\n').length > 10, 'function body was truncated');
});

test('the splitter drops transaction wrappers', () => {
  const statements = splitStatements('begin;\ncreate table t(a int);\ncommit;');
  assert.deepEqual(statements, ['create table t(a int)']);
});

test('the splitter does not split on a semicolon inside a string literal', () => {
  const statements = splitStatements("create policy p on t using (note = 'a;b');");
  assert.equal(statements.length, 1);
  assert.match(statements[0], /'a;b'/);
});

test('the splitter ignores comments', () => {
  const sql = '-- a comment with a ; semicolon\ncreate table t(a int);\n/* block ; comment */';
  const statements = splitStatements(sql);
  assert.deepEqual(statements, ['create table t(a int)']);
});

test('planMigrations separates pending, applied and drifted files', () => {
  const migrations = [
    { name: '0001_a.sql', checksum: 'aaa' },
    { name: '0002_b.sql', checksum: 'bbb' },
    { name: '0003_c.sql', checksum: 'ccc' },
  ];
  const applied = new Map([
    ['0001_a.sql', 'aaa'],
    ['0002_b.sql', 'CHANGED'],
  ]);
  const { pending, drift, skipped } = planMigrations(migrations, applied);
  assert.deepEqual(pending.map((m) => m.name), ['0003_c.sql']);
  assert.deepEqual(drift.map((m) => m.name), ['0002_b.sql']);
  assert.deepEqual(skipped.map((m) => m.name), ['0001_a.sql']);
});

// ── Seed ───────────────────────────────────────────────────────────────────

test('the seed is idempotent by construction', () => {
  const inserts = SEED_SQL.match(/insert into public\.\w+/gi) || [];
  assert.ok(inserts.length >= 6, `expected the seed to insert into several tables, found ${inserts.length}`);
  const conflicts = SEED_SQL.match(/on conflict \(id\) do nothing/gi) || [];
  assert.equal(
    conflicts.length,
    inserts.length,
    'every insert in the seed must end with `on conflict (id) do nothing` so re-running is safe',
  );
});

test('the seed refuses to run without the demo auth users', () => {
  assert.match(SEED_SQL, /if v_interviewer is null or v_candidate is null then/, 'seed guard removed');
  assert.match(SEED_SQL, /return;/, 'seed guard does not bail out');
});

test('every room code in the seed satisfies the pattern', () => {
  // A seed row that violates a CHECK constraint aborts the whole transaction, so
  // a typo here would make `npm run db:seed` fail for everyone.
  const codes = [...SEED_SQL.matchAll(/'([A-Z0-9]{4,12})',\s*\n\s*v_interviewer/gi)].map((m) => m[1]);
  assert.ok(codes.length >= 2, `expected at least two seeded room codes, found ${codes.length}`);
  for (const code of codes) {
    assert.ok(ROOM_CODE_PATTERN.test(code), `seeded room code "${code}" violates ${ROOM_CODE_PATTERN}`);
  }
});

test('the seed does not create auth users directly', () => {
  assert.doesNotMatch(SEED_SQL, /insert into auth\.users/i, 'seed must not write to auth.users');
});

test('the seed stays inside one transaction', () => {
  assert.match(SEED_SQL, /\bbegin\b/i);
  assert.match(SEED_SQL, /\bcommit\b/i);
});
