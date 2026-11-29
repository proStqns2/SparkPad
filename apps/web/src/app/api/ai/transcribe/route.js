// POST /api/ai/transcribe — audio → text.
//
// The body is the raw recording (MediaRecorder sends audio/webm), not JSON, so
// this route reads an ArrayBuffer instead of parsing a body. Audio is forwarded
// to the provider and discarded: only the transcript is ever stored.
import { AiError, isConfigured } from '@sparkpad/ai';
import { config } from '@sparkpad/ai/config';
import { consumeBudget } from '@sparkpad/ai/budget';
import { jsonError, requireRoomToken } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Matches the engine's express.raw limit; also the point above which a
// dictation is a recording, not a note.
const MAX_BYTES = 25 * 1024 * 1024;

export async function POST(request) {
  const auth = requireRoomToken(request);
  if (auth.response) return auth.response;
  const { claims } = auth;

  if (!isConfigured()) {
    return jsonError(503, 'ai_unconfigured', 'Transcription needs OPENROUTER_API_KEY.');
  }

  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.length) return jsonError(400, 'empty_audio', 'No audio was uploaded.');
  if (bytes.length > MAX_BYTES) {
    return jsonError(413, 'too_large', 'That recording is over the 25 MB limit.');
  }

  const budget = consumeBudget(claims.room);
  if (!budget.ok) {
    return jsonError(429, 'ai_budget', 'Hourly AI budget for this room is exhausted.');
  }

  try {
    const contentType = request.headers.get('content-type') || 'audio/webm';
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: contentType }), 'speech.webm');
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
    return Response.json({ text: (data.text || '').trim(), model: config.ai.transcribeModel });
  } catch (error) {
    return jsonError(502, error?.code || 'transcribe_failed', error?.message || 'Transcription failed.');
  }
}
