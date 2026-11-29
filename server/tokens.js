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

/** Express middleware: requires a valid room token, exposes `req.claims`. */
export function requireToken(options = {}) {
  const { roles = null } = options;
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const token =
      header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : req.get('x-spark-token');
    const claims = verifyToken(token);
    if (!claims) {
      return res.status(401).json({ error: 'unauthorized', message: 'Missing or expired room token.' });
    }
    if (roles && !roles.includes(claims.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'This action requires a different role.' });
    }
    const roomFromParams = (req.params?.roomCode || req.params?.room || '').toUpperCase();
    if (roomFromParams && claims.room !== roomFromParams) {
      return res.status(403).json({ error: 'forbidden', message: 'Token is scoped to another room.' });
    }
    req.claims = claims;
    return next();
  };
}
