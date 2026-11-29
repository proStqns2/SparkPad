// ─────────────────────────────────────────────────────────────────────────────
// server/ai/persistence.js — durable record of every agent turn.
//
// The engine already holds a service-role Supabase client for room snapshots;
// this reuses it. Writes are fire-and-forget: an AI answer must never fail (or
// slow down) because the audit log is unavailable.
// ─────────────────────────────────────────────────────────────────────────────
import { createClient } from '@supabase/supabase-js';
import config from '../config.js';

const admin =
  config.supabase.url && config.supabase.serviceKey
    ? createClient(config.supabase.url, config.supabase.serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

export const aiPersistenceEnabled = Boolean(admin);

/**
 * Resolve the Supabase room row id from the engine's room code.
 * Returns null when persistence is off or the room has never been saved.
 */
async function roomRowId(code) {
  if (!admin || !code) return null;
  const { data, error } = await admin
    .from('interview_rooms')
    .select('id')
    .eq('room_code', String(code).toUpperCase())
    .maybeSingle();
  if (error) return null;
  return data?.id || null;
}

/**
 * @param {object} args
 * @param {string} args.roomCode
 * @param {string|null} args.userId
 * @param {string} args.agent
 * @param {string} args.model
 * @param {string} args.prompt
 * @param {string} args.response
 * @param {number} args.latencyMs
 * @param {object|null} args.usage
 * @param {boolean} args.offline
 */
export async function recordConversation({ roomCode, userId, agent, model, prompt, response, latencyMs, usage, offline }) {
  if (!admin) return null;
  try {
    const roomId = await roomRowId(roomCode);
    if (!roomId) return null;
    const { data, error } = await admin
      .from('ai_conversations')
      .insert({
        room_id: roomId,
        // Anonymous guests have no profile row; the FK is `on delete set null`,
        // so a null user_id is valid and still records the turn.
        user_id: userId || null,
        agent,
        model: model || '',
        prompt: String(prompt || '').slice(0, 24_000),
        response: String(response || '').slice(0, 24_000),
        latency_ms: Math.round(latencyMs || 0),
        prompt_tokens: usage?.prompt_tokens ?? null,
        completion_tokens: usage?.completion_tokens ?? null,
        offline: Boolean(offline),
      })
      .select('id')
      .maybeSingle();
    if (error) return null;
    return data?.id || null;
  } catch {
    // Never surface: the answer has already been delivered.
    return null;
  }
}

export async function recordFeedback({ conversationId, roomCode, userId, rating, note }) {
  if (!admin || !conversationId) return false;
  try {
    const roomId = await roomRowId(roomCode);
    const { error } = await admin.from('agent_feedback').upsert(
      {
        conversation_id: conversationId,
        room_id: roomId,
        user_id: userId || null,
        rating: rating === -1 ? -1 : 1,
        note: String(note || '').slice(0, 2000),
      },
      { onConflict: 'conversation_id,user_id' },
    );
    return !error;
  } catch {
    return false;
  }
}

export async function recordSpeech({ roomCode, userId, kind, transcript, durationMs, language, provider }) {
  if (!admin) return false;
  try {
    const roomId = await roomRowId(roomCode);
    if (!roomId) return false;
    const { error } = await admin.from('speech_recordings').insert({
      room_id: roomId,
      user_id: userId || null,
      kind: kind === 'narration' ? 'narration' : 'dictation',
      transcript: String(transcript || '').slice(0, 20_000),
      duration_ms: Math.round(durationMs || 0),
      language: language || 'en',
      provider: provider || 'web-speech',
    });
    return !error;
  } catch {
    return false;
  }
}

export default { recordConversation, recordFeedback, recordSpeech, aiPersistenceEnabled };
