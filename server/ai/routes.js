// ─────────────────────────────────────────────────────────────────────────────
// server/ai/routes.js — HTTP surface for the AI layer.
//
//   GET  /api/ai/status            capability probe (never needs a token)
//   GET  /api/ai/agents            agent catalogue for the UI
//   POST /api/ai/chat              streaming SSE turn with one agent
//   POST /api/ai/analyze           static analysis only (no model, always works)
//   POST /api/ai/tts               text → speech bytes (PCM/WAV)
//   POST /api/ai/transcribe        audio → text (Whisper via OpenRouter)
//
// Auth: room tokens. A room token may only spend AI budget on its own room, and
// the candidate role cannot invoke the reviewer on the interviewer's behalf
// without the room token — normal candidates do have that (it is their code).
// ─────────────────────────────────────────────────────────────────────────────
import express from 'express';
import config from '../config.js';
import { requireToken } from '../tokens.js';
import { analyzeCode } from './analyze.js';
import { AGENT_LIST, AGENTS, runAgentStream } from './agents.js';
import { aiStatus, speak, AiError, isConfigured } from './provider.js';
import { recordConversation, recordFeedback, recordSpeech, aiPersistenceEnabled } from './persistence.js';

export const aiRouter = express.Router();

// ── Per-room budget ─────────────────────────────────────────────────────────
// A simple sliding window keyed by room code. In-process is fine: the engine is
// the only writer, and a restart resetting the counter is acceptable.
const usage = new Map();

function consumeBudget(roomCode) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const entry = usage.get(roomCode) || { hits: [] };
  entry.hits = entry.hits.filter((timestamp) => now - timestamp < windowMs);
  if (entry.hits.length >= config.ai.maxRequestsPerHour) {
    usage.set(roomCode, entry);
    return { ok: false, remaining: 0, resetAt: entry.hits[0] + windowMs };
  }
  entry.hits.push(now);
  usage.set(roomCode, entry);
  return { ok: true, remaining: config.ai.maxRequestsPerHour - entry.hits.length };
}

export function aiUsage(roomCode) {
  const entry = usage.get(roomCode);
  if (!entry) return { used: 0, limit: config.ai.maxRequestsPerHour };
  const now = Date.now();
  const used = entry.hits.filter((timestamp) => now - timestamp < 3_600_000).length;
  return { used, limit: config.ai.maxRequestsPerHour };
}

// ── Capability probe ────────────────────────────────────────────────────────
aiRouter.get('/status', (req, res) => {
  res.json({
    ...aiStatus(),
    agents: AGENT_LIST,
    offlineMode: !isConfigured(),
    limits: {
      requestsPerHour: config.ai.maxRequestsPerHour,
      maxInputChars: config.ai.maxInputChars,
    },
  });
});

aiRouter.get('/agents', (req, res) => {
  res.json({ agents: AGENT_LIST, configured: isConfigured() });
});

// ── Static analysis (no model, always available) ────────────────────────────
aiRouter.post('/analyze', (req, res) => {
  const { source = '', language = 'python', entry = '' } = req.body || {};
  if (typeof source !== 'string') {
    return res.status(400).json({ error: 'invalid_source', message: '`source` must be a string.' });
  }
  if (source.length > 400_000) {
    return res.status(413).json({ error: 'too_large', message: 'Source exceeds 400 KB.' });
  }
  return res.json(analyzeCode({ source, language, entry }));
});

