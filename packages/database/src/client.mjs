// ─────────────────────────────────────────────────────────────────────────────
// packages/database/src/client.mjs — the only place a Supabase client is built.
//
// Three rules this module exists to enforce:
//
//   1. The service-role key never reaches a browser. `createAdminClient()` throws
//      if `typeof window !== 'undefined'` — a bundler mistake becomes a crash on
//      the server instead of a credential leak to every visitor.
//   2. A missing configuration is a typed outcome, not a crash. The engine is
//      designed to run with no Supabase at all (in-memory rooms), so every
//      helper returns `{ enabled: false }` instead of throwing when unset.
//   3. One client per (url, key, scope) per process. Creating a client per
//      request leaks sockets and defeats Supabase's connection reuse.
// ─────────────────────────────────────────────────────────────────────────────
import { createClient } from '@supabase/supabase-js';

/** Cache keyed by `${url}|${keyKind}` so we never build two clients for one config. */
const cache = new Map();

const KEY_KIND = Object.freeze({ anon: 'anon', service: 'service' });

function assertNotBrowser(what) {
  if (typeof window !== 'undefined') {
    throw new Error(`${what} must never run in a browser: it uses a server-only credential.`);
  }
}

function requireConfig(config, kind) {
  if (!config || !config.url) {
    return { ok: false, reason: 'missing_url' };
  }
  const key = kind === KEY_KIND.service ? config.serviceKey : config.anonKey;
  if (!key) {
    return { ok: false, reason: kind === KEY_KIND.service ? 'missing_service_key' : 'missing_anon_key' };
  }
  return { ok: true, url: config.url, key };
}

/**
 * @param {{url?:string, anonKey?:string, serviceKey?:string}} config
 * @param {{scope:'anon'|'service', auth?:object}} options
 * @returns {{enabled:boolean, client:object|null, reason?:string}}
 */
function build(config, { scope, auth }) {
  const kind = scope === 'service' ? KEY_KIND.service : KEY_KIND.anon;
  if (kind === KEY_KIND.service) assertNotBrowser('createAdminClient()');

  const resolved = requireConfig(config, kind);
  if (!resolved.ok) return { enabled: false, client: null, reason: resolved.reason };

  const cacheKey = `${resolved.url}|${kind}|${auth?.persistSession === false ? 'stateless' : 'session'}`;
  const existing = cache.get(cacheKey);
  if (existing) return { enabled: true, client: existing };

  const client = createClient(resolved.url, resolved.key, {
    auth: auth || { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        // Sent on every request so Supabase logs can attribute traffic to this
        // tier (web vs engine) without guessing from IP.
        'x-sparkforge-tier': kind === KEY_KIND.service ? 'engine' : 'web',
      },
    },
    db: { schema: 'public' },
  });
  cache.set(cacheKey, client);
  return { enabled: true, client };
}

/**
 * Server-side client with the anon key. Still subject to RLS — use this when you
 * want the database to enforce a policy on behalf of a user you have verified
 * yourself (pass the user's JWT via `.auth.setSession` or a custom header).
 */
export function createServerClient(config, auth) {
  return build(config, { scope: 'anon', auth });
}

/**
 * Service-role client. Bypasses RLS, so every call site must have already
 * decided that bypassing is correct. Server-only, enforced above.
 */
export function createAdminClient(config) {
  return build(config, { scope: 'service' });
}

/**
 * Prove the schema is actually there. `enabled: false` means "no Supabase
 * configured" (an expected, supported state); `ok: false` with `enabled: true`
 * means the configuration is wrong and someone needs to look.
 *
 * @returns {Promise<{enabled:boolean, ok:boolean, reason?:string, tables?:string[]}>}
 */
export async function healthCheck(config) {
  const admin = createAdminClient(config);
  if (!admin.enabled) return { enabled: false, ok: false, reason: admin.reason };

  const { error } = await admin.client
    .from('interview_rooms')
    .select('id', { count: 'exact', head: true });

  if (error) {
    return { enabled: true, ok: false, reason: error.message };
  }
  return { enabled: true, ok: true };
}

/** Drop every cached client. Only for tests and hot-reload. */
export function resetClients() {
  cache.clear();
}

export default { createServerClient, createAdminClient, healthCheck, resetClients };
