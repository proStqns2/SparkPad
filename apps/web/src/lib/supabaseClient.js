'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/supabaseClient.js — browser Supabase client + typed helper layer.
//
// The app is fully usable without Supabase configured: every helper degrades to
// a safe no-op (or localStorage) when the environment variables are missing, so
// the platform can be demoed locally with zero setup.
// ─────────────────────────────────────────────────────────────────────────────
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(
  url && anonKey && !url.includes('your-project-ref') && !anonKey.includes('your-anon'),
);

let client = null;

export function getSupabase() {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
        storageKey: 'sparkpad-auth',
      },
      realtime: { params: { eventsPerSecond: 8 } },
      global: { headers: { 'x-sparkpad-client': 'web' } },
    });
  }
  return client;
}

// ── Local-only fallback used when Supabase is not configured ────────────────
const LOCAL_PROFILE_KEY = 'sparkpad:local-profile';
const LOCAL_ROOMS_KEY = 'sparkpad:local-rooms';

function readLocal(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

// ── Auth ────────────────────────────────────────────────────────────────────

/**
 * Sign up with email + password. Extra metadata is stashed on the auth user and
 * copied into `profiles` by the database trigger.
 */
export async function signUp({ email, password, fullName, role }) {
  const supabase = getSupabase();
  if (!supabase) {
    // Offline demo mode: create a local-only identity.
    const profile = {
      id: `local-${Math.random().toString(36).slice(2, 10)}`,
      email,
      full_name: fullName || email.split('@')[0],
      role: role || 'candidate',
      theme_preference: 'obsidian',
      created_at: new Date().toISOString(),
    };
    writeLocal(LOCAL_PROFILE_KEY, profile);
    return { data: { user: profile }, error: null, mode: 'local' };
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, role: role || 'candidate' },
      emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined,
    },
  });
  return { data, error };
}

export async function signIn({ email, password }) {
  const supabase = getSupabase();
  if (!supabase) {
    const profile = {
      id: `local-${Math.random().toString(36).slice(2, 10)}`,
      email,
      full_name: email.split('@')[0],
      role: 'candidate',
    };
    writeLocal(LOCAL_PROFILE_KEY, profile);
    return { data: { user: profile }, error: null, mode: 'local' };
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  return { data, error };
}

export async function signInWithOAuth(provider) {
  const supabase = getSupabase();
  if (!supabase) {
    return {
      error: {
        message: `OAuth (${provider}) needs Supabase configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, or use the demo sign-in.`,
      },
    };
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      scopes: provider === 'github' ? 'read:user user:email' : undefined,
    },
  });
  return { data, error };
}

export async function signOut() {
  const supabase = getSupabase();
  try {
    window.localStorage.removeItem(LOCAL_PROFILE_KEY);
  } catch {
    /* ignore */
  }
  if (!supabase) return { error: null };
  return supabase.auth.signOut();
}

export async function getSession() {
  const supabase = getSupabase();
  if (!supabase) {
    const profile = readLocal(LOCAL_PROFILE_KEY, null);
    return { session: profile ? { user: profile, local: true } : null };
  }
  const { data, error } = await supabase.auth.getSession();
  if (error) return { session: null, error };
  return { session: data.session };
}

export function onAuthStateChange(callback) {
  const supabase = getSupabase();
  if (!supabase) return { unsubscribe: () => {} };
  const { data } = supabase.auth.onAuthStateChange((event, session) => callback(event, session));
  return { unsubscribe: () => data.subscription.unsubscribe() };
}

// ── Profiles ────────────────────────────────────────────────────────────────

export async function fetchProfile(userId) {
  const supabase = getSupabase();
  if (!supabase) return { profile: readLocal(LOCAL_PROFILE_KEY, null), error: null };
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  return { profile: data, error };
}

export async function updateProfile(userId, patch) {
  const supabase = getSupabase();
  if (!supabase) {
    const existing = readLocal(LOCAL_PROFILE_KEY, {});
    const next = { ...existing, ...patch };
    writeLocal(LOCAL_PROFILE_KEY, next);
    return { profile: next, error: null };
  }
  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select('*')
    .maybeSingle();
  return { profile: data, error };
}

export async function saveThemePreference(userId, theme) {
  if (!userId) return { error: null };
  return updateProfile(userId, { theme_preference: theme });
}

// ── Rooms ───────────────────────────────────────────────────────────────────

export async function createRoomRecord({
  roomCode,
  title,
  language,
  problemStatement = null,
  problemId = null,
  createdBy,
  codeContent = '',
}) {
  const supabase = getSupabase();
  const record = {
    room_code: roomCode,
    title,
    language,
    code_content: codeContent,
    problem_statement: problemStatement,
    problem_id: problemId,
    created_by: createdBy || null,
    status: 'active',
  };
  if (!supabase) {
    const rooms = readLocal(LOCAL_ROOMS_KEY, []);
    rooms.unshift({ ...record, id: `local-${roomCode}`, created_at: new Date().toISOString() });
    writeLocal(LOCAL_ROOMS_KEY, rooms.slice(0, 100));
    return { room: { ...record, id: `local-${roomCode}` }, error: null };
  }
  const { data, error } = await supabase.from('interview_rooms').insert(record).select('*').maybeSingle();
  return { room: data, error };
}

