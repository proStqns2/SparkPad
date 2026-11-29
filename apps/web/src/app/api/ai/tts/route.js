// POST /api/ai/tts — text → speech, returned as a WAV the browser can play.
//
// The provider streams raw little-endian PCM (24 kHz, mono, 16-bit). Browsers
// cannot play headerless PCM, so it is wrapped in a RIFF container here —
// the wrapper lives in the shared package so this route and the engine's cannot
// produce subtly different headers.
import { isConfigured, speak } from '@sparkpad/ai';
import { wrapWav } from '@sparkpad/ai/audio';
import { consumeBudget } from '@sparkpad/ai/budget';
import { config } from '@sparkpad/ai/config';
import { jsonError, readJson, requireRoomToken } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request) {
  const auth = requireRoomToken(request);
  if (auth.response) return auth.response;
  const { claims } = auth;

  const body = await readJson(request);
  if (body === null) return jsonError(400, 'invalid_body', 'The request body is not valid JSON.');

  const { text = '', voice, format = 'wav' } = body;
  if (typeof text !== 'string' || !text.trim()) {
    return jsonError(400, 'empty_text', 'Nothing to speak.');
  }
  if (text.length > 3000) {
    return jsonError(413, 'too_long', 'Keep narration under 3000 characters per request.');
  }

  // No key is a normal state, not an error: the client falls back to the
  // system voice, and says so instead of showing a configuration message.
  if (!isConfigured()) {
    return jsonError(
      503,
      'ai_unconfigured',
      'Text-to-speech needs OPENROUTER_API_KEY. The browser fallback voice will be used instead.',
    );
  }

  const budget = consumeBudget(claims.room);
  if (!budget.ok) {
    return jsonError(429, 'ai_budget', 'Hourly AI budget for this room is exhausted.');
  }

  try {
    const { bytes, sampleRate } = await speak({ text, voice });
    const payload = format === 'pcm' ? bytes : wrapWav(bytes, sampleRate || config.ai.ttsSampleRate);
    return new Response(payload, {
      headers: {
        'content-type': format === 'pcm' ? 'audio/L16' : 'audio/wav',
        'cache-control': 'no-store',
        'content-length': String(payload.length),
        'x-sample-rate': String(sampleRate || config.ai.ttsSampleRate),
        'x-audio-format': format === 'pcm' ? 'pcm-s16le' : 'wav',
      },
    });
  } catch (error) {
    if (error?.code === 'ai_unconfigured') {
      return jsonError(503, 'ai_unconfigured', 'Text-to-speech is not configured.');
    }
    return jsonError(error?.status || 502, error?.code || 'ai_error', error?.message || 'Speech synthesis failed.');
  }
}
