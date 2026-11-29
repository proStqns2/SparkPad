-- ─────────────────────────────────────────────────────────────────────────────
-- SPARKFORGE CORE · 0002 — integrity, lifecycle and concurrency
--
-- Migration 0001 defines the shape of the data. This one makes the shape
-- *safe*: invariants the application can no longer violate, retention rules so
-- the database does not grow forever, and the two views the dashboard needs so
-- it stops doing N+1 queries from the browser.
--
-- Everything here is additive and idempotent. Nothing alters or drops a column
-- that 0001 created, so the running application keeps working mid-migration.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── A. Structural invariants ────────────────────────────────────────────────
-- A room snapshot and its files must never disagree about content length in a
-- way the UI cannot recover from: an empty file name, a file that belongs to a
-- different room's directory, or a negative position all produce a confusing
-- client state. Enforce the cheap ones in the database.

alter table public.room_files
  drop constraint if exists room_files_name_not_blank;
alter table public.room_files
  add constraint room_files_name_not_blank
  check (length(btrim(name)) between 1 and 255);

alter table public.room_files
  drop constraint if exists room_files_position_non_negative;
alter table public.room_files
  add constraint room_files_position_non_negative
  check (position >= 0);

-- Path traversal and absolute paths have no meaning in a flat workspace and are
-- the first thing to try when a "download as zip" feature writes to disk.
alter table public.room_files
  drop constraint if exists room_files_name_is_basename;
alter table public.room_files
  add constraint room_files_name_is_basename
  check (name not like '%/%' and name not like '%\%' and name <> '.' and name <> '..');

-- A room code is read aloud in an interview, so it must exclude every character
-- that can be misheard or misread: I, L, O (confused with 1 and 0) and 0/1
-- themselves. This mirrors generate_room_code() in 0001 and ROOM_CODE_PATTERN
-- in packages/database/src/sql.js — the test suite compares all three.
alter table public.interview_rooms
  drop constraint if exists interview_rooms_code_shape;
alter table public.interview_rooms
  add constraint interview_rooms_code_shape
  check (room_code ~ '^[A-HJ-KM-NP-Z2-9]{4,12}$');

-- `ended_at` and `status` are two representations of the same fact. Keeping them
-- consistent in the database means the history view cannot show a completed
-- interview that never ended, nor an active one that has an end timestamp.
alter table public.interview_rooms
  drop constraint if exists interview_rooms_ended_matches_status;
alter table public.interview_rooms
  add constraint interview_rooms_ended_matches_status
  check ((status = 'completed') = (ended_at is not null));

-- Scores are rubric dimensions out of 10; a stray 42 makes every average wrong.
alter table public.interview_evaluations
  drop constraint if exists evaluations_problem_solving_range;
alter table public.interview_evaluations
  add constraint evaluations_problem_solving_range
  check (problem_solving_score between 0 and 10);

-- An execution log with a negative duration or memory reading corrupts the
-- per-room "fastest run" comparison and any chart built on it.
alter table public.execution_logs
  drop constraint if exists execution_logs_measurements_non_negative;
alter table public.execution_logs
  add constraint execution_logs_measurements_non_negative
  check (
    (execution_time_ms is null or execution_time_ms >= 0)
    and (memory_kb is null or memory_kb >= 0)
  );

-- Chat and speech bodies are rendered into the DOM. 0001 has no upper bound, so
-- a single client could store a megabyte per message. Cap what a participant
-- can send; the engine already rejects anything larger.
alter table public.room_chat_messages
  drop constraint if exists chat_body_length;
alter table public.room_chat_messages
  add constraint chat_body_length
  check (length(body) between 1 and 4000);

alter table public.speech_recordings
  drop constraint if exists speech_transcript_length;
alter table public.speech_recordings
  add constraint speech_transcript_length
  check (length(transcript) <= 200000);

alter table public.speech_recordings
  drop constraint if exists speech_duration_non_negative;
alter table public.speech_recordings
  add constraint speech_duration_non_negative
  check (duration_ms is null or duration_ms >= 0);

-- ── B. Room lifecycle triggers ──────────────────────────────────────────────
-- Calling a room "completed" is a state transition, not an update: whatever
-- client does it, `ended_at` and `is_locked` must end up in a coherent state.
create or replace function public.sync_room_lifecycle()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    -- First transition to completed: stamp the end time and lock the room.
    new.ended_at := coalesce(new.ended_at, now());
    new.is_locked := true;
  elsif new.status = 'active' and old.status = 'completed' then
    -- Re-opening an interview clears the end stamp, otherwise the CHECK
    -- constraint above would reject the row.
    new.ended_at := null;
    new.is_locked := false;
  elsif new.status = 'completed' and new.ended_at is null then
    -- A later write that forgets the timestamp still gets a valid row.
    new.ended_at := coalesce(old.ended_at, now());
  end if;

  if new.is_locked and new.status = 'active' then
    -- A locked room is a finished room. Do not let the two disagree.
    new.status := 'completed';
    new.ended_at := coalesce(new.ended_at, now());
  end if;

  return new;
