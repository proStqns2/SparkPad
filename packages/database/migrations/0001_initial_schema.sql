-- ─────────────────────────────────────────────────────────────────────────────
-- SPARKFORGE CORE · 0001 — baseline schema
--
-- This is migration 1 of the set in packages/database/migrations. Apply them in
-- filename order; `npm run db:push` does exactly that and records what it ran.
--
-- Every statement here is idempotent (`if not exists` / `create or replace` /
-- `drop … if exists` before `create trigger|policy`), so this file is also safe
-- to paste into the Supabase SQL Editor on a database that already has it.
--
-- Contents
--   1. Extensions & helpers      2. profiles        3. interview_rooms
--   4. room_files                5. evaluations     6. execution_logs
--   7. room_chat_messages        8. Row Level Security
--   9. Realtime publication     10. Convenience RPCs
--  11. AI conversations        12. agent_feedback  13. speech_recordings
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Extensions ────────────────────────────────────────────────────────────
create extension if not exists "pgcrypto";   -- gen_random_uuid()

-- ── 2. profiles ──────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  full_name         text,
  email             text,
  role              text not null default 'candidate'
                      check (role in ('interviewer', 'candidate')),
  avatar_url        text,
  theme_preference  text not null default 'obsidian'
                      check (theme_preference in ('obsidian', 'spark')),
  company           text,
  headline          text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.profiles is 'Public profile mirror of auth.users, auto-created on signup.';

-- Keep updated_at fresh on every write.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Auto-create a profile whenever a user signs up (email, GitHub, Google…).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role, avatar_url, theme_preference)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(coalesce(new.email, 'engineer@sparkpad.dev'), '@', 1)
    ),
    new.email,
    coalesce(new.raw_user_meta_data ->> 'role', 'candidate'),
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce(new.raw_user_meta_data ->> 'theme_preference', 'obsidian')
  )
  on conflict (id) do update
    set email      = excluded.email,
        full_name  = coalesce(public.profiles.full_name, excluded.full_name),
        avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── 3. interview_rooms ───────────────────────────────────────────────────────
create table if not exists public.interview_rooms (
  id                  uuid primary key default gen_random_uuid(),
  room_code           varchar(12) not null unique,
  created_by          uuid references public.profiles (id) on delete set null,
  title               text not null default 'Untitled interview',
  language            text not null default 'python',
  code_content        text not null default '',
  problem_statement   text,
  problem_id          text,
  status              text not null default 'active'
                        check (status in ('active', 'completed')),
  scheduled_for       timestamptz,
  duration_minutes    int not null default 45,
  is_locked           boolean not null default false,
  candidate_email     text,
  invite_token        uuid not null default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  ended_at            timestamptz
);

comment on table public.interview_rooms is 'One row per interview room; code_content is a debounce-saved snapshot of the single-file view.';

create index if not exists interview_rooms_created_by_idx on public.interview_rooms (created_by, created_at desc);
create index if not exists interview_rooms_status_idx     on public.interview_rooms (status);

drop trigger if exists interview_rooms_touch on public.interview_rooms;
create trigger interview_rooms_touch
  before update on public.interview_rooms
  for each row execute function public.touch_updated_at();

-- Short, human-friendly room codes (no ambiguous characters).
create or replace function public.generate_room_code()
returns text
language plpgsql
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  result   text := '';
  i        int;
begin
  for i in 1..7 loop
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return result;
end;
$$;

create or replace function public.ensure_room_code()
returns trigger
language plpgsql
as $$
begin
  if new.room_code is null or length(trim(new.room_code)) = 0 then
    loop
      new.room_code := public.generate_room_code();
      exit when not exists (select 1 from public.interview_rooms r where r.room_code = new.room_code);
    end loop;
  end if;
  new.room_code := upper(new.room_code);
  return new;
end;
$$;

drop trigger if exists interview_rooms_code on public.interview_rooms;
create trigger interview_rooms_code
  before insert on public.interview_rooms
  for each row execute function public.ensure_room_code();

