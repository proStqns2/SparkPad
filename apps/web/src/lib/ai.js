'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/ai.js — browser client for the agent layer.
//
// streamAgent() consumes the SSE stream from POST /api/ai/chat and yields
// incremental text. Everything is cancellable: closing the panel aborts the
// fetch, which aborts the server request, which aborts the provider call.
// ─────────────────────────────────────────────────────────────────────────────
import { SERVER_URL, readToken } from './api';

const BASE = SERVER_URL || '';

export const AGENT_META = {
  interviewer: {
    id: 'interviewer',
    label: 'Interviewer',
    blurb: 'Next question, never the answer',
    accent: 'spark',
    placeholder: 'Ask for a nudge, or say you are stuck…',
  },
  reviewer: {
    id: 'reviewer',
    label: 'Code Auditor',
    blurb: 'Bugs + complexity with line numbers',
    accent: 'danger',
    placeholder: 'Ask what would fail a hidden test…',
  },
  coach: {
    id: 'coach',
    label: 'Debug Coach',
    blurb: 'One experiment at a time',
    accent: 'amber',
    placeholder: 'Paste the error or describe the symptom…',
  },
  architect: {
    id: 'architect',
    label: 'Complexity',
    blurb: 'Proves the bound, finds the bottleneck',
    accent: 'violet',
    placeholder: 'Ask about time/space complexity…',
  },
};

export const AGENT_ORDER = ['interviewer', 'reviewer', 'coach', 'architect'];

async function aiFetch(path, { method = 'GET', body, signal, headers = {} } = {}) {
  const token = readToken();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  return res;
}

/** Capability probe. Safe without a token. */
export async function fetchAiStatus({ signal } = {}) {
  const res = await aiFetch('/api/ai/status', { signal });
  if (!res.ok) throw new Error('Could not read AI status');
  return res.json();
}

/** Static analysis — no model, always works, no token needed. */
export async function analyzeSource({ source, language, entry, signal }) {
  const res = await aiFetch('/api/ai/analyze', {
    method: 'POST',
    body: { source, language, entry },
    signal,
  });
  if (!res.ok) throw new Error('Analysis failed');
  return res.json();
}

/**
 * Stream one agent turn.
 *
 * @param {object} args
 * @param {string} args.agent
 * @param {(chunk: string) => void} args.onDelta
 * @param {(meta: object) => void} [args.onMeta]
 * @param {AbortSignal} [args.signal]
 * @param {object} args.payload   { language, entry, source, problem, runs, message, hintLevel }
 * @returns {Promise<{text: string, aborted: boolean}>}
 */
export async function streamAgent({ agent, payload, onDelta, onMeta, signal }) {
  const res = await aiFetch('/api/ai/chat', {
    method: 'POST',
    body: { agent, ...payload },
    signal,
  });

  if (!res.ok) {
    let detail = `The agent is unavailable (${res.status}).`;
    try {
      const json = await res.json();
      detail = json.message || detail;
    } catch {
      /* non-JSON error body */
    }
    const error = new Error(detail);
    error.status = res.status;
    throw error;
  }
  if (!res.body) throw new Error('Streaming is not supported in this browser.');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary).trim();
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
        if (!frame || frame.startsWith(':')) continue;

        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw) continue;
          let event;
          try {
            event = JSON.parse(raw);
          } catch {
            continue;
          }
          if (event.type === 'delta' && event.text) {
            text += event.text;
            onDelta?.(event.text);
          } else if (event.type === 'meta' || event.type === 'start') {
            onMeta?.(event);
          } else if (event.type === 'error') {
            throw new Error(event.message || 'The agent failed.');
          }
        }
      }
    }
  } catch (error) {
    if (error.name === 'AbortError') return { text, aborted: true };
    throw error;
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* already closed */
    }
  }

  return { text, aborted: false };
}

/**
 * Synthesise speech through the server (returns a playable blob URL).
 * The caller is responsible for revoking the URL.
 */
export async function synthesizeSpeech({ text, voice, signal }) {
  const res = await aiFetch('/api/ai/tts', {
    method: 'POST',
    body: { text, voice, format: 'wav' },
    signal,
  });
  if (!res.ok) {
    let detail = 'Speech synthesis is unavailable.';
    try {
      const json = await res.json();
      detail = json.message || detail;
    } catch {
      /* ignore */
    }
    const error = new Error(detail);
    error.status = res.status;
    throw error;
  }
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), blob };
}

/** Transcribe a recorded audio blob. */
export async function transcribeAudio({ blob, signal }) {
  const token = readToken();
  const res = await fetch(`${BASE}/api/ai/transcribe`, {
    method: 'POST',
    headers: {
      'content-type': blob.type || 'audio/webm',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: blob,
    signal,
  });
  if (!res.ok) {
    let detail = 'Transcription is unavailable.';
    try {
      const json = await res.json();
      detail = json.message || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json();
}

const ai = { streamAgent, synthesizeSpeech, transcribeAudio, analyzeSource, fetchAiStatus, AGENT_META, AGENT_ORDER };

export default ai;
