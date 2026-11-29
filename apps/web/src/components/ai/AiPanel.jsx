'use client';

// ─────────────────────────────────────────────────────────────────────────────
// AiPanel — the agent console docked in the interview room.
//
// One conversation per agent, kept in memory for the session. Responses stream
// token-by-token; every turn is cancellable. When no provider key is configured
// the server answers from the static analyser and the UI says so plainly rather
// than hiding behind a spinner.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUp,
  Bug,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Wand2,
} from 'lucide-react';
import { AGENT_META, AGENT_ORDER, fetchAiStatus, streamAgent } from '@/lib/ai';
import { MarkdownLite } from '@/components/ai/MarkdownLite';
import { cn } from '@/lib/utils';

const ICONS = {
  interviewer: MessageSquare,
  reviewer: Shield,
  coach: Bug,
  architect: Activity,
};

const TONE = {
  spark: 'text-spark border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.12)]',
  danger: 'text-danger border-danger/40 bg-danger/10',
  amber: 'text-amber border-amber/40 bg-amber/10',
  violet: 'text-violet border-[rgb(123_44_191/0.45)] bg-[rgb(123_44_191/0.15)]',
};

const SUGGESTIONS = {
  interviewer: ['I’m stuck — where do I start?', 'Is my approach correct?', 'What should I clarify first?'],
  reviewer: ['Review this file', 'What would fail a hidden test?', 'Any off-by-one risks?'],
  coach: ['Why is my output wrong?', 'Explain this error', 'It works locally but times out'],
  architect: ['What is the time complexity?', 'Can this be O(n)?', 'What breaks at 10^6 inputs?'],
};