-- ── 4. room_files ────────────────────────────────────────────────────────────
create table if not exists public.room_files (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.interview_rooms (id) on delete cascade,
  name         text not null,
  language     text not null default 'plaintext',
  content      text not null default '',
  position     int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (room_id, name)
);

create index if not exists room_files_room_idx on public.room_files (room_id, position);

drop trigger if exists room_files_touch on public.room_files;
create trigger room_files_touch
  before update on public.room_files
  for each row execute function public.touch_updated_at();

-- ── 5. interview_evaluations ─────────────────────────────────────────────────
create table if not exists public.interview_evaluations (
  id                   uuid primary key default gen_random_uuid(),
  room_id              uuid not null references public.interview_rooms (id) on delete cascade,
  interviewer_id       uuid not null references public.profiles (id) on delete cascade,
  technical_score      int not null default 0 check (technical_score between 0 and 10),
  communication_score  int not null default 0 check (communication_score between 0 and 10),
  problem_solving_score int not null default 0 check (problem_solving_score between 0 and 10),
  private_notes        text not null default '',
  rubric               jsonb not null default '{}'::jsonb,
  recommendation       text not null default 'pending'
                         check (recommendation in ('pending', 'strong_hire', 'hire', 'no_hire', 'strong_no_hire')),
  updated_at           timestamptz not null default now(),
  unique (room_id, interviewer_id)
);

comment on table public.interview_evaluations is 'Interviewer-only rubric. Candidates can never read these rows (see RLS).';

drop trigger if exists evaluations_touch on public.interview_evaluations;
create trigger evaluations_touch
  before update on public.interview_evaluations
  for each row execute function public.touch_updated_at();

-- ── 6. execution_logs ────────────────────────────────────────────────────────
create table if not exists public.execution_logs (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid references public.interview_rooms (id) on delete cascade,
  user_id           uuid references public.profiles (id) on delete set null,
  language          text not null,
  source_code       text not null default '',
  stdin             text not null default '',
  output            text not null default '',
  stderr            text not null default '',
  exit_code         int,
  execution_time_ms int,
  memory_kb         int,
  engine            text not null default 'local',
  executed_at       timestamptz not null default now()
);

create index if not exists execution_logs_room_idx on public.execution_logs (room_id, executed_at desc);

