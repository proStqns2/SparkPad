// ─────────────────────────────────────────────────────────────────────────────
// packages/ai/src/budget.js — per-room AI spend guard.
//
// A sliding window keyed by room code. The default store is in-process, which
// is exact for the engine (one long-lived writer) and best-effort on a
// serverless platform, where every instance has its own memory. It is a spend
// guard, not an authorization boundary: the hard limits are the provider key's
// own quota and the room token's scope.
//
// `setBudgetStore` exists so a deployment that needs an exact global window can
// back this with Redis without touching a single route body.
// ─────────────────────────────────────────────────────────────────────────────
import config from './config.js';

const WINDOW_MS = 60 * 60 * 1000;

function memoryStore() {
  const usage = new Map();
  return {
    consume(roomCode, limit) {
      const now = Date.now();
      const entry = usage.get(roomCode) || { hits: [] };
      entry.hits = entry.hits.filter((timestamp) => now - timestamp < WINDOW_MS);
      if (entry.hits.length >= limit) {
        usage.set(roomCode, entry);
        return { ok: false, remaining: 0, resetAt: entry.hits[0] + WINDOW_MS };
      }
      entry.hits.push(now);
      usage.set(roomCode, entry);
      return { ok: true, remaining: limit - entry.hits.length };
    },
    peek(roomCode) {
      const entry = usage.get(roomCode);
      if (!entry) return { used: 0 };
      const now = Date.now();
      return { used: entry.hits.filter((timestamp) => now - timestamp < WINDOW_MS).length };
    },
  };
}

let budgetStore = memoryStore();

/** Replace the budget backend. Must implement `consume(code, limit)` and `peek(code)`. */
export function setBudgetStore(store) {
  budgetStore = store || memoryStore();
}

/** Consume one request from a room's hourly allowance. */
export function consumeBudget(roomCode) {
  return budgetStore.consume(roomCode, config.ai.maxRequestsPerHour);
}

export function aiUsage(roomCode) {
  const { used } = budgetStore.peek(roomCode);
  return { used, limit: config.ai.maxRequestsPerHour };
}

export default { consumeBudget, aiUsage, setBudgetStore };
