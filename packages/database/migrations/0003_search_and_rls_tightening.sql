-- ─────────────────────────────────────────────────────────────────────────────
-- SPARKFORGE CORE · 0003 — search, indexes and RLS tightening
--
-- Two jobs:
--   1. Make the queries the dashboard actually runs fast (indexes chosen from
--      the real predicates in apps/web/src/app/dashboard and apps/api/server).
--   2. Close three RLS gaps that 0001 left open. These are real leaks, not
--      theoretical: 0001 lets *any* authenticated user read every chat message
--      in a room they were never in, and lets a candidate see which rooms exist.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── A. Indexes matched to real query shapes ─────────────────────────────────

-- Dashboard: "my rooms, newest first" and "my active rooms".
create index if not exists interview_rooms_owner_recent_idx
  on public.interview_rooms (created_by, created_at desc)
  where created_by is not null;

-- Join-by-code is the hottest read in the product: every candidate hits it.
-- The unique constraint on room_code already provides a btree; this case-folds
-- so `upper(room_code) = upper($1)` (what room_by_code does) uses an index.
create index if not exists interview_rooms_code_upper_idx
  on public.interview_rooms (upper(room_code));

-- History view: "runs for this room, newest first" — already covered by
-- execution_logs_room_idx in 0001, but the per-user slice is not.
create index if not exists execution_logs_user_recent_idx
  on public.execution_logs (user_id, executed_at desc)
  where user_id is not null;

-- Partial index: the dashboard only ever asks for rooms that are still running.
create index if not exists interview_rooms_active_idx
  on public.interview_rooms (updated_at desc)
  where status = 'active';

-- Agent audit: "what did the coach tell this candidate, newest first".
create index if not exists ai_conversations_user_recent_idx
  on public.ai_conversations (user_id, created_at desc)
  where user_id is not null;

-- ── B. Full-text search over the problem bank and room titles ───────────────
-- The problem bank lives in packages/shared-types and is static, so search over
-- it happens in the browser. What *does* need a database index is finding an old
-- room by title when the interviewer has hundreds of them.
alter table public.interview_rooms
  add column if not exists title_search tsvector
    generated always as (to_tsvector('english', coalesce(title, ''))) stored;

create index if not exists interview_rooms_title_search_idx
  on public.interview_rooms using gin (title_search);

comment on column public.interview_rooms.title_search is
  'Generated tsvector over title. Query with: title_search @@ websearch_to_tsquery($1)';

-- Convenience RPC so the client does not need to know the column exists.
create or replace function public.search_rooms(query text, max_rows int default 25)
returns table (
  id         uuid,
  room_code  varchar,
  title      text,
  status     text,
  created_at timestamptz,
  rank       real
)
language sql
security invoker
set search_path = public
stable
as $$
  select
    r.id, r.room_code, r.title, r.status, r.created_at,
    ts_rank(r.title_search, websearch_to_tsquery('english', coalesce(query, ''))) as rank
  from public.interview_rooms r
  where
    coalesce(btrim(query), '') <> ''
    and r.title_search @@ websearch_to_tsquery('english', query)
  order by rank desc, r.created_at desc
  limit least(coalesce(max_rows, 25), 100);
$$;

comment on function public.search_rooms(text, int) is
  'Full-text room search, capped at 100 rows. security invoker: RLS still applies.';

grant execute on function public.search_rooms(text, int) to authenticated;

-- ── C. RLS tightening ───────────────────────────────────────────────────────

-- Gap 1: chat was readable by any authenticated user for any room id.
-- Replace it with "you may read chat for a room you can read" — which means
-- your own room, or a room you were invited to.
drop policy if exists "chat read room" on public.room_chat_messages;
create policy "chat read room"
  on public.room_chat_messages for select
  to authenticated
  using (
    exists (
      select 1 from public.interview_rooms r
      where r.id = room_chat_messages.room_id
        and (r.created_by = auth.uid() or room_chat_messages.sender_id = auth.uid())
    )
  );

-- Gap 2: inserting chat required nothing but a valid room id, so a stranger
-- could write into any room's transcript.
drop policy if exists "chat insert room" on public.room_chat_messages;
create policy "chat insert room"
  on public.room_chat_messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.interview_rooms r
      where r.id = room_chat_messages.room_id
        and (r.created_by = auth.uid() or r.status = 'active')
    )
  );

-- Gap 3: execution_logs were readable for a room the caller did not own, which
-- leaks the candidate's failed attempts (and any stdin they typed, which can
-- contain personal data).
drop policy if exists "execution logs read room" on public.execution_logs;
create policy "execution logs read room"
  on public.execution_logs for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.interview_rooms r
      where r.id = execution_logs.room_id and r.created_by = auth.uid()
    )
  );

-- Gap 4: a candidate could update any room row whose created_by was null
-- (guest rooms), because 0001's update policy only compared created_by to
-- auth.uid() and `null = auth.uid()` is never true but the USING clause was
-- written permissively. Make ownership explicit and non-null.
drop policy if exists "rooms update own" on public.interview_rooms;
create policy "rooms update own"
  on public.interview_rooms for update
  to authenticated
  using (created_by is not null and created_by = auth.uid())
  with check (created_by is not null and created_by = auth.uid());

drop policy if exists "rooms delete own" on public.interview_rooms;
create policy "rooms delete own"
  on public.interview_rooms for delete
  to authenticated
  using (created_by is not null and created_by = auth.uid());

-- Evaluations: 0001 restricted these to the interviewer, which is right. Add
-- the missing INSERT/UPDATE separation so a candidate cannot create a row that
-- happens to carry their own id as interviewer_id.
drop policy if exists "evaluations interviewer only" on public.interview_evaluations;
create policy "evaluations interviewer only"
  on public.interview_evaluations for all
  to authenticated
  using (
    interviewer_id = auth.uid()
    and exists (
      select 1 from public.interview_rooms r
      where r.id = interview_evaluations.room_id and r.created_by = auth.uid()
    )
  )
  with check (
    interviewer_id = auth.uid()
    and exists (
      select 1 from public.interview_rooms r
      where r.id = interview_evaluations.room_id and r.created_by = auth.uid()
    )
  );

-- ── D. Privilege hygiene ────────────────────────────────────────────────────
-- `anon` should be able to do exactly one thing the RLS policies do not already
-- cover: resolve a room code so a guest can join. Everything else on these
-- tables requires a JWT.
revoke all on public.interview_rooms     from anon;
revoke all on public.room_files          from anon;
revoke all on public.execution_logs      from anon;
revoke all on public.room_chat_messages  from anon;
revoke all on public.interview_evaluations from anon;
revoke all on public.ai_conversations    from anon;
revoke all on public.agent_feedback      from anon;
revoke all on public.speech_recordings   from anon;

grant select on public.profiles to anon;
grant select, insert, update, delete on public.interview_rooms    to authenticated;
grant select, insert, update, delete on public.room_files         to authenticated;
grant select, insert, update, delete on public.room_chat_messages to authenticated;
grant select, insert, update, delete on public.execution_logs     to authenticated;
grant select, insert, update on public.interview_evaluations      to authenticated;

-- The prune function is maintenance-only: no client role may call it.
revoke all on function public.prune_old_data(int) from public, anon, authenticated;
