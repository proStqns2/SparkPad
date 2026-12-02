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
 *
 * `SERVER_URL` points at the Express engine when one exists (local dev, Docker).
 * On a deployment that is only the Next app those routes may be absent, in which
 * case every endpoint here also exists as a route handler under
 * src/app/api/*. A network-level failure or a 404 therefore retries against the
 * same origin before surfacing an error — that is what keeps the dashboard
 * working on Vercel instead of dead-ending on "Could not create the room".
 *
 * @param {string} path   e.g. '/api/rooms'
 * @param {object} [options]
 */
export async function apiFetch(path, { method = 'GET', body, token, signal, timeoutMs = 30_000, fallback = false } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const authToken = token || readToken();
  if (authToken) headers.authorization = `Bearer ${authToken}`;

  try {
    const baseUrl = fallback ? '' : SERVER_URL;
    const res = await fetch(`${baseUrl}${path}`, {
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
  } catch (error) {
    // Only retry when the proxy itself is missing, never when the server gave a
    // real answer: a 400 or a 403 is information, not a wrong host.
    const proxyMissing = Boolean(SERVER_URL) && !fallback && !signal && (error.status === 404 || !error.status);
    if (!proxyMissing) throw error;
    return apiFetch(path, { method, body, token, timeoutMs, fallback: true });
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

  capabilities: () => apiFetch('/api/capabilities'),

  problems: (filters = {}) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters || {})) {
      if (value === undefined || value === null || value === '') continue;
      query.set(key, Array.isArray(value) ? value.join(',') : String(value));
    }
    const encoded = query.toString();
    const suffix = encoded ? `?${encoded}` : '';
    return apiFetch(`/api/problems${suffix}`);
  },
  problem: (problemId) => apiFetch(`/api/problems/${encodeURIComponent(problemId)}`),
  problemSolution: (problemId, opts) =>
    apiFetch(`/api/problems/${encodeURIComponent(problemId)}/solution`, opts),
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
