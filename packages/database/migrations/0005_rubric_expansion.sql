-- ─────────────────────────────────────────────────────────────────────────────
-- SPARKFORGE CORE · 0005 — five-dimension interviewer rubric
--
-- Keep the durable evaluation schema aligned with the shared rubric used by
-- the live room. Additive columns preserve existing rows; the new summary view
-- normalises weights over scored dimensions just like weightedScore() in
-- packages/shared-types/rubric.mjs.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.interview_evaluations
  add column if not exists code_quality_score int not null default 0,
  add column if not exists collaboration_score int not null default 0,
  add column if not exists signals jsonb not null default '[]'::jsonb,
  add column if not exists summary text not null default '';

alter table public.interview_evaluations
  drop constraint if exists evaluations_code_quality_range;
alter table public.interview_evaluations
  add constraint evaluations_code_quality_range
  check (code_quality_score between 0 and 10);

alter table public.interview_evaluations
  drop constraint if exists evaluations_collaboration_range;
alter table public.interview_evaluations
  add constraint evaluations_collaboration_range
  check (collaboration_score between 0 and 10);

alter table public.interview_evaluations
  drop constraint if exists evaluations_signals_array;
alter table public.interview_evaluations
  add constraint evaluations_signals_array
  check (jsonb_typeof(signals) = 'array');

-- Older database rows allowed only four settled verdicts. Keep all seven
-- recommendations accepted by the shared UI and API validator.
alter table public.interview_evaluations
  drop constraint if exists interview_evaluations_recommendation_check;
alter table public.interview_evaluations
  drop constraint if exists interview_evaluations_recommendation_values;
alter table public.interview_evaluations
  add constraint interview_evaluations_recommendation_values
  check (recommendation in (
    'pending',
    'strong_hire',
    'hire',
    'lean_hire',
    'lean_no_hire',
    'no_hire',
    'strong_no_hire'
  ));

create or replace view public.room_evaluation_summary
with (security_invoker = true) as
select
  e.room_id,
  e.interviewer_id,
  coalesce(
    round(
      (
        e.technical_score * 0.35
      + e.problem_solving_score * 0.25
      + e.communication_score * 0.20
      + e.code_quality_score * 0.10
        + e.collaboration_score * 0.10
      )::numeric
      / nullif(
        (case when e.technical_score > 0 then 0.35 else 0 end)
        + (case when e.problem_solving_score > 0 then 0.25 else 0 end)
        + (case when e.communication_score > 0 then 0.20 else 0 end)
        + (case when e.code_quality_score > 0 then 0.10 else 0 end)
        + (case when e.collaboration_score > 0 then 0.10 else 0 end),
        0
      ),
      2
    ),
    0
  ) as average_score,
  e.recommendation,
  e.updated_at
from public.interview_evaluations e;

comment on view public.room_evaluation_summary is
  'Normalised five-dimension weighted score per evaluation. Never exposes private notes or signals.';
