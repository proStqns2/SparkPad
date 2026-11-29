// ─────────────────────────────────────────────────────────────────────────────
// packages/ai/src/sse.js — the streaming wire format, defined once.
//
// Both HTTP surfaces (Express in apps/api, route handlers in apps/web) send the
// same frames. The browser parser in apps/web/src/lib/ai.js is written against
// this format and cannot tell which server produced it — which is the point:
// a bug in one adapter shows up as a bug in both, rather than as a platform that
// mysteriously behaves differently on Vercel.
//
// Frame shape:  data: {"type":"delta","text":"…"}\n\n
// Types:        start | meta | delta | done | error
// ─────────────────────────────────────────────────────────────────────────────
import config from './config.js';

/** Serialise one event. Newlines inside the payload are escaped by JSON. */
export function sseFrame(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

/** The comment frame that keeps proxies from closing an idle connection. */
export const SSE_HEARTBEAT = ': keepalive\n\n';

export const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-cache, no-transform',
  connection: 'keep-alive',
  // nginx and the sandbox preview must not buffer a token stream.
  'x-accel-buffering': 'no',
};

/**
 * Drive an agent's event iterator, wrapping every failure into a terminal
 * `error` frame instead of a broken connection. Shared by both adapters so the
 * error vocabulary is identical.
 *
 * @param {AsyncIterable<object>} events
 * @param {{ write: (frame: string) => void, signal?: AbortSignal, budgetMs?: number }} sink
 * @returns {Promise<{ text: string, model: string, truncated: boolean }>}
 */
export async function pumpAgentStream(events, { write, signal, budgetMs = 0 }) {
  let text = '';
  let model = '';
  let truncated = false;
  const startedAt = Date.now();

  try {
    for await (const event of events) {
      if (signal?.aborted) break;
      if (event.type === 'delta') text += event.text || '';
      if (event.type === 'meta' && event.model) model = event.model;
      write(sseFrame(event));

      // A serverless function is killed at a hard wall-clock limit. Ending the
      // stream ourselves turns "the connection died mid-sentence" into a
      // readable partial answer with an explanation.
      if (budgetMs && Date.now() - startedAt > budgetMs) {
        truncated = true;
        write(sseFrame({ type: 'delta', text: '\n\n_(stopped at the time limit — ask again to continue)_' }));
        write(sseFrame({ type: 'done', truncated: true }));
        break;
      }
    }
  } catch (error) {
    write(
      sseFrame({
        type: 'error',
        message: error?.message || 'The agent failed to respond.',
        code: error?.code || 'ai_error',
      }),
    );
  }

  return { text, model, truncated };
}

export default { sseFrame, SSE_HEADERS, SSE_HEARTBEAT, pumpAgentStream };
