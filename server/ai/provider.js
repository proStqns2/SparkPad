// ─────────────────────────────────────────────────────────────────────────────
// server/ai/provider.js — one place where every AI call leaves the process.
//
// Design constraints that shaped this file:
//   • The API key must never reach the browser. Everything is server-side.
//   • The app has to stay fully usable with NO key: every call returns a
//     deterministic offline result rather than throwing.
//   • Providers differ (OpenRouter today, anything OpenAI-compatible later), so
//     the rest of the system only ever sees: chat(), stream(), speak(), transcribe().
//   • Retries, timeouts and cancellation are handled once, here.
// ─────────────────────────────────────────────────────────────────────────────
import config from '../config.js';

const DEFAULT_TIMEOUT_MS = 60_000; // interviews run long; reviews need room

export class AiError extends Error {
  constructor(message, { status = 502, code = 'ai_error', retryable = false } = {}) {
    super(message);
    this.name = 'AiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export function aiStatus() {
  return {
    configured: Boolean(config.ai.openrouterKey),
    chatModel: config.ai.chatModel,
    reviewModel: config.ai.reviewModel,
    ttsModel: config.ai.ttsModel,
    ttsVoice: config.ai.ttsVoice,
    baseUrl: config.ai.baseUrl,
    agents: ['interviewer', 'reviewer', 'coach', 'architect'],
    streaming: true,
    speech: {
      supported: Boolean(config.ai.openrouterKey),
      // heygen/Cartesia emit raw little-endian PCM; the browser wraps it in a
      // WAV container before playback (see src/lib/audio/pcmToWav.js).
      format: 'pcm',
      sampleRate: config.ai.ttsSampleRate,
      channels: 1,
      bitDepth: 16,
    },
  };
}

function authHeaders() {
  return {
    authorization: `Bearer ${config.ai.openrouterKey}`,
    'content-type': 'application/json',
    // OpenRouter attributes usage to these headers; harmless with other providers.
    'HTTP-Referer': config.ai.appUrl,
    'X-Title': 'SparkPad',
  };
}

/** Retry only on transport errors and 429/5xx — never on a bad request. */
async function withRetry(task, { attempts = 3, signal } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (signal?.aborted) throw new AiError('Cancelled', { status: 499, code: 'cancelled' });
    try {
      return await task(attempt);
    } catch (error) {
      lastError = error;
      const retryable = error.retryable ?? (error.status >= 500 || error.status === 429);
      if (!retryable || attempt === attempts - 1) throw error;
      // 400ms, 1200ms — short enough to stay inside a UI spinner.
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1) ** 2));
    }
  }
  throw lastError;
}

async function post(path, body, { signal, timeoutMs = DEFAULT_TIMEOUT_MS, expectStream = false } = {}) {
  if (!config.ai.openrouterKey) {
    throw new AiError('No AI provider key configured (OPENROUTER_API_KEY).', {
      status: 503,
      code: 'ai_unconfigured',
    });
  }

  // Timeout only — do NOT tie this to the caller's abort signal. In streaming
  // mode the request is created inside an async generator, which runs outside
  // the caller's async context, so a request-scoped signal can already be
  // cancelled by the time we get here. The stream loop checks `signal` instead.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();

  let response;
  try {
    response = await fetch(`${config.ai.baseUrl}${path}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    signal?.removeEventListener('abort', onAbort);
    if (error.name === 'AbortError') throw new AiError('The AI request timed out.', { status: 504, code: 'timeout', retryable: true });
    throw new AiError(`Could not reach the AI provider: ${error.message}`, { status: 502, code: 'unreachable', retryable: true });
  }

  if (!response.ok) {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    let detail = '';
    try {
      const text = await response.text();
      detail = text.slice(0, 400);
    } catch {
      /* body already consumed */
    }
    const status = response.status === 401 || response.status === 403 ? 502 : response.status;
    throw new AiError(
      status === 402
        ? 'The AI provider rejected the request for insufficient credits.'
        : `AI provider returned ${response.status}${detail ? `: ${detail}` : ''}`,
      { status, code: 'provider_error', retryable: response.status === 429 || response.status >= 500 },
    );
  }

  if (expectStream) {
    // The caller owns the timer from here: the stream can outlive the request.
    response.body.sparkClearTimer = () => clearTimeout(timer);
    response.body.sparkCancel = () => controller.abort();
    return response;
  }

  try {
    const json = await response.json();
    return json;
  } catch (error) {
    throw new AiError('The AI provider returned a malformed response.', { status: 502, code: 'bad_payload' });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Non-streaming completion.
 * @param {object} args
 * @param {string} args.model
 * @param {{role:string, content:string}[]} args.messages
 * @param {object[]} [args.tools]
 * @param {object} [args.responseFormat]  { type: 'json_object' } for structured output
 */
export async function chat({ model, messages, tools, responseFormat, temperature = 0.2, maxTokens = 2048, signal }) {
  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };
  if (tools?.length) body.tools = tools;
  if (responseFormat) body.response_format = responseFormat;

  return withRetry(
    async () =>
      post('/chat/completions', body, { signal }),
    { signal },
  );
}

/**
 * Streaming completion. Returns an async iterator of text deltas so the route
 * can pipe straight into a text/event-stream response.
 */
export async function* stream({ model, messages, temperature = 0.3, maxTokens = 1600, signal }) {
  const response = await withRetry(
    async () => post('/chat/completions', { model, messages, temperature, max_tokens: maxTokens, stream: true }, { signal, expectStream: true }),
    { signal },
  );

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const cancelUpstream = () => {
    try {
      response.body.sparkCancel?.();
    } catch {
      /* already gone */
    }
  };
  signal?.addEventListener('abort', cancelUpstream, { once: true });

  try {
    while (true) {
      if (signal?.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE frames are separated by a blank line.
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');

        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) yield delta;
            const finish = parsed.choices?.[0]?.finish_reason;
            if (finish === 'length') yield '\n\n_(response truncated at the token limit)_';
          } catch {
            // A partial JSON frame can only happen at a chunk boundary that we
            // already handle by splitting on \n\n — ignore anything malformed.
          }
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', cancelUpstream);
    response.body.sparkClearTimer?.();
    try {
      await reader.cancel();
    } catch {
      /* stream already closed */
    }
  }
}

/**
 * Text-to-speech. Returns raw audio bytes.
 * OpenRouter's TTS endpoint streams audio (`pcm` for heygen voices).
 */
export async function speak({ text, voice, model, responseFormat = 'pcm' }) {
  const response = await withRetry(async () =>
    post(
      '/audio/speech',
      {
        model: model || config.ai.ttsModel,
        input: text,
        voice: voice || config.ai.ttsVoice,
        response_format: responseFormat,
        provider: { only: [config.ai.ttsProvider] },
      },
      { timeoutMs: 90_000, expectStream: true },
    ),
  );

  const chunks = [];
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
  } finally {
    response.body.sparkClearTimer?.();
  }

  return {
    bytes: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))),
    format: responseFormat,
    sampleRate: config.ai.ttsSampleRate,
  };
}

/**
 * Offline fallback used whenever no key is configured. It is deliberately
 * useful: the coach and reviewer still respond with real, code-derived advice
 * instead of a "configure your key" wall (see server/ai/offline.js).
 */
export function isConfigured() {
  return Boolean(config.ai.openrouterKey);
}

export default { chat, stream, speak, aiStatus, isConfigured, AiError };