export function AiPanel({
  language = 'python',
  entry = '',
  getSource,
  problem = null,
  runs = [],
  hintLevel = 1,
  seedPrompt = null,
  onConsumeSeed,
  onAnswer,
  className = '',
}) {
  const [agent, setAgent] = useState('interviewer');
  const [threads, setThreads] = useState({});
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState({ configured: null, offlineMode: null });
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  const messages = useMemo(() => threads[agent] || [], [threads, agent]);
  const meta = AGENT_META[agent];

  useEffect(() => {
    const controller = new AbortController();
    fetchAiStatus({ signal: controller.signal })
      .then((data) => setStatus({ configured: data.configured, offlineMode: data.offlineMode }))
      .catch(() => setStatus({ configured: false, offlineMode: true }));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, streaming]);

  const notifyAnswer = useRef(onAnswer);
  notifyAnswer.current = onAnswer;

  const pushMessage = useCallback((agentId, message) => {
    setThreads((prev) => ({ ...prev, [agentId]: [...(prev[agentId] || []), message] }));
  }, []);

  const patchLast = useCallback((agentId, patch) => {
    setThreads((prev) => {
      const list = prev[agentId] || [];
      if (!list.length) return prev;
      const next = [...list];
      next[next.length - 1] = { ...next[next.length - 1], ...patch };
      return { ...prev, [agentId]: next };
    });
  }, []);

  const send = useCallback(
    async (text, { agentId = agent } = {}) => {
      const message = String(text ?? draft).trim();
      if (streaming) return;
      if (!message && agentId === 'interviewer') return;

      setError('');
      setDraft('');
      pushMessage(agentId, { id: `u-${Date.now()}`, role: 'user', text: message || '(review the current file)' });
      pushMessage(agentId, { id: `a-${Date.now()}`, role: 'assistant', text: '', pending: true });

      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);

      const source = typeof getSource === 'function' ? getSource() : '';
      let received = '';

      try {
        await streamAgent({
          agent: agentId,
          signal: controller.signal,
          payload: {
            language,
            entry,
            source,
            problem,
            runs: (runs || []).slice(0, 3),
            message,
            hintLevel,
          },
          onMeta: (event) => {
            if (event.offline) patchLast(agentId, { offline: true });
            if (event.model) patchLast(agentId, { model: event.model });
          },
          onDelta: (chunk) => {
            received += chunk;
            patchLast(agentId, { text: received, pending: false });
          },
        });
        patchLast(agentId, { pending: false, text: received || '_No answer was returned._' });
        if (received) notifyAnswer.current?.(received);
      } catch (err) {
        if (err.name === 'AbortError') {
          patchLast(agentId, { pending: false, text: received || '_Cancelled._', cancelled: true });
        } else {
          setError(err.message);
          patchLast(agentId, { pending: false, text: received || '', failed: true });
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [agent, draft, streaming, language, entry, getSource, problem, runs, hintLevel, pushMessage, patchLast],
  );

  // External triggers (e.g. "Ask the coach" after a failed run).
  useEffect(() => {
    if (!seedPrompt) return;
    if (seedPrompt.agent) setAgent(seedPrompt.agent);
    send(seedPrompt.message || '', { agentId: seedPrompt.agent || agent });
    onConsumeSeed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedPrompt]);

  const stop = () => abortRef.current?.abort();

  const clearThread = () => {
    setThreads((prev) => ({ ...prev, [agent]: [] }));
    setError('');
  };

  const busy = streaming;

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      {/* agent switcher */}
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-hairline/60 px-1.5 py-1.5">
        {AGENT_ORDER.map((id) => {
          const Icon = ICONS[id];
          const active = agent === id;
          const count = (threads[id] || []).length;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setAgent(id)}
              className={cn(
                'group relative flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-1 text-[9.5px] font-medium transition',
                active ? TONE[AGENT_META[id].accent] : 'border-transparent text-muted hover:bg-white/5 hover:text-ink',
              )}
              title={AGENT_META[id].blurb}
            >
              <Icon className="h-3 w-3" />
              {AGENT_META[id].label}
              {count ? (
                <span className="rounded bg-black/25 px-1 text-[8px] leading-4">{Math.ceil(count / 2)}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {status.offlineMode ? (
        <p className="flex shrink-0 items-center gap-1.5 border-b border-amber/25 bg-amber/10 px-2.5 py-1 text-[8.5px] text-amber">
          <AlertTriangle className="h-2.5 w-2.5" />
          Offline analysis — add OPENROUTER_API_KEY for model-backed answers.
        </p>
      ) : null}

      {/* thread */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <span className={cn('flex h-9 w-9 items-center justify-center rounded-full border', TONE[meta.accent])}>
              {(() => {
                const Icon = ICONS[agent];
                return <Icon className="h-4 w-4" />;
              })()}
            </span>
            <div>
              <p className="text-[11px] font-semibold text-ink">{meta.label}</p>
              <p className="mt-0.5 max-w-[210px] text-[9.5px] leading-relaxed text-muted">{meta.blurb}</p>
            </div>
            <div className="mt-1 flex flex-col items-stretch gap-1">
              {SUGGESTIONS[agent].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => send(suggestion)}
                  className="rounded-md border border-hairline bg-[rgb(var(--bg-base)/0.45)] px-2 py-1 text-[9.5px] text-muted transition hover:border-[rgb(var(--accent)/0.35)] hover:text-ink"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={cn('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div
                className={cn(
                  'max-w-[92%] rounded-lg px-2.5 py-1.5 text-[10.5px] leading-relaxed',
                  message.role === 'user'
                    ? 'bg-[rgb(var(--accent)/0.14)] text-ink'
                    : 'border border-hairline/70 bg-[rgb(var(--bg-base)/0.5)] text-ink/90',
                )}
              >
                {message.role === 'assistant' ? (
                  message.pending ? (
                    <span className="flex items-center gap-1.5 text-muted">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      thinking…
                    </span>
                  ) : message.failed ? (
                    <span className="text-danger">The agent could not answer. {error}</span>
                  ) : (
                    <MarkdownLite text={message.text} />
                  )
                ) : (
                  message.text
                )}
                {message.role === 'assistant' && message.offline && !message.pending ? (
                  <p className="mt-1.5 flex items-center gap-1 border-t border-hairline/50 pt-1 text-[8px] text-amber">
                    <Sparkles className="h-2 w-2" /> local static analysis
                  </p>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      {/* composer */}
      <div className="shrink-0 border-t border-hairline/60 p-1.5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          className="flex items-end gap-1.5"
        >
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder={meta.placeholder}
            className="max-h-24 min-h-[32px] flex-1 resize-none rounded-lg border border-hairline bg-[rgb(var(--bg-base)/0.6)] px-2 py-1.5 text-[10.5px] leading-relaxed text-ink outline-none transition focus:border-[rgb(var(--accent)/0.5)]"
            aria-label="Message the agent"
          />
          {busy ? (
            <button
              type="button"
              onClick={stop}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-danger/40 bg-danger/10 text-danger"
              aria-label="Stop generating"
            >
              <Square className="h-3 w-3" />
            </button>
          ) : (
            <button
              type="submit"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[rgb(var(--accent))] text-[#04140f] transition hover:brightness-110 disabled:opacity-40"
              disabled={!draft.trim()}
              aria-label="Send"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          )}
        </form>
        <div className="mt-1 flex items-center justify-between px-0.5 text-[8px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Wand2 className="h-2 w-2" />
            {status.configured === false ? 'static analyser' : 'model-backed'}
            {status.configured ? <CheckCircle2 className="h-2 w-2 text-success" /> : null}
          </span>
          <div className="flex items-center gap-2">
            <span>hint L{hintLevel}</span>
            {messages.length ? (
              <button
                type="button"
                onClick={clearThread}
                className="inline-flex items-center gap-0.5 transition hover:text-danger"
              >
                <Trash2 className="h-2 w-2" /> clear
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AiPanel;
