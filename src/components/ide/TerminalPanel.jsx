'use client';

// Shared terminal: stdin editor + run output with timing/memory metadata.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@/lib/motion';
import {
  ChevronDown,
  CircleSlash,
  Clock,
  Cpu,
  Eraser,
  Loader2,
  Play,
  TerminalSquare,
  X,
} from 'lucide-react';
import { formatBytes, formatDuration } from '@/lib/utils';

const ENGINE_LABEL = {
  judge0: 'Judge0',
  piston: 'Piston',
  local: 'Local',
  none: 'unavailable',
};

export function TerminalPanel({
  open,
  onClose,
  onRun,
  running,
  result,
  history = [],
  language,
  executable = true,
  stdin,
  onStdinChange,
  onClear,
  sandboxMode = false,
}) {
  const [tab, setTab] = useState('output');
  const [collapse, setCollapse] = useState(false);
  const scrollRef = useRef(null);
  const stdinRef = useRef(null);

  const active = result || history[0] || null;

  useEffect(() => {
    if (open) setCollapse(false);
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [active, running]);

  const statusChip = useMemo(() => {
    if (running) return { label: 'running', className: 'text-amber border-amber/40 bg-amber/10' };
    if (!active) return { label: 'idle', className: 'text-muted border-hairline bg-[rgb(var(--bg-elevated))]' };
    if (active.stderr && !active.stdout) return { label: `exit ${active.exitCode ?? 1}`, className: 'text-danger border-danger/40 bg-danger/10' };
    if (active.exitCode === 0) return { label: 'exit 0', className: 'text-success border-success/40 bg-success/10' };
    return { label: `exit ${active.exitCode ?? 1}`, className: 'text-danger border-danger/40 bg-danger/10' };
  }, [active, running]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.section
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: collapse ? 40 : 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="relative shrink-0 overflow-hidden border-t border-hairline/80 bg-[rgb(var(--bg-panel)/0.96)]"
          aria-label="Execution terminal"
        >
          <header className="flex h-10 items-center gap-2 border-b border-hairline/60 px-3">
            <TerminalSquare className="h-3.5 w-3.5 text-spark" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Terminal</span>

            <div className="ml-2 flex items-center gap-0.5">
              {['output', 'stdin', 'history'].map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setTab(item);
                    setCollapse(false);
                  }}
                  className={`rounded-md px-2 py-1 text-[10.5px] font-medium capitalize transition ${
                    tab === item ? 'bg-[rgb(var(--accent)/0.14)] text-spark' : 'text-muted hover:text-ink'
                  }`}
                >
                  {item}
                  {item === 'history' && history.length ? ` (${history.length})` : ''}
                </button>
              ))}
            </div>

            <span className={`ml-2 rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${statusChip.className}`}>
              {running ? <Loader2 className="mr-1 inline h-2.5 w-2.5 animate-spin" /> : null}
              {statusChip.label}
            </span>

            <div className="ml-auto flex items-center gap-1">
              {active ? (
                <>
                  <span className="hidden items-center gap-1 rounded border border-hairline px-1.5 py-0.5 font-mono text-[9.5px] text-muted sm:inline-flex">
                    <Clock className="h-2.5 w-2.5" /> {active.timeMs ?? 0} ms
                  </span>
                  <span className="hidden items-center gap-1 rounded border border-hairline px-1.5 py-0.5 font-mono text-[9.5px] text-muted md:inline-flex">
                    <Cpu className="h-2.5 w-2.5" /> {active.memoryKb ? formatBytes(active.memoryKb * 1024) : '—'}
                  </span>
                  <span className="hidden rounded border border-hairline px-1.5 py-0.5 font-mono text-[9.5px] text-muted lg:inline">
                    {ENGINE_LABEL[active.engine] || active.engine}
                  </span>
                </>
              ) : null}

              <button
                type="button"
                onClick={onRun}
                disabled={running || !executable}
                className="ml-1 inline-flex items-center gap-1 rounded-md border border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.12)] px-2 py-1 text-[10.5px] font-semibold text-spark transition hover:bg-[rgb(var(--accent)/0.2)] disabled:opacity-40"
                title="Run code (⌘/Ctrl + Enter)"
              >
                {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                Run
              </button>
              <button
                type="button"
                onClick={() => {
                  onClear?.();
                  setCollapse(false);
                }}
                className="rounded-md p-1 text-muted transition hover:bg-white/5 hover:text-ink"
                title="Clear output"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCollapse((v) => !v)}
                className="rounded-md p-1 text-muted transition hover:bg-white/5 hover:text-ink"
                title={collapse ? 'Expand' : 'Collapse'}
              >
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${collapse ? 'rotate-180' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-1 text-muted transition hover:bg-white/5 hover:text-ink"
                title="Close terminal"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </header>

          {!collapse ? (
            <div className="grid max-h-[38vh] grid-cols-1 lg:grid-cols-[1.6fr_1fr]">
              <div ref={scrollRef} className="max-h-[34vh] min-h-[130px] overflow-auto px-3.5 py-3 font-mono text-[11.5px] leading-relaxed">
                {tab === 'output' ? (
                  running ? (
                    <p className="text-muted">
                      <span className="text-spark">▍</span> running {language}…
                    </p>
                  ) : !active ? (
                    <div className="flex items-center gap-2 text-muted">
                      <CircleSlash className="h-3.5 w-3.5" />
                      Press <span className="kbd">⌘/Ctrl</span> + <span className="kbd">Enter</span> to run your code.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {active.compileOutput ? (
                        <pre className="whitespace-pre-wrap text-amber">{active.compileOutput}</pre>
                      ) : null}
                      {active.stdout ? (
                        <pre className="whitespace-pre-wrap text-[#7ee787]">{active.stdout}</pre>
                      ) : null}
                      {active.stderr ? (
                        <pre className="whitespace-pre-wrap text-[#ff8080]">{active.stderr}</pre>
                      ) : null}
                      {!active.stdout && !active.stderr && !active.compileOutput ? (
                        <p className="text-muted">(no output)</p>
                      ) : null}
                      <p className="border-t border-hairline/40 pt-1.5 text-[9.5px] text-muted">
                        finished in {active.timeMs ?? 0} ms · {ENGINE_LABEL[active.engine] || active.engine}
                        {active.requestedBy ? ` · ${active.requestedBy}` : ''}
                      </p>
                    </div>
                  )
                ) : null}

                {tab === 'stdin' ? (
                  <div className="h-full">
                    <p className="mb-1.5 text-[10px] text-muted">
                      Standard input is piped verbatim to your program ({formatDuration(0)} — no limit beyond 64 KB).
                    </p>
                    <textarea
                      ref={stdinRef}
                      value={stdin}
                      onChange={(e) => onStdinChange?.(e.target.value)}
                      spellCheck={false}
                      className="h-[22vh] w-full resize-none rounded-md border border-hairline bg-[rgb(var(--bg-base)/0.7)] p-2 font-mono text-[11.5px] text-ink outline-none focus:border-[rgb(var(--accent)/0.5)]"
                      placeholder="Paste your test input here…"
                    />
                  </div>
                ) : null}

                {tab === 'history' ? (
                  <div className="space-y-2">
                    {history.length === 0 ? (
                      <p className="text-muted">No runs yet in this session.</p>
                    ) : (
                      history.map((run, index) => (
                        <div key={`${run.ranAt}-${index}`} className="rounded-md border border-hairline/60 p-2">
                          <p className="flex items-center gap-2 text-[9.5px] text-muted">
                            <span className={run.exitCode === 0 ? 'text-success' : 'text-danger'}>
                              exit {run.exitCode}
                            </span>
                            <span>{new Date(run.ranAt).toLocaleTimeString()}</span>
                            <span>{run.timeMs} ms</span>
                            <span className="uppercase">{run.language}</span>
                          </p>
                          <pre className="mt-1 line-clamp-4 whitespace-pre-wrap text-[10.5px] text-ink/80">
                            {(run.stdout || run.stderr || '(no output)').slice(0, 600)}
                          </pre>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}
              </div>

              <aside className="hidden max-h-[34vh] overflow-auto border-l border-hairline/60 p-3 lg:block">
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted">Session</p>
                <dl className="mt-2 space-y-1.5 text-[10.5px]">
                  {[
                    ['language', language],
                    ['engine', active ? ENGINE_LABEL[active.engine] || active.engine : '—'],
                    ['exit', active?.exitCode ?? '—'],
                    ['time', active ? `${active.timeMs ?? 0} ms` : '—'],
                    ['memory', active?.memoryKb ? formatBytes(active.memoryKb * 1024) : '—'],
                    ['runs', history.length],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-2">
                      <dt className="text-muted">{label}</dt>
                      <dd className="truncate font-mono text-ink/85">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 rounded-md border border-hairline/60 bg-[rgb(var(--bg-base)/0.5)] p-2 text-[9.5px] leading-relaxed text-muted">
                  {sandboxMode
                    ? 'Sandbox mode: execution is local to this browser session only.'
                    : 'Execution is sandboxed. Every run is written to the room history for the interviewer.'}
                </p>
              </aside>
            </div>
          ) : null}
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}

export default TerminalPanel;
