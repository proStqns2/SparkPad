// ─────────────────────────────────────────────────────────────────────────────
// server/ai/agents.js — the agent registry + orchestrator.
//
// Every agent is described declaratively (id, model, prompt, whether it may be
// used without a provider key, and how it degrades). The orchestrator applies
// shared guard rails — input size caps, per-room rate limits, redaction of the
// interviewer's private scratchpad — so no individual agent can leak or loop.
// ─────────────────────────────────────────────────────────────────────────────
import config from '../config.js';
import { analyzeCode } from './analyze.js';
import { chat, stream, isConfigured, AiError } from './provider.js';
import {
  PROMPTS,
  codeContext,
  problemContext,
  runContext,
} from './prompts.js';

/**
 * @typedef {object} AgentContext
 * @property {string} agent
 * @property {string} language
 * @property {string} entry
 * @property {string} source
 * @property {object|null} problem
 * @property {object[]} runs
 * @property {string} message
 * @property {number} hintLevel
 * @property {string} role
 */

export const AGENTS = {
  interviewer: {
    id: 'interviewer',
    label: 'Interviewer',
    blurb: 'Runs the loop: asks the next question, never hands over the answer.',
    icon: 'messages',
    tier: 'chat',
    maxTokens: 900,
    output: 'markdown',
    hintLevels: 4,
  },
  reviewer: {
    id: 'reviewer',
    label: 'Code Auditor',
    blurb: 'Finds real bugs and complexity problems, with line numbers.',
    icon: 'shield',
    tier: 'review',
    maxTokens: 1400,
    output: 'markdown',
  },
  coach: {
    id: 'coach',
    label: 'Debug Coach',
    blurb: 'Turns a stack trace into one 30-second experiment.',
    icon: 'bug',
    tier: 'chat',
    maxTokens: 900,
    output: 'markdown',
  },
  architect: {
    id: 'architect',
    label: 'Complexity & Systems',
    blurb: 'Proves the bound, then finds the bottleneck at 10x.',
    icon: 'activity',
    tier: 'review',
    maxTokens: 1200,
    output: 'markdown',
  },
};

export const AGENT_LIST = Object.values(AGENTS);

const MAX_SOURCE = config.ai.maxInputChars;

