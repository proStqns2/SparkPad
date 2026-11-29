// POST /api/ai/chat — streaming SSE turn with one agent.
//
// Identical contract to the engine's route in packages/ai/src/http.js: the
// browser client (src/lib/ai.js) parses the same frames from either origin.
import { AGENTS, aiStatus, isConfigured, runAgentStream } from '@sparkpad/ai';
import { config } from '@sparkpad/ai/config';
import { consumeBudget } from '@sparkpad/ai/budget';
import { SSE_HEADERS, pumpAgentStream, sseFrame } from '@sparkpad/ai/sse';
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

  const {
    agent: agentId = 'interviewer',
    language = 'python',
    entry = '',
    source = '',
    problem = null,
    runs = [],
    message = '',
    hintLevel = 1,
  } = body;

  if (!AGENTS[agentId]) {
    return jsonError(400, 'unknown_agent', `No agent named "${agentId}".`);
  }
  if (typeof source !== 'string' || source.length > config.ai.maxInputChars * 4) {
    return jsonError(413, 'too_large', 'That file is too large to send to the model.');
  }

  const budget = consumeBudget(claims.room);
  if (!budget.ok) {
    const minutes = Math.max(1, Math.ceil((budget.resetAt - Date.now()) / 60000));
    return jsonError(
      429,
      'ai_budget',
      `This room has used its ${config.ai.maxRequestsPerHour} AI requests for the hour. Try again in ${minutes} min.`,
      { resetAt: budget.resetAt },
    );
  }

  const encoder = new TextEncoder();
  const controller = new AbortController();

  const stream = new ReadableStream({
    async start(streamController) {
      const write = (frame) => {
        try {
          streamController.enqueue(encoder.encode(frame));
        } catch {
          // The client already went away; the finally block below still runs.
        }
      };

      // First frame immediately: it commits the 200 and tells a buffering proxy
      // that this is a stream, so the first token is not held hostage.
      write(sseFrame({ type: 'start', agent: agentId, room: claims.room, remaining: budget.remaining }));

      try {
        await pumpAgentStream(
          runAgentStream({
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
              role: claims.role,
            },
          }),
          {
            write,
            signal: controller.signal,
            // End the stream ourselves before the platform kills it mid-token.
            budgetMs: config.ai.streamBudgetMs || 45_000,
          },
        );
      } finally {
        try {
          streamController.close();
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      // Browser aborted: stop spending tokens.
      controller.abort();
    },
  });

  return new Response(stream, {
    headers: {
      ...SSE_HEADERS,
      // Vercel's edge will otherwise buffer `text/event-stream` responses.
      'x-vercel-ai-streaming': '1',
      'x-ai-offline': String(!isConfigured()),
    },
  });
}
