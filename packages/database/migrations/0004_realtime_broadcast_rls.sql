-- ─────────────────────────────────────────────────────────────────────────────
-- SPARKFORGE CORE · 0004 — Realtime broadcast/presence authorization
--
-- Realtime routes every broadcast and every presence message through the table
-- `realtime.messages`. On this project that table has RLS ENABLED and no
-- policies, which does not fail loudly: the client's channel still reports
-- SUBSCRIBED, but the server drops every message it sends and forwards none
-- back. The visible symptom is a call where the two participants never see each
-- other — presence is empty, so no offer is ever exchanged — even though the
-- transport looks healthy.
--
-- These policies open the pipe for our own topic namespace only, so other
-- projects/topics sharing the database are unaffected.
--
-- Trust model: the topic is `sparkpad:room:<CODE>` and the code is the secret,
-- exactly like a meeting link. Nothing sensitive rides this channel — SDP, ICE
-- candidates and mic/camera flags. Interviews that must survive an untrusted
-- participant belong on the engine topology, which is the only one that stores
-- a document server-side.
-- ─────────────────────────────────────────────────────────────────────────────

-- Receive: a client may read messages published to a room topic.
drop policy if exists "sparkpad realtime read" on realtime.messages;
create policy "sparkpad realtime read"
  on realtime.messages
  for select
  to anon, authenticated
  using ( realtime.topic() like 'sparkpad:room:%' );

-- Send: a client may publish to a room topic.
drop policy if exists "sparkpad realtime write" on realtime.messages;
create policy "sparkpad realtime write"
  on realtime.messages
  for insert
  to anon, authenticated
  with check ( realtime.topic() like 'sparkpad:room:%' );

comment on policy "sparkpad realtime read" on realtime.messages is
  'SparkPad call/editor signalling: room topics only.';