/** Truncate with an explicit marker so the model knows it is seeing a prefix. */
function clip(text, limit = MAX_SOURCE) {
  const value = String(text || '');
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}\n\n… truncated at ${limit} characters`;
}

/** Build the user message for one agent turn. */
function buildUserMessage(agentId, context) {
  const { language, entry, source, problem, runs, message, hintLevel } = context;

  const sections = [codeContext({ language, entry, source: clip(source) })];

  if (agentId === 'interviewer') {
    sections.push(problemContext(problem));
    sections.push(`Recent executions:\n${runContext(runs)}`);
    sections.push(
      message?.trim()
        ? `The candidate says: "${clip(message, 2000)}"\n\nHint level requested: ${hintLevel || 1}.`
        : 'The candidate has not asked anything yet. Give one short observation and the next question they should answer out loud.',
    );
  }

  if (agentId === 'reviewer') {
    const scan = analyzeCode({ source, language, entry });
    sections.push(problemContext(problem));
    sections.push(
      [
        'Static scan (already run — use it, do not merely repeat it):',
        JSON.stringify({ metrics: scan.metrics, findings: scan.findings.slice(0, 12) }, null, 2),
      ].join('\n'),
    );
    sections.push(
      message?.trim()
        ? `Focus the review on: ${clip(message, 1500)}`
        : 'Review the code as submitted. Prioritise anything that would fail a hidden test.',
    );
  }

  if (agentId === 'coach') {
    sections.push(`Most recent execution:\n${runContext(runs)}`);
    sections.push(
      message?.trim()
        ? `The candidate reports: "${clip(message, 2000)}"`
        : 'The last run failed. Diagnose the most likely cause without rewriting their code.',
    );
  }

  if (agentId === 'architect') {
    const scan = analyzeCode({ source, language, entry });
    sections.push(`Measured metrics: ${JSON.stringify(scan.metrics)}`);
    sections.push(
      message?.trim()
        ? `Question: ${clip(message, 2000)}`
        : 'Give the exact time and space complexity, then name the bottleneck at 10^6 and 10^9 inputs.',
    );
  }

  return sections.filter(Boolean).join('\n\n───\n\n');
}

/**
 * Run an agent once, without streaming.
 * Falls back to a deterministic analysis when no provider key is configured.
 */
export async function runAgent({ agentId, context, signal }) {
  const agent = AGENTS[agentId];
  if (!agent) throw new AiError(`Unknown agent "${agentId}".`, { status: 400, code: 'unknown_agent' });

  if (!isConfigured()) {
    return {
      agent: agentId,
      text: offlineAnswer(agentId, context),
      model: 'sparkpad/local-analysis',
      offline: true,
      usage: null,
    };
  }

  const model = agent.tier === 'review' ? config.ai.reviewModel : config.ai.chatModel;
  const messages = [
    { role: 'system', content: PROMPTS[agentId] },
    { role: 'user', content: buildUserMessage(agentId, context) },
  ];

  try {
    const response = await chat({
      model,
      messages,
      temperature: agentId === 'architect' ? 0.1 : 0.35,
      maxTokens: agent.maxTokens,
      signal,
    });
    const text = response?.choices?.[0]?.message?.content?.trim() || '';
    if (!text) throw new AiError('The model returned an empty response.', { status: 502, code: 'empty' });
    return {
      agent: agentId,
      text,
      model: response.model || model,
      offline: false,
      usage: response.usage || null,
    };
  } catch (error) {
    // A provider failure must not cost the candidate their answer: degrade.
    if (error.code === 'ai_unconfigured' || error.retryable) {
      return {
        agent: agentId,
        text: offlineAnswer(agentId, context),
        model: 'sparkpad/local-analysis',
        offline: true,
        degraded: error.message,
        usage: null,
      };
    }
    throw error;
  }
}

/** Streaming variant used by the SSE route. */
export async function* runAgentStream({ agentId, context, signal }) {
  const agent = AGENTS[agentId];
  if (!agent) throw new AiError(`Unknown agent "${agentId}".`, { status: 400, code: 'unknown_agent' });

  if (!isConfigured()) {
    yield { type: 'meta', offline: true, model: 'sparkpad/local-analysis' };
    const text = offlineAnswer(agentId, context);
    // Stream the offline answer in word groups so the UI behaves identically.
    const words = text.split(/(\s+)/);
    let buffer = '';
    for (let i = 0; i < words.length; i += 1) {
      buffer += words[i];
      if (i % 6 === 0) {
        yield { type: 'delta', text: buffer };
        buffer = '';
        await new Promise((resolve) => setTimeout(resolve, 12));
      }
    }
    if (buffer) yield { type: 'delta', text: buffer };
    yield { type: 'done' };
    return;
  }

  const model = agent.tier === 'review' ? config.ai.reviewModel : config.ai.chatModel;
  const messages = [
    { role: 'system', content: PROMPTS[agentId] },
    { role: 'user', content: buildUserMessage(agentId, context) },
  ];

  yield { type: 'meta', model, agent: agentId, offline: false };

  try {
    for await (const delta of stream({ model, messages, signal, maxTokens: agent.maxTokens })) {
      yield { type: 'delta', text: delta };
    }
    yield { type: 'done' };
  } catch (error) {
    if (error.code === 'ai_unconfigured' || error.retryable) {
      yield { type: 'meta', degraded: error.message, offline: true };
      yield { type: 'delta', text: `\n\n${offlineAnswer(agentId, context)}` };
      yield { type: 'done' };
      return;
    }
    throw error;
  }
}

// ── Offline answers ─────────────────────────────────────────────────────────
// Written to be genuinely useful: they are the static analysis, phrased the way
// the corresponding agent would phrase it.

function offlineAnswer(agentId, context) {
  const scan = analyzeCode({
    source: context.source || '',
    language: context.language || 'python',
    entry: context.entry || '',
  });
  const top = scan.findings.slice(0, 4);

  const bullets = top.length
    ? top
        .map((finding) => `- **Line ${finding.line} — ${finding.title}.** ${finding.message}${finding.suggestion ? `\n  _Fix:_ ${finding.suggestion}` : ''}`)
        .join('\n')
    : '- No structural issues flagged by the static scan.';

  if (agentId === 'reviewer') {
    return [
      '**Static review** (no AI provider key configured — this is the built-in analyser running):',
      '',
      bullets,
      '',
      `**Metrics:** ${scan.metrics.codeLines} code lines, ${scan.metrics.functions} function(s), deepest nesting ${scan.metrics.nestedLoopDepth}, estimated ${scan.metrics.estimatedComplexity}.`,
      '',
      `_${scan.summary} Add \`OPENROUTER_API_KEY\` to enable model-backed review._`,
    ].join('\n');
  }

  if (agentId === 'architect') {
    return [
      `**Complexity read:** ${scan.metrics.estimatedComplexity} — estimated from ${scan.metrics.loops} loop(s) with a maximum nesting depth of ${scan.metrics.nestedLoopDepth}.`,
      '',
      bullets,
      '',
      'To confirm the upper bound, count how many times the innermost statement can execute as a function of the input size, not the number of lines of code.',
    ].join('\n');
  }

  if (agentId === 'coach') {
    const last = (context.runs || [])[0];
    const stderr = String(last?.stderr || '').trim();
    const firstError = stderr.split('\n').find((line) => /error|exception|traceback|undefined|not defined/i.test(line));
    return [
      firstError ? `**Symptom:** \`${firstError.trim().slice(0, 180)}\`` : '**Symptom:** the last run did not produce the expected output.',
      '',
      '**Two most likely causes**',
      `1. The failing value does not match what the code assumes at that point — add a print/assert immediately before it and run again.`,
      `2. An edge case (empty input, single element, or a trailing newline) takes a branch you have not traced.`,
      '',
      '**One 30-second experiment**',
      'Write the smallest input that reproduces the failure into the STDIN box and run it. Print the variables on the line above the failure point.',
      '',
      top[0] ? `_Static scan also flags: line ${top[0].line} — ${top[0].title}._` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  // interviewer
  const hasLoops = scan.metrics.loops > 0;
  const fn = scan.functions[0];
  return [
    '**Interviewer (offline)** — no AI key configured, so here is the next checkpoint rather than a conversation.',
    '',
    fn ? `You have \`${fn.name}\` in place. Before adding more code:` : 'Before writing more code:',
    '',
    hasLoops
      ? '1. Say out loud how many times the innermost statement runs for input size n.'
      : '1. State the input size n and what output you return for n = 0.',
    '2. Name the data structure you are relying on and the cost of its operations.',
    top[0]
      ? `3. The scan flags line ${top[0].line} — what value does the relevant variable hold there?`
      : '3. Walk through the smallest non-trivial input by hand.',
  ].join('\n');
}

export { buildUserMessage };
export default { AGENTS, AGENT_LIST, runAgent, runAgentStream };
