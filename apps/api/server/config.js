// ─────────────────────────────────────────────────────────────────────────────
// server/config.js — environment loading + runtime configuration.
// Reads `.env.local` first (single source of truth for Next and the engine),
// then `.env`, then the process environment.
// ─────────────────────────────────────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Repository root. This file lives at apps/api/server/config.js, so three
 * levels up is the monorepo root where `.env.local` and the app packages live.
 *
 * The value is resolved from this file's own location rather than from
 * `process.cwd()` on purpose: `node server/index.js` run from apps/api and
 * `npm run dev` run from the repo root must load the *same* env file, or the
 * engine silently boots without credentials.
 */
export const ROOT = path.resolve(here, '..', '..', '..');
export const APP_DIR = path.resolve(here, '..'); // apps/api
export const WEB_DIR = path.join(ROOT, 'apps', 'web');

/**
 * Load environment files in precedence order. dotenv does not override a value
 * that is already set, so the first file that defines a key wins — which is
 * what we want: `.env.local` beats `.env` beats an inherited shell variable's
 * *absence*. A key exported in the real process environment still wins over
 * both, because dotenv skips keys already present in `process.env`.
 */
const ENV_FILES = [
  path.join(ROOT, '.env.local'),
  path.join(ROOT, '.env'),
  path.join(APP_DIR, '.env.local'),
  path.join(APP_DIR, '.env'),
];

export const loadedEnvFiles = [];
for (const abs of ENV_FILES) {
  if (!fs.existsSync(abs)) continue;
  dotenv.config({ path: abs });
  loadedEnvFiles.push(abs);
}

// ── The AI layer reads process.env at module load ───────────────────────────
// @sparkpad/ai's config is deliberately filesystem-free (it also runs inside a
// Next bundle on Vercel), so it does not load .env files itself. The engine must
// therefore finish loading them BEFORE anything imports the package — which is
// why every `@sparkpad/ai` import in this app is dynamic. A static import would
// be hoisted above the dotenv calls above and the engine would boot with no key.
const AI_MODULES = new Map();
export async function aiModule(name) {
  if (!AI_MODULES.has(name)) AI_MODULES.set(name, await import(`@sparkpad/ai/${name}`));
  return AI_MODULES.get(name);
}

const bool = (value, fallback = false) =>
  value === undefined || value === '' ? fallback : /^(1|true|yes|on)$/i.test(String(value));

const int = (value, fallback) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
};

const list = (value) =>
  String(value || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: int(process.env.ENGINE_PORT || process.env.PORT, 3000),
  // Comma separated list of allowed browser origins. Same-origin deployments
  // (the default) need no explicit list; the socket layer also accepts any
  // origin when `ALLOW_ANY_ORIGIN` is true (useful behind the preview proxy).
  origins: list(process.env.ENGINE_ORIGIN),
  allowAnyOrigin: bool(process.env.ALLOW_ANY_ORIGIN, true),
  secret: process.env.ENGINE_SECRET || 'sparkpad-dev-secret-change-me',
  trustProxy: bool(process.env.TRUST_PROXY, true),

  execution: {
    timeoutMs: int(process.env.EXECUTION_TIMEOUT_MS, 10_000),
    memoryMb: int(process.env.EXECUTION_MEMORY_MB, 256),
    judge0Url: (process.env.JUDGE0_URL || '').replace(/\/$/, ''),
    judge0Key: process.env.JUDGE0_KEY || '',
    judge0Host: process.env.JUDGE0_RAPIDAPI_HOST || 'judge0-ce.p.rapidapi.com',
    pistonUrl: (process.env.PISTON_URL || '').replace(/\/$/, ''),
  },

  supabase: {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  },

  // ── AI providers ──────────────────────────────────────────────────────────
  // One OpenAI-compatible gateway (OpenRouter) fronts chat, TTS and STT, so the
  // app has a single key, a single bill and a single failure mode.
  ai: {
    openrouterKey: process.env.OPENROUTER_API_KEY || '',
    baseUrl: (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, ''),
    appUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
    chatModel: process.env.AI_CHAT_MODEL || 'anthropic/claude-3.5-haiku',
    reviewModel: process.env.AI_REVIEW_MODEL || 'anthropic/claude-3.5-sonnet',
    chatFallbackModel: process.env.AI_CHAT_FALLBACK_MODEL || 'openai/gpt-4o-mini',
    ttsModel: process.env.AI_TTS_MODEL || 'heygen/heygen-voice-1-turbo:free',
    ttsVoice: process.env.AI_TTS_VOICE || 'nadine',
    ttsProvider: process.env.AI_TTS_PROVIDER || 'heygen',
    ttsSampleRate: int(process.env.AI_TTS_SAMPLE_RATE, 24_000),
    transcribeModel: process.env.AI_TRANSCRIBE_MODEL || 'openai/whisper-1',
    // Per-room guard rails so a runaway client cannot burn a month of credits.
    maxRequestsPerHour: int(process.env.AI_MAX_REQUESTS_PER_HOUR, 400),
    maxInputChars: int(process.env.AI_MAX_INPUT_CHARS, 24_000),
  },

  limits: {
    maxRooms: int(process.env.MAX_ROOMS, 2000),
    maxRoomBytes: int(process.env.MAX_ROOM_BYTES, 2_000_000),
    maxConnectionsPerIp: int(process.env.MAX_CONNECTIONS_PER_IP, 25),
    executeRatePerMinute: int(process.env.EXECUTE_RATE_PER_MINUTE, 20),
    maxChatLength: 4000,
  },
};

/**
 * ICE servers handed to the browser so both peers agree on STUN/TURN.
 *
 * Delegates to @sparkpad/ai/rooms so the engine and the Next app produce the
 * identical list from the same env vars: if they disagreed, a call could get one
 * configuration at join time and a different one when it refreshed
 * `/api/ice-servers`, and only some of it would work.
 *
 * Loaded lazily rather than at import time for the same reason as every other
 * `@sparkpad/ai` import — the package reads `process.env` at load and the env
 * files are parsed above. The promise is cached by `aiModule`, so the dynamic
 * import costs one module resolution for the whole process.
 */
export async function iceServersAsync() {
  const { clientIceServers } = await aiModule('rooms');
  return clientIceServers();
}

/** Synchronous view for routes that already ran their own import. */
export function iceServers() {
  const stun = list(process.env.NEXT_PUBLIC_STUN_URLS || process.env.STUN_URLS);
  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL || process.env.TURN_URL;
  const servers = [];
  for (const url of stun.length ? stun : ['stun:stun.l.google.com:19302']) {
    servers.push({ urls: url });
  }
  if (turnUrl) {
    const urls = list(turnUrl);
    servers.push({
      urls: urls.length === 1 ? urls[0] : urls,
      username: process.env.NEXT_PUBLIC_TURN_USERNAME || process.env.TURN_USERNAME || '',
      credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL || process.env.TURN_CREDENTIAL || '',
    });
  }
  return servers;
}

export default config;
