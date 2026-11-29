// ─────────────────────────────────────────────────────────────────────────────
// packages/ai/src/config.js — configuration for the AI layer.
//
// This module is imported by BOTH runtimes:
//   • apps/api (a long-lived Node process, env from `.env.local`)
//   • apps/web  (Next route handlers on Vercel, env from the platform)
//
// It therefore reads `process.env` only. It must not touch the filesystem, walk
// up to a repository root, or import dotenv: inside a Next server bundle there
// is no repo root to walk to, and a `node:fs` import at module scope is how a
// package that works locally fails to deploy.
//
// Precedence is the caller's job — the engine loads .env files before importing
// anything here, and Vercel injects the environment directly.
// ─────────────────────────────────────────────────────────────────────────────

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

  /**
   * Shared with the engine's room tokens. A token minted by the engine must
   * verify on Vercel and vice versa, so both sides read the same variable. The
   * default exists so a fresh clone runs; production must set ENGINE_SECRET.
   */
  secret: process.env.ENGINE_SECRET || 'sparkpad-dev-secret-change-me',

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
    /**
     * Serverless runtimes cap how long a response may stay open. The engine can
     * hold a stream for a minute; a Vercel function cannot (and the Hobby tier
     * bills for the wall clock). When set, the chat route stops streaming after
     * this long and appends a note instead of being killed mid-token.
     */
    streamBudgetMs: int(process.env.AI_STREAM_BUDGET_MS, 0),
  },

  /** In-memory budget windows are per-process; see http.js consumeBudget(). */
  rateLimit: {
    trustProxy: bool(process.env.TRUST_PROXY, true),
  },
};

export { bool, int, list };
export default config;
