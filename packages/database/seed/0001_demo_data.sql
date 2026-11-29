-- ─────────────────────────────────────────────────────────────────────────────
-- SPARKFORGE CORE · seed/0001_demo_data.sql
--
-- Deterministic demo data so the dashboard, history view and evaluation summary
-- all have something to render on a fresh database. It is written to be re-run:
-- every insert carries an explicit UUID and ends with `on conflict do nothing`,
-- so `npm run db:seed` twice leaves exactly one copy of everything.
--
-- This file is for LOCAL / STAGING only. It creates a room whose evaluation says
-- "strong hire" — do not run it against production.
--
-- Auth users cannot be created from SQL in a supported way (Supabase manages
-- auth.users). Instead this seed inserts profiles *only when the matching auth
-- user already exists*, and skips the room entirely if it does not. That keeps
-- the seed honest: no orphaned foreign keys, no fake logins.
-- ─────────────────────────────────────────────────────────────────────────────

-- A single transaction so a failure half-way through leaves no partial demo.
begin;

do $$
declare
  v_interviewer  uuid;
  v_candidate    uuid;
  v_room         uuid := '11111111-1111-4111-8111-111111111111';
  v_room_old     uuid := '22222222-2222-4222-8222-222222222222';
  v_eval         uuid := '33333333-3333-4333-8333-333333333333';
begin
  -- ── Pick up the demo accounts if the operator created them in Supabase ─────
  select id into v_interviewer from public.profiles
   where email = 'interviewer@sparkforge.dev' limit 1;
  select id into v_candidate from public.profiles
   where email = 'candidate@sparkforge.dev' limit 1;

  if v_interviewer is null or v_candidate is null then
    raise notice
      'Skipping demo seed: create auth users interviewer@sparkforge.dev and candidate@sparkforge.dev first (Supabase → Authentication → Add user), then re-run.';
    return;
  end if;

  -- ── Live room ─────────────────────────────────────────────────────────────
  insert into public.interview_rooms (
    id, room_code, created_by, title, language, code_content,
    problem_statement, problem_id, status, duration_minutes, candidate_email
  ) values (
    v_room,
    'SPARK7Q',
    v_interviewer,
    'Senior backend — two-sum variant',
    'python',
    E'def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        need = target - n\n        if need in seen:\n            return [seen[need], i]\n        seen[n] = i\n    return []\n',
    'Given an array of integers and a target, return the indices of the two numbers that add up to the target. Exactly one solution exists; you may not use the same element twice.',
    'two-sum',
    'active',
    45,
    'candidate@sparkforge.dev'
  )
  on conflict (id) do nothing;

  -- ── Files: the same three-file workspace the engine seeds ─────────────────
  insert into public.room_files (id, room_id, name, language, content, position) values
    ('44444444-4444-4444-8444-444444444401', v_room, 'solution.py', 'python',
     E'def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        need = target - n\n        if need in seen:\n            return [seen[need], i]\n        seen[n] = i\n    return []\n', 0),
    ('44444444-4444-4444-8444-444444444402', v_room, 'test_cases.py', 'python',
     E'from solution import two_sum\n\nassert two_sum([2, 7, 11, 15], 9) == [0, 1]\nassert two_sum([3, 2, 4], 6) == [1, 2]\nassert two_sum([3, 3], 6) == [0, 1]\nprint("all cases pass")\n', 1),
    ('44444444-4444-4444-8444-444444444403', v_room, 'notes.md', 'markdown',
     E'# Interview notes\n\n- Started with the brute-force O(n^2) pass, then found the hash map.\n- Correctly handled the duplicate case ([3, 3]).\n', 2)
  on conflict (id) do nothing;

  -- ── Chat transcript ──────────────────────────────────────────────────────
  insert into public.room_chat_messages (id, room_id, sender_id, sender_name, sender_role, body, created_at) values
    ('55555555-5555-4555-8555-555555555501', v_room, v_interviewer, 'Ada L.', 'interviewer',
     'Have you thought about what happens with duplicate values?', now() - interval '9 minutes'),
    ('55555555-5555-4555-8555-555555555502', v_room, v_candidate, 'Grace H.', 'candidate',
     'Yes — the map stores the first index, so [3,3] returns [0,1].', now() - interval '8 minutes'),
    ('55555555-5555-4555-8555-555555555503', v_room, v_interviewer, 'Ada L.', 'interviewer',
     'Good. What is the space cost of that choice?', now() - interval '7 minutes')
  on conflict (id) do nothing;

  -- ── Runs ─────────────────────────────────────────────────────────────────
  insert into public.execution_logs (
    id, room_id, user_id, language, source_code, stdin, output, stderr,
    exit_code, execution_time_ms, memory_kb, engine, executed_at
  ) values
    ('66666666-6666-4666-8666-666666666601', v_room, v_candidate, 'python',
     E'print(two_sum([2, 7, 11, 15], 9))\n', '', '[0, 1]\n', '', 0, 24, 9216, 'local',
     now() - interval '6 minutes'),
    ('66666666-6666-4666-8666-666666666602', v_room, v_candidate, 'python',
     E'print(two_sum([3, 3], 6))\n', '', '[0, 1]\n', '', 0, 19, 9216, 'local',
     now() - interval '5 minutes'),
    ('66666666-6666-4666-8666-666666666603', v_room, v_candidate, 'python',
     E'import test_cases\n', '', 'all cases pass\n', '', 0, 41, 10240, 'local',
     now() - interval '4 minutes')
  on conflict (id) do nothing;

  -- ── The interviewer's private rubric ─────────────────────────────────────
  insert into public.interview_evaluations (
    id, room_id, interviewer_id, technical_score, communication_score,
    problem_solving_score, private_notes, rubric, recommendation
  ) values (
    v_eval, v_room, v_interviewer, 8, 9, 8,
    'Strong hash-map reasoning. Needed a nudge on the tie-breaking case but recovered immediately. Recommend hire.',
    '{"depth": 8, "clarity": 9, "collaboration": 8, "codeQuality": 9}'::jsonb,
    'hire'
  )
  on conflict (id) do nothing;

  -- ── AI audit trail, including one offline answer ─────────────────────────
  insert into public.ai_conversations (
    id, room_id, user_id, agent, model, prompt, response, latency_ms,
    prompt_tokens, completion_tokens, offline, created_at
  ) values
    ('77777777-7777-4777-8777-777777777701', v_room, v_interviewer, 'reviewer',
     'anthropic/claude-3.5-sonnet', 'Review the current file', 'Line 6 — Nested loop...', 1840, 412, 208, false,
     now() - interval '5 minutes'),
    ('77777777-7777-4777-8777-777777777702', v_room, v_candidate, 'architect',
     'offline:static-analysis', 'Ask about time/space complexity', 'Time O(n), space O(n)...', 3, 0, 0, true,
     now() - interval '3 minutes')
  on conflict (id) do nothing;

  -- ── A finished room, so the history view has two states to render ─────────
  insert into public.interview_rooms (
    id, room_code, created_by, title, language, status, duration_minutes,
    created_at, ended_at
  ) values (
    v_room_old,
    'HSTR42B',
    v_interviewer,
    'Frontend — autocomplete widget',
    'typescript',
    'completed',
    30,
    now() - interval '21 days',
    now() - interval '21 days' + interval '28 minutes'
  )
  on conflict (id) do nothing;

  raise notice 'Demo seed applied: 2 rooms, 3 files, 3 messages, 3 runs, 1 evaluation, 2 AI turns.';
end;
$$;

commit;
