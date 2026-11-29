// ─────────────────────────────────────────────────────────────────────────────
// server/tokens.js — stateless, HMAC-signed room tokens.
//
// The browser never gets a long-lived credential. When a participant joins a
// room the engine issues a short-lived token scoped to {room, role, name, id};
// every REST call to `/api/*` must present it. Tokens are signed with
// ENGINE_SECRET so they cannot be forged client-side, and they carry an expiry
// so a leaked token ages out.
// ─────────────────────────────────────────────────────────────────────────────
import crypto from 'node:crypto';
import config from './config.js';

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const fromB64url = (str) => Buffer.from(str, 'base64url');

function hmac(payload) {
  return crypto.createHmac('sha256', config.secret).update(payload).digest('base64url');
}

/**
 * @param {{room:string, role:'interviewer'|'candidate', userId?:string, name?:string, isHost?:boolean}} claims
 * @param {number} ttlSeconds
 */
export function signToken(claims, ttlSeconds = 60 * 60 * 6) {
  const body = {
    v: 1,
    room: String(claims.room || '').toUpperCase(),
    role: claims.role === 'interviewer' ? 'interviewer' : 'candidate',
    userId: claims.userId || null,
    name: String(claims.name || 'Guest').slice(0, 80),
    isHost: Boolean(claims.isHost),
    owner: Boolean(claims.owner),
    exp: Date.now() + ttlSeconds * 1000,
    nonce: crypto.randomBytes(6).toString('hex'),
  };
  const payload = b64url(JSON.stringify(body));
  return `${payload}.${hmac(payload)}`;
}

/** @returns {null | object} claims when the signature and expiry are valid. */
export function verifyToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = hmac(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const body = JSON.parse(fromB64url(payload).toString('utf8'));
    if (!body || typeof body !== 'object') return null;
    if (!body.exp || body.exp < Date.now()) return null;
    return body;
  } catch {
    return null;
  }
}

/**
 * Extract a token from either a standard `Authorization: Bearer` header or the
 * `x-spark-token` fallback, which exists because some corporate proxies strip
 * Authorization on preflight-less POSTs.
 *
 * Written for both runtimes: `get` is a function, not a header bag, so the
 * Express middleware below and a Next `Request` reader can share one rule.
 */
export function tokenFromHeaders(get) {
  const header = String(get('authorization') || '');
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return String(get('x-spark-token') || '').trim();
}

/**
 * Framework-neutral half of the auth check: resolve claims and enforce the role
 * and room scope. Returns `{ claims }` or `{ error: { status, error, message } }`
 * so an HTTP adapter only has to turn the second case into a response.
 *
 * @param {object} args
 * @param {(name:string)=>string|null|undefined} args.getHeader
 * @param {string[]|null} [args.roles]
 * @param {string} [args.roomParam]  room code from the URL, if the route has one
 * @param {string} [args.bodyToken]  token carried in the payload instead
 */
export function authorizeToken({ getHeader, roles = null, roomParam = '', bodyToken = '' }) {
  const claims = verifyToken(tokenFromHeaders(getHeader) || String(bodyToken || '').trim());
  if (!claims) {
    return { error: { status: 401, error: 'unauthorized', message: 'Missing or expired room token.' } };
  }
  if (roles && !roles.includes(claims.role)) {
    return { error: { status: 403, error: 'forbidden', message: 'This action requires a different role.' } };
  }
  const fromParam = String(roomParam || '').toUpperCase();
  if (fromParam && claims.room !== fromParam) {
    return { error: { status: 403, error: 'forbidden', message: 'Token is scoped to another room.' } };
  }
  return { claims };
}

/**
 * Does this live participant belong to the holder of `claims`?
 *
 * A token is minted before the socket exists, so any request that names a
 * socket id has to prove it is that socket's owner — otherwise a candidate
 * could evict anyone by guessing an id. Name, role and user id must all match;
 * a signed-in host and a guest with the same name are not the same person.
 */
export function ownsParticipant(participant, claims) {
  if (!participant || !claims) return false;
  return (
    participant.name === claims.name &&
    participant.role === claims.role &&
    (participant.userId || null) === (claims.userId || null)
  );
}

/** Express middleware: requires a valid room token, exposes `req.claims`. */
export function requireToken(options = {}) {
  const { roles = null } = options;
  return (req, res, next) => {
    const roomParam = req.params?.roomCode || req.params?.room || '';
    const result = authorizeToken({
      getHeader: (name) => req.get(name),
      // `sendBeacon` cannot set headers, so a closing tab presents its token in
      // the body instead. Same signature check, different channel.
      bodyToken: req.body?.token,
      roles,
      roomParam,
    });
    if (result.error) return res.status(result.error.status).json(result.error);
    req.claims = result.claims;
    return next();
  };
}
