'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/api.js — thin REST client for the SparkPad engine.
//
// The engine is same-origin in the recommended setup; `NEXT_PUBLIC_SERVER_URL`
// overrides it for split deployments.
// ─────────────────────────────────────────────────────────────────────────────

export const SERVER_URL = (process.env.NEXT_PUBLIC_SERVER_URL || '').replace(/\/$/, '');
export const SOCKET_URL = (process.env.NEXT_PUBLIC_SOCKET_URL || SERVER_URL || '').replace(/\/$/, '');

const TOKEN_KEY = 'sparkpad:room-token';

export function storeToken(token) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
}

export function readToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function clearToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Fetch wrapper with JSON handling + token auth.
 * @param {string} path   e.g. '/api/rooms'
 * @param {object} [options]
 */
export async function apiFetch(path, { method = 'GET', body, token, signal, timeoutMs = 30_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const authToken = token || readToken();
  if (authToken) headers.authorization = `Bearer ${authToken}`;

  try {
    const res = await fetch(`${SERVER_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal || controller.signal,
      credentials: 'same-origin',
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const error = new Error(data?.message || data?.error || `Request failed (${res.status})`);
      error.status = res.status;
      error.payload = data;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// ── Endpoints ───────────────────────────────────────────────────────────────

export const api = {
  health: (opts) => apiFetch('/api/health', opts),

  createRoom: ({ title, language, problemId, userId, name }) =>
    apiFetch('/api/rooms', {
      method: 'POST',
      body: { title, language, problemId, userId, name },
    }),

  joinRoom: (roomCode, { role, userId, name }) =>
    apiFetch(`/api/rooms/${encodeURIComponent(roomCode)}/join`, {
      method: 'POST',
      body: { role, userId, name },
    }),

  roomState: (roomCode, opts) => apiFetch(`/api/rooms/${encodeURIComponent(roomCode)}`, opts),

  execute: ({ language, source, stdin, roomCode }) =>
    apiFetch('/api/execute', {
      method: 'POST',
      body: { language, source, stdin, roomCode },
      timeoutMs: 60_000,
    }),

  endRoom: (roomCode) => apiFetch(`/api/rooms/${encodeURIComponent(roomCode)}/end`, { method: 'POST' }),
  lockRoom: (roomCode, locked) =>
    apiFetch(`/api/rooms/${encodeURIComponent(roomCode)}/lock`, { method: 'POST', body: { locked } }),

  problems: () => apiFetch('/api/problems'),
  languages: () => apiFetch('/api/languages'),
  verifyToken: () => apiFetch('/api/token/verify'),
};

/** ICE server configuration assembled from environment (browser-safe values). */
export function clientIceServers() {
  const servers = [];
  const stun = (process.env.NEXT_PUBLIC_STUN_URLS || 'stun:stun.l.google.com:19302')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const url of stun) servers.push({ urls: url });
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

export default api;
