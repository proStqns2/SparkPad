// ─────────────────────────────────────────────────────────────────────────────
// packages/ai/src/rooms.js — the stateless room endpoints.
//
// The engine keeps rooms in memory: it owns a Socket.io server, so a room is a
// live object with participants, cursors and a timer. That model cannot exist on
// a serverless platform, where every request may land on a fresh instance.
//
// So this module implements the *stateless* subset — create, join, read — and
// says so in its capability probe:
//
//   POST /api/rooms               mint a room code + an owner token
//   POST /api/rooms/:code/join    verify a code, mint a scoped token
//   GET  /api/rooms/:code         echo the caller's claims
//
// The token is a signed claim, not a row: verifying it is a pure function, which
// is exactly what a serverless runtime is good at. A deployment that also hosts
// the engine gets realtime on top, because both runtimes read the same
// ENGINE_SECRET and the browser connects to NEXT_PUBLIC_SOCKET_URL.
// ─────────────────────────────────────────────────────────────────────────────
import crypto from 'node:crypto';

import config from './config.js';
import { signToken } from './tokens.js';

/**
 * Mirrors ROOM_CODE_PATTERN in @sparkpad/database and the CHECK constraint in
 * migration 0002: no I, L, O (confusable with 1, 0) and no 0 or 1 themselves.
 * A room code is read aloud during an interview.
 */
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_PATTERN = /^[A-HJ-KM-NP-Z2-9]{4,12}$/;

export function generateCode(length = 7) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export function normalizeCode(value) {
  return String(value || '').trim().toUpperCase();
}

export function isValidCode(value) {
  return ROOM_CODE_PATTERN.test(normalizeCode(value));
}

/** The room DTO every surface returns, so the UI never branches on the host. */
export function roomSummary({ code, title, language, problem, now = Date.now() }) {
  return {
    code,
    title: String(title || 'Untitled interview').slice(0, 120),
    language,
    problem: problem || null,
    status: 'waiting',
    participants: 1,
    files: 2,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Mint an owner/interviewer token for a freshly created room.
 * @returns {{ token: string, claims: object }}
 */
export function mintRoomToken({ code, role, userId = null, name = 'Interviewer', owner = false }) {
  const isHost = Boolean(owner && userId);
  const effectiveRole = role === 'interviewer' || isHost ? 'interviewer' : 'candidate';
  const claims = {
    room: normalizeCode(code),
    role: effectiveRole,
    userId,
    name: String(name || 'Guest').slice(0, 80),
    isHost,
    owner: Boolean(owner) && effectiveRole === 'interviewer',
  };
  return { token: signToken(claims), claims };
}

/** ICE servers for the browser. Same contract as the engine's /api/rooms reply. */
export function clientIceServers() {
  const stun = String(process.env.NEXT_PUBLIC_STUN_URLS || 'stun:stun.l.google.com:19302')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const servers = stun.map((url) => ({ urls: url }));
  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: process.env.NEXT_PUBLIC_TURN_USERNAME || '',
      credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL || '',
    });
  }
  return servers;
}

/**
 * What a given server can actually do. The dashboard reads this to decide
 * whether to promise collaboration, instead of letting the browser discover a
 * missing engine one failed request at a time.
 */
export function capabilities() {
  // A socket server can only be advertised if it is reachable separately.
  const realtime = Boolean(String(process.env.NEXT_PUBLIC_SOCKET_URL || '').trim());
  // Calls can be signalled over Supabase Realtime when no engine is reachable,
  // so a deployment without sockets is still able to carry an interview call.
  // Presence travels the same channel; collaboration (a shared document) does
  // not, because it needs an authority.
  const supabase = Boolean(config.supabase.url && config.supabase.anonKey);
  return {
    server: 'next',
    rooms: true,
    realtime,
    calls: realtime || supabase,
    signaling: realtime ? 'socket' : supabase ? 'supabase' : 'none',
    presence: realtime || supabase,
    // Collaboration needs a shared authority; without one the room is local.
    collaboration: realtime,
    execution: realtime || Boolean(process.env.EXECUTION_URL),
    // Rooms live in a signed token here, so there is no server-side history.
    history: Boolean(config.supabase.url && config.supabase.anonKey),
    persistence: Boolean(config.supabase.url),
    ai: Boolean(config.ai.openrouterKey),
    aiOffline: !config.ai.openrouterKey,
  };
}

export default { ALPHABET, generateCode, normalizeCode, isValidCode, roomSummary, mintRoomToken, clientIceServers, capabilities };