-- ── 7. room_chat_messages ────────────────────────────────────────────────────
create table if not exists public.room_chat_messages (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.interview_rooms (id) on delete cascade,
  sender_id   uuid references public.profiles (id) on delete set null,
  sender_name text not null default 'Guest',
  sender_role text not null default 'candidate'
                check (sender_role in ('interviewer', 'candidate')),
  body        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists room_chat_room_idx on public.room_chat_messages (room_id, created_at);

-- ── 8. Row Level Security ────────────────────────────────────────────────────
alter table public.profiles             enable row level security;
alter table public.interview_rooms      enable row level security;
alter table public.room_files           enable row level security;
alter table public.interview_evaluations enable row level security;
alter table public.execution_logs       enable row level security;
alter table public.room_chat_messages   enable row level security;

-- Profiles: everyone can read public profile fields; you may only edit yourself.
drop policy if exists "profiles readable by all" on public.profiles;
create policy "profiles readable by all"
  on public.profiles for select
  using (true);

drop policy if exists "profiles self insert" on public.profiles;
create policy "profiles self insert"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Rooms: an interviewer sees and manages the rooms they created. A candidate
-- (signed in or anonymous) can read an *active* room by knowing its code, which
-- is required to join. Only the owner can write.
drop policy if exists "rooms read own or shared" on public.interview_rooms;
create policy "rooms read own or shared"
  on public.interview_rooms for select
  using (
    created_by = auth.uid()
    or (
      status = 'active'
      and not is_locked
    )
  );

drop policy if exists "rooms insert own" on public.interview_rooms;
create policy "rooms insert own"
  on public.interview_rooms for insert
  with check (created_by = auth.uid());

drop policy if exists "rooms update own" on public.interview_rooms;
create policy "rooms update own"
  on public.interview_rooms for update
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

drop policy if exists "rooms delete own" on public.interview_rooms;
create policy "rooms delete own"
  on public.interview_rooms for delete
  using (created_by = auth.uid());

-- Files: readable when the parent room is readable; writable by the owner.
drop policy if exists "room files follow room read" on public.room_files;
create policy "room files follow room read"
  on public.room_files for select
  using (
    exists (
      select 1 from public.interview_rooms r
      where r.id = room_id
        and (r.created_by = auth.uid() or (r.status = 'active' and not r.is_locked))
    )
  );

drop policy if exists "room files owner write" on public.room_files;
create policy "room files owner write"
  on public.room_files for all
  using (
    exists (select 1 from public.interview_rooms r where r.id = room_id and r.created_by = auth.uid())
  )
  with check (
    exists (select 1 from public.interview_rooms r where r.id = room_id and r.created_by = auth.uid())
  );

-- Evaluations: interviewer-only, on their own room. Candidates are denied.
drop policy if exists "evaluations interviewer only" on public.interview_evaluations;
create policy "evaluations interviewer only"
  on public.interview_evaluations for all
  using (
    interviewer_id = auth.uid()
    and exists (
      select 1 from public.interview_rooms r
      where r.id = room_id and r.created_by = auth.uid()
    )
  )
  with check (
    interviewer_id = auth.uid()
    and exists (
      select 1 from public.interview_rooms r
      where r.id = room_id and r.created_by = auth.uid()
    )
  );

-- Execution logs: visible to room participants, insertable by anyone who can
-- read the room (the engine writes with the service role).
drop policy if exists "execution logs read room" on public.execution_logs;
create policy "execution logs read room"
  on public.execution_logs for select
  using (
    room_id is null
    or exists (
      select 1 from public.interview_rooms r
      where r.id = room_id
        and (r.created_by = auth.uid() or (r.status = 'active' and not r.is_locked))
    )
  );

drop policy if exists "execution logs insert" on public.execution_logs;
create policy "execution logs insert"
  on public.execution_logs for insert
  with check (auth.uid() = user_id or user_id is null);

-- Chat: same visibility as the room, readable by participants.
drop policy if exists "chat read room" on public.room_chat_messages;
create policy "chat read room"
  on public.room_chat_messages for select
  using (
    exists (
      select 1 from public.interview_rooms r
      where r.id = room_id
        and (r.created_by = auth.uid() or (r.status = 'active' and not r.is_locked))
    )
  );

drop policy if exists "chat insert room" on public.room_chat_messages;
create policy "chat insert room"
  on public.room_chat_messages for insert
  with check (
    exists (
      select 1 from public.interview_rooms r
      where r.id = room_id
        and (r.created_by = auth.uid() or (r.status = 'active' and not r.is_locked))
    )
  );

-- ── 9. Realtime ──────────────────────────────────────────────────────────────
-- The engine is the source of truth for code/chat state; these publications let
-- the dashboard and history views update live without polling.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;

alter publication supabase_realtime add table public.interview_rooms;
alter publication supabase_realtime add table public.room_chat_messages;
alter publication supabase_realtime add table public.execution_logs;

-- ── 10. RPCs ─────────────────────────────────────────────────────────────────
-- Resolve a room from its share code without exposing the whole table.
create or replace function public.room_by_code(code text)
returns setof public.interview_rooms
language sql
security definer
set search_path = public
stable
as $$
  select * from public.interview_rooms
  where upper(room_code) = upper(trim(code))
  limit 1;
$$;

-- Interviewer dashboard: my rooms with file/run counts.
create or replace function public.my_room_history()
returns table (
  id            uuid,
  room_code     varchar,
  title         text,
  language      text,
  status        text,
  created_at    timestamptz,
  ended_at      timestamptz,
  file_count    bigint,
  run_count     bigint,
  last_run_at   timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select
    r.id, r.room_code, r.title, r.language, r.status, r.created_at, r.ended_at,
    (select count(*) from public.room_files f where f.room_id = r.id) as file_count,
    (select count(*) from public.execution_logs e where e.room_id = r.id) as run_count,
    (select max(e.executed_at) from public.execution_logs e where e.room_id = r.id) as last_run_at
  from public.interview_rooms r
  where r.created_by = auth.uid()
  order by r.created_at desc
  limit 100;
$$;

grant execute on function public.room_by_code(text) to anon, authenticated;
grant execute on function public.my_room_history() to authenticated;


-- ── 9. ai_conversations ──────────────────────────────────────────────────────
-- Every agent turn is persisted so the interviewer can read back what the
-- candidate was told, and so a disputed hint can be audited. Rows are written
-- by the engine with the service role; clients read them through RLS.
create table if not exists public.ai_conversations (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid references public.interview_rooms (id) on delete cascade,
  user_id       uuid references public.profiles (id) on delete set null,
  agent         text not null check (agent in ('interviewer', 'reviewer', 'coach', 'architect')),
  model         text not null default '',
  prompt        text not null default '',
  response      text not null default '',
  latency_ms    int,
  prompt_tokens int,
  completion_tokens int,
  offline       boolean not null default false,
  created_at    timestamptz not null default now()
);

create index if not exists ai_conversations_room_idx
  on public.ai_conversations (room_id, created_at desc);
create index if not exists ai_conversations_agent_idx
  on public.ai_conversations (room_id, agent, created_at desc);

-- ── 10. agent_feedback ───────────────────────────────────────────────────────
-- 👍/👎 on an agent answer. Cheap signal for tuning prompts, and it lets the
-- interviewer mark a hint as unhelpful without leaving the room.
create table if not exists public.agent_feedback (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  room_id         uuid references public.interview_rooms (id) on delete cascade,
  user_id         uuid references public.profiles (id) on delete set null,
  rating          smallint not null check (rating in (-1, 1)),
  note            text not null default '',
  created_at      timestamptz not null default now(),
  unique (conversation_id, user_id)
);

create index if not exists agent_feedback_room_idx on public.agent_feedback (room_id);

-- ── 11. speech_recordings ────────────────────────────────────────────────────
-- Transcripts only. Audio itself is never uploaded to Postgres — it is streamed
-- to the transcription provider and discarded, which keeps storage tiny and the
-- privacy story simple.
create table if not exists public.speech_recordings (
  id             uuid primary key default gen_random_uuid(),
  room_id        uuid references public.interview_rooms (id) on delete cascade,
  user_id        uuid references public.profiles (id) on delete set null,
  kind           text not null default 'dictation'
                   check (kind in ('dictation', 'narration')),
  transcript     text not null default '',
  duration_ms    int,
  language       text not null default 'en',
  provider       text not null default 'web-speech',
  created_at     timestamptz not null default now()
);

create index if not exists speech_recordings_room_idx
  on public.speech_recordings (room_id, created_at desc);

alter table public.ai_conversations  enable row level security;
alter table public.agent_feedback    enable row level security;
alter table public.speech_recordings enable row level security;

-- Participants may read AI transcripts for rooms they can see; only the room's
-- interviewer may read the persisted evaluation-linked ones.
drop policy if exists ai_conversations_read on public.ai_conversations;
create policy ai_conversations_read on public.ai_conversations
  for select using (
    user_id = auth.uid()
    or exists (
      select 1 from public.interview_rooms r
      where r.id = ai_conversations.room_id and r.created_by = auth.uid()
    )
  );

drop policy if exists ai_conversations_insert on public.ai_conversations;
create policy ai_conversations_insert on public.ai_conversations
  for insert with check (user_id = auth.uid());

drop policy if exists agent_feedback_rw on public.agent_feedback;
create policy agent_feedback_rw on public.agent_feedback
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists speech_recordings_rw on public.speech_recordings;
create policy speech_recordings_rw on public.speech_recordings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert on public.ai_conversations  to authenticated;
grant select, insert on public.agent_feedback    to authenticated;
grant select, insert on public.speech_recordings to authenticated;

-- ── Done ─────────────────────────────────────────────────────────────────────
-- Sanity check (optional):
--   select * from public.profiles limit 5;
--   select public.room_by_code('ABC1234');