// ── Streaming chat ──────────────────────────────────────────────────────────
aiRouter.post('/chat', requireToken(), async (req, res) => {
  const {
    agent: agentId = 'interviewer',
    language = 'python',
    entry = '',
    source = '',
    problem = null,
    runs = [],
    message = '',
    hintLevel = 1,
  } = req.body || {};

  if (!AGENTS[agentId]) {
    return res.status(400).json({ error: 'unknown_agent', message: `No agent named "${agentId}".` });
  }
  if (typeof source !== 'string' || source.length > config.ai.maxInputChars * 4) {
    return res.status(413).json({ error: 'too_large', message: 'That file is too large to send to the model.' });
  }

  const budget = consumeBudget(req.claims.room);
  if (!budget.ok) {
    const minutes = Math.max(1, Math.ceil((budget.resetAt - Date.now()) / 60000));
    return res.status(429).json({
      error: 'ai_budget',
      message: `This room has used its ${config.ai.maxRequestsPerHour} AI requests for the hour. Try again in ${minutes} min.`,
      resetAt: budget.resetAt,
    });
  }

  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    // Proxies (nginx, the sandbox preview) must not buffer the stream.
    'x-accel-buffering': 'no',
  });

  const send = (payload) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const controller = new AbortController();
  // `req` emits 'close' as soon as its body is consumed — that is not a
  // disconnect. `res` only closes when the client actually goes away.
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  // Heartbeat keeps intermediaries from closing an idle stream while the model
  // is still thinking (first token can take several seconds).
  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 12_000);

  const startedAt = Date.now();
  let answer = '';
  let model = '';

  try {
    send({ type: 'start', agent: agentId, room: req.claims.room, remaining: budget.remaining });
    for await (const event of runAgentStream({
      agentId,
      signal: controller.signal,
      context: {
        language,
        entry,
        source,
        problem,
        runs: Array.isArray(runs) ? runs.slice(0, 5) : [],
        message,
        hintLevel: Math.min(4, Math.max(1, Number(hintLevel) || 1)),
        role: req.claims.role,
      },
    })) {
      if (event.type === 'delta') answer += event.text || '';
      if (event.type === 'meta' && event.model) model = event.model;
      send(event);
    }
  } catch (error) {
    const message2 = error instanceof AiError ? error.message : 'The agent failed to respond.';
    send({ type: 'error', message: message2, code: error.code || 'ai_error' });
  } finally {
    clearInterval(heartbeat);
    res.end();
    if (answer) {
      // Fire-and-forget audit trail.
      recordConversation({
        roomCode: req.claims.room,
        userId: req.claims.userId,
        agent: agentId,
        model,
        prompt: message || '(review current file)',
        response: answer,
        latencyMs: Date.now() - startedAt,
        usage: null,
        offline: !isConfigured(),
      });
    }
  }
});

// ── Non-streaming single turn (used by the rubric autofill + tests) ─────────
aiRouter.post('/complete', requireToken(), async (req, res, next) => {
  const { agent: agentId = 'reviewer', language = 'python', entry = '', source = '', problem = null, runs = [], message = '' } = req.body || {};
  const budget = consumeBudget(req.claims.room);
  if (!budget.ok) {
    return res.status(429).json({ error: 'ai_budget', message: 'Hourly AI budget for this room is exhausted.' });
  }
  try {
    const { runAgent } = await import('./agents.js');
    const result = await runAgent({
      agentId,
      context: { language, entry, source, problem, runs, message, hintLevel: 1, role: req.claims.role },
    });
    return res.json({ ...result, remaining: budget.remaining });
  } catch (error) {
    return next(error);
  }
});

// ── Text to speech ──────────────────────────────────────────────────────────
aiRouter.post('/tts', requireToken(), async (req, res, next) => {
  const { text = '', voice, format = 'wav' } = req.body || {};
  if (typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'empty_text', message: 'Nothing to speak.' });
  }
  if (text.length > 3000) {
    return res.status(413).json({ error: 'too_long', message: 'Keep narration under 3000 characters per request.' });
  }

  const budget = consumeBudget(req.claims.room);
  if (!budget.ok) {
    return res.status(429).json({ error: 'ai_budget', message: 'Hourly AI budget for this room is exhausted.' });
  }

  try {
    const { bytes, sampleRate } = await speak({ text, voice });
    res.set({
      'content-type': format === 'pcm' ? 'audio/L16' : 'audio/wav',
      'cache-control': 'no-store',
      'x-sample-rate': String(sampleRate),
      'x-audio-format': format === 'pcm' ? 'pcm-s16le' : 'wav',
    });
    if (format === 'pcm') {
      return res.send(bytes);
    }
    // Wrap raw mono s16le PCM in a WAV container so <audio> can play it.
    return res.send(wrapWav(bytes, sampleRate));
  } catch (error) {
    if (error instanceof AiError && error.code === 'ai_unconfigured') {
      return res.status(503).json({
        error: 'ai_unconfigured',
        message: 'Text-to-speech needs OPENROUTER_API_KEY. The browser fallback voice will be used instead.',
      });
    }
    return next(error);
  }
});