export async function fetchRoomByCode(roomCode) {
  const supabase = getSupabase();
  if (!supabase) {
    const rooms = readLocal(LOCAL_ROOMS_KEY, []);
    return { room: rooms.find((r) => r.room_code === roomCode) || null, error: null };
  }
  const { data, error } = await supabase.rpc('room_by_code', { code: roomCode });
  const room = Array.isArray(data) ? data[0] : data;
  return { room: room || null, error };
}

export async function fetchRoomHistory() {
  const supabase = getSupabase();
  if (!supabase) {
    return { rooms: readLocal(LOCAL_ROOMS_KEY, []), error: null };
  }
  const { data, error } = await supabase.rpc('my_room_history');
  return { rooms: data || [], error };
}

export async function updateRoomStatus(roomId, status) {
  const supabase = getSupabase();
  if (!supabase) return { error: null };
  const patch = { status };
  if (status === 'completed') patch.ended_at = new Date().toISOString();
  const { error } = await supabase.from('interview_rooms').update(patch).eq('id', roomId);
  return { error };
}

// ── Evaluations ─────────────────────────────────────────────────────────────

function evaluationFromRow(row) {
  if (!row) return null;
  const updatedAt = row.updated_at ? Date.parse(row.updated_at) : 0;
  return {
    technicalScore: row.technical_score ?? 0,
    communicationScore: row.communication_score ?? 0,
    problemSolvingScore: row.problem_solving_score ?? 0,
    codeQualityScore: row.code_quality_score ?? 0,
    collaborationScore: row.collaboration_score ?? 0,
    privateNotes: row.private_notes || '',
    recommendation: row.recommendation || 'pending',
    rubric: row.rubric && typeof row.rubric === 'object' ? row.rubric : {},
    signals: Array.isArray(row.signals) ? row.signals : [],
    summary: row.summary || '',
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
    updatedBy: row.interviewer_id || null,
  };
}

export async function upsertEvaluation({
  roomId,
  interviewerId,
  technicalScore,
  communicationScore,
  problemSolvingScore,
  codeQualityScore = 0,
  collaborationScore = 0,
  privateNotes,
  recommendation,
  rubric,
  signals = [],
  summary = '',
}) {
  const supabase = getSupabase();
  if (!supabase) return { error: null };
  const { data, error } = await supabase
    .from('interview_evaluations')
    .upsert(
      {
        room_id: roomId,
        interviewer_id: interviewerId,
        technical_score: technicalScore,
        communication_score: communicationScore,
        problem_solving_score: problemSolvingScore,
        code_quality_score: codeQualityScore,
        collaboration_score: collaborationScore,
        private_notes: privateNotes,
        recommendation,
        rubric,
        signals,
        summary,
      },
      { onConflict: 'room_id,interviewer_id' },
    )
    .select('*')
    .maybeSingle();
  return { evaluation: evaluationFromRow(data), error };
}

export async function fetchEvaluation(roomId, interviewerId) {
  const supabase = getSupabase();
  if (!supabase) return { evaluation: null, error: null };
  const { data, error } = await supabase
    .from('interview_evaluations')
    .select('*')
    .eq('room_id', roomId)
    .eq('interviewer_id', interviewerId)
    .maybeSingle();
  return { evaluation: evaluationFromRow(data), error };
}

// ── Execution logs ──────────────────────────────────────────────────────────

export async function fetchExecutionLogs(roomId, limit = 50) {
  const supabase = getSupabase();
  if (!supabase) return { logs: [], error: null };
  const { data, error } = await supabase
    .from('execution_logs')
    .select('*')
    .eq('room_id', roomId)
    .order('executed_at', { ascending: false })
    .limit(limit);
  return { logs: data || [], error };
}

export async function fetchChatHistory(roomId, limit = 200) {
  const supabase = getSupabase();
  if (!supabase) return { messages: [], error: null };
  const { data, error } = await supabase
    .from('room_chat_messages')
    .select('*')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true })
    .limit(limit);
  return { messages: data || [], error };
}

// ── Storage (avatars / problem attachments) ─────────────────────────────────

export async function uploadAvatar(userId, file) {
  const supabase = getSupabase();
  if (!supabase) return { url: null, error: { message: 'Storage requires Supabase.' } };
  const ext = file.name.split('.').pop();
  const path = `${userId}/avatar-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('avatars').upload(path, file, { upsert: true });
  if (error) return { url: null, error };
  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  await updateProfile(userId, { avatar_url: data.publicUrl });
  return { url: data.publicUrl, error: null };
}

export default getSupabase;