end;
$$;

drop trigger if exists interview_rooms_lifecycle on public.interview_rooms;
create trigger interview_rooms_lifecycle
  before update on public.interview_rooms
  for each row execute function public.sync_room_lifecycle();

-- ── C. Snapshot bookkeeping ─────────────────────────────────────────────────
-- The rooms row carries a coarse snapshot for the dashboard; room_files carries
-- the authoritative content. Keep the snapshot honest without a round trip:
-- whenever files change, bump the room's updated_at so "last edited" is real.
create or replace function public.touch_parent_room()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid := coalesce(new.room_id, old.room_id);
begin
  if target is not null then
    update public.interview_rooms
       set updated_at = now()
     where id = target
       -- Guard against re-entering this trigger through the touch_updated_at
       -- trigger on interview_rooms; the WHERE clause makes it a no-op.
       and updated_at < now();
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists room_files_touch_parent on public.room_files;
create trigger room_files_touch_parent
  after insert or update or delete on public.room_files
  for each row execute function public.touch_parent_room();

-- ── D. Aggregate views ──────────────────────────────────────────────────────
-- `security_invoker = true` makes the view honour the *caller's* RLS policies
-- instead of the view owner's. Without it, a view is a privilege-escalation
-- hole: a candidate could read evaluation aggregates through it.
create or replace view public.room_overview
with (security_invoker = true) as
select
  r.id,
  r.room_code,
  r.title,
  r.language,
  r.status,
  r.created_by,
  r.created_at,
  r.updated_at,
  r.ended_at,
  count(distinct f.id)              as file_count,
  coalesce(sum(length(f.content)), 0) as total_chars,
  (select count(*) from public.execution_logs e where e.room_id = r.id) as run_count,
  (select count(*) from public.room_chat_messages m where m.room_id = r.id) as message_count,
  (select max(e.executed_at) from public.execution_logs e where e.room_id = r.id) as last_run_at
from public.interview_rooms r
left join public.room_files f on f.room_id = r.id
group by r.id;

comment on view public.room_overview is
  'Per-room counts for the dashboard. security_invoker keeps the caller''s RLS in force.';

-- Interviewer-facing evaluation summary. It reads interview_evaluations, which
-- candidates cannot select, so the view inherits that protection.
create or replace view public.room_evaluation_summary
with (security_invoker = true) as
select
  e.room_id,
  e.interviewer_id,
  round(
    (e.technical_score + e.communication_score + e.problem_solving_score)::numeric / 3,
    2
  ) as average_score,
  e.recommendation,
  e.updated_at
from public.interview_evaluations e;

comment on view public.room_evaluation_summary is
  'Three-dimension average per evaluation. Averages only — never the private notes.';

-- ── E. Retention ────────────────────────────────────────────────────────────
-- Execution logs are the fastest-growing table (one row per Run) and the least
-- valuable once an interview is a month old. Chat and speech follow the same
-- rule. This function is safe to call from a cron job and does nothing if the
-- caller passes a silly interval.
create or replace function public.prune_old_data(retain_days int default 90)
returns table (execution_logs_removed bigint, chat_removed bigint, speech_removed bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff timestamptz;
  n_logs bigint := 0;
  n_chat bigint := 0;
  n_speech bigint := 0;
begin
  if retain_days is null or retain_days < 1 then
    raise exception 'retain_days must be a positive integer, got %', retain_days
      using errcode = 'invalid_parameter_value';
  end if;

  cutoff := now() - make_interval(days => retain_days);

  -- Only prune data whose room has ended; an active interview keeps its history
  -- no matter how old the individual rows are.
  delete from public.execution_logs e
   using public.interview_rooms r
   where e.room_id = r.id
     and r.status = 'completed'
     and e.executed_at < cutoff;
  get diagnostics n_logs = row_count;

  delete from public.room_chat_messages m
   using public.interview_rooms r
   where m.room_id = r.id
     and r.status = 'completed'
     and m.created_at < cutoff;
  get diagnostics n_chat = row_count;

  delete from public.speech_recordings s
   using public.interview_rooms r
   where s.room_id = r.id
     and r.status = 'completed'
     and s.created_at < cutoff;
  get diagnostics n_speech = row_count;

  return query select n_logs, n_chat, n_speech;
end;
$$;

comment on function public.prune_old_data(int) is
  'Deletes logs/chat/transcripts older than retain_days for completed rooms only. Returns row counts.';