// ── Speech to text ──────────────────────────────────────────────────────────
// Accepts a raw audio body (audio/webm from MediaRecorder) and forwards it to the
// provider's transcription endpoint as multipart form data.
aiRouter.post(
  '/transcribe',
  requireToken(),
  express.raw({ type: ['audio/*', 'video/webm', 'application/octet-stream'], limit: '25mb' }),
  async (req, res, next) => {
    if (!isConfigured()) {
      return res.status(503).json({ error: 'ai_unconfigured', message: 'Transcription needs OPENROUTER_API_KEY.' });
    }
    if (!req.body || req.body.length === 0) {
      return res.status(400).json({ error: 'empty_audio', message: 'No audio was uploaded.' });
    }
    const budget = consumeBudget(req.claims.room);
    if (!budget.ok) {
      return res.status(429).json({ error: 'ai_budget', message: 'Hourly AI budget for this room is exhausted.' });
    }

    try {
      const form = new FormData();
      const blob = new Blob([req.body], { type: req.get('content-type') || 'audio/webm' });
      form.append('file', blob, 'speech.webm');
      form.append('model', config.ai.transcribeModel);
      form.append('response_format', 'json');

      const response = await fetch(`${config.ai.baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${config.ai.openrouterKey}` },
        body: form,
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new AiError(`Transcription failed (${response.status}). ${detail.slice(0, 200)}`, {
          status: 502,
          code: 'transcribe_failed',
        });
      }
      const data = await response.json();
      return res.json({ text: (data.text || '').trim(), model: config.ai.transcribeModel });
    } catch (error) {
      return next(error);
    }
  },
);

// ── Local error mapping ─────────────────────────────────────────────────────
aiRouter.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof AiError) {
    return res.status(error.status || 502).json({ error: error.code, message: error.message });
  }
  console.error('[ai] unhandled', error);
  return res.status(500).json({ error: 'ai_internal', message: 'The AI service hit an unexpected error.' });
});

// ── Feedback on an agent answer ────────────────────────────────────────────
aiRouter.post('/feedback', requireToken(), async (req, res) => {
  const { conversationId, rating, note = '' } = req.body || {};
  if (!conversationId) {
    return res.status(400).json({ error: 'missing_conversation', message: 'conversationId is required.' });
  }
  const ok = await recordFeedback({
    conversationId,
    roomCode: req.claims.room,
    userId: req.claims.userId,
    rating: Number(rating) === -1 ? -1 : 1,
    note,
  });
  if (!ok) {
    return res.status(202).json({ saved: false, message: 'Feedback acknowledged; persistence is unavailable.' });
  }
  return res.json({ saved: true });
});

// ── Persist a dictation transcript (audio never leaves the request) ────────
aiRouter.post('/transcript', requireToken(), async (req, res) => {
  const { transcript = '', durationMs = 0, language = 'en', kind = 'dictation', provider = 'web-speech' } = req.body || {};
  const ok = await recordSpeech({
    roomCode: req.claims.room,
    userId: req.claims.userId,
    kind,
    transcript,
    durationMs,
    language,
    provider,
  });
  return res.json({ saved: ok, persistence: aiPersistenceEnabled });
});

// ── WAV container helper ────────────────────────────────────────────────────
export function wrapWav(pcm, sampleRate = 24_000, channels = 1, bitDepth = 16) {
  const data = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm);
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitDepth) / 8;
  const blockAlign = (channels * bitDepth) / 8;

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // format = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);

  return Buffer.concat([header, data]);
}

export default aiRouter;
