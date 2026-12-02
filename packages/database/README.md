# @sparkpad/database

Schema, row-level security, triggers, retention and the typed Supabase client
for SPARKFORGE CORE. Everything here targets Postgres 15+ as exposed by
Supabase.

```
migrations/
  0001_initial_schema.sql            tables, base RLS, realtime publication, RPCs
  0002_integrity_and_lifecycle.sql   CHECK constraints, lifecycle triggers, views, retention
  0003_search_and_rls_tightening.sql indexes, full-text search, four RLS fixes
seed/
  0001_demo_data.sql                 deterministic demo rows (local/staging only)
src/
  sql.js       table/view/function names, enums, query builders  (no driver)
  client.mjs   the only place a Supabase client is constructed
  migrate.mjs  the migration runner + ledger
tests/
  sql.test.mjs 33 assertions that the SQL and the constants cannot drift
```

## Applying it

```bash
npm run db:push            # applies pending migrations in order
npm run db:push -- --status   # what is applied, what is pending
npm run db:push -- --seed     # also load the demo data
```

`db:push` needs `DATABASE_URL` (Supabase → Project Settings → Database →
Connection string → URI). Without it the runner prints the ordered file list and
exits zero, so it is safe in a container without secrets. You can always paste
the files into the Supabase SQL editor by hand — they are idempotent.

The runner records every applied file in `public.schema_migrations` with a
SHA-256 of its contents. **Editing an already-applied migration is refused**
rather than silently re-run: a changed file is reported as drift and the run
stops. Add a new numbered file instead.

## What is where

| table | purpose | who can read it |
|---|---|---|
| `profiles` | public mirror of `auth.users`, auto-created by trigger | everyone |
| `interview_rooms` | the room + latest snapshot metadata | owner; participants via `room_by_code` |
| `room_files` | authoritative multi-file workspace | inherits room access |
| `interview_evaluations` | interviewer's rubric and private notes | **interviewer only** |
| `execution_logs` | one row per Run | the runner, and the room's owner |
| `room_chat_messages` | persisted chat | participants of that room |
| `ai_conversations` | every agent turn, for audit | the author, and the room's owner |
| `agent_feedback` | 👍/👎 on an agent answer | the author |
| `speech_recordings` | transcripts only — audio is never stored | the author |

Views: `room_overview` (per-room counts for the dashboard) and
`room_evaluation_summary` (normalised five-dimension weighted scores only,
never notes or behavioural signals). Both use `security_invoker = true`, so the
*caller's* policies apply — a view is not a privilege-escalation hole.

RPCs: `room_by_code(text)`, `my_room_history()`, `search_rooms(text, int)`,
`prune_old_data(int)` (maintenance only, no client role may execute it).

## The security model in one paragraph

Every table that holds user data has RLS enabled. A candidate can read a room
they were invited to, never the evaluation, never another room's chat. The
service-role key is server-only: `createAdminClient()` throws if it is ever
constructed with a `window` in scope, which turns a bundler mistake into a crash
on the server instead of a credential leak to every visitor. Execution logs and
chat are pruned after 90 days, and only for rooms that have finished.

## Testing

`node --test tests/*.test.mjs` — 33 assertions, no database required. They check
that every table/view/function constant exists in the SQL, that the enums match
the CHECK constraints, that the room-code alphabet, the regex and the seed all
agree, that every view is `security_invoker`, that the path-traversal guard
survives, and that the seed is idempotent by construction.
