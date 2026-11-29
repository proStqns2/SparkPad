// ─────────────────────────────────────────────────────────────────────────────
// src/app/api/ai/_shared.js — glue between the AI package and a Next route.
//
// The engine (apps/api) mounts an Express router; Vercel only runs this Next
// app, so the same endpoints have to exist here as route handlers or the AI
// panel is a 404 on the deployed site. Both surfaces call into @sparkpad/ai, so
// the prompts, guard rails and wire format cannot drift apart.
//
// This file is the whole difference between the two: header access and the
// shape of an error response.
// ─────────────────────────────────────────────────────────────────────────────
import { authorizeToken } from '@sparkpad/ai/tokens';

export const runtime = 'nodejs';
// A streamed answer needs time; the longest a Hobby function may run is 60s,
// and the provider's first token can take several seconds on a cold call.
export const maxDuration = 60;

export function jsonError(status, error, message, extra = {}) {
  return Response.json({ error, message, ...extra }, { status });
}

/**
 * Next's `Request` exposes headers as a bag, while the package takes a getter
 * so Express can pass `req.get`. This is that one-line bridge.
 *
 * @returns {{ claims: object } | { response: Response }}
 */
export function requireRoomToken(request, { roles = null } = {}) {
  const result = authorizeToken({
    getHeader: (name) => request.headers.get(name),
    roles,
  });
  if (result.error) {
    const { status, error, message } = result.error;
    return { response: jsonError(status, error, message) };
  }
  return { claims: result.claims };
}

/** Parse a JSON body, tolerating an empty one (the panel posts `{}` sometimes). */
export async function readJson(request) {
  try {
    const text = await request.text();
    if (!text) return {};
    return JSON.parse(text);
  } catch {
    return null;
  }
}
