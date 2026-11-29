'use client';

// ─────────────────────────────────────────────────────────────────────────────
// InterviewerPanel — the private pane. Hidden from candidates by the server
// (never serialised into their snapshot) and by Supabase RLS for the durable
// copy in `interview_evaluations`.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@/lib/motion';
import {
  Check,
  ClipboardList,
  Loader2,
  Lock,
  NotebookPen,
  Save,
  Send,
  Star,
} from 'lucide-react';
import { PROBLEMS } from '../../../shared/problems.mjs';
import { cn } from '@/lib/utils';

const DIMENSIONS = [
  { key: 'technicalScore', label: 'Technical depth', hint: 'Correctness, complexity, edge cases' },
  { key: 'problemSolvingScore', label: 'Problem solving', hint: 'Structure, hypotheses, recovery' },
  { key: 'communicationScore', label: 'Communication', hint: 'Clarity, collaboration, listening' },
];

const RECOMMENDATIONS = [
  { id: 'strong_hire', label: 'Strong hire', tone: 'text-spark border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.12)]' },
  { id: 'hire', label: 'Hire', tone: 'text-success border-success/40 bg-success/10' },
  { id: 'no_hire', label: 'No hire', tone: 'text-danger border-danger/40 bg-danger/10' },
  { id: 'strong_no_hire', label: 'Strong no', tone: 'text-danger border-danger/60 bg-danger/15' },
  { id: 'pending', label: 'Undecided', tone: 'text-muted border-hairline bg-[rgb(var(--bg-elevated)/0.7)]' },
];

const CODE_QUALITY = ['Readable names', 'Handles edge cases', 'Knows complexity', 'Tests as they go', 'Asks good questions'];

export function InterviewerPanel({
  scratchpad,
  onScratchpadChange,
  evaluation,
  onEvaluationChange,
  onPushProblem,
  language,
  activeProblem,
  saving = false,
}) {
  const [tab, setTab] = useState('rubric'); // rubric | scratchpad | problems
  const [localNotes, setLocalNotes] = useState(scratchpad || '');
  const [localEval, setLocalEval] = useState(evaluation || {});
  const saveTimer = useRef(null);
  const notesTimer = useRef(null);

  useEffect(() => {
    setLocalNotes(scratchpad || '');
  }, [scratchpad]);

  useEffect(() => {
    if (evaluation) setLocalEval(evaluation);
  }, [evaluation]);

  const patchEval = (patch) => {
    const next = { ...localEval, ...patch };
    setLocalEval(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => onEvaluationChange?.(next), 600);
  };

  const handleNotes = (value) => {
    setLocalNotes(value);
    clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(() => onScratchpadChange?.(value), 500);
  };

  const average = useMemo(() => {
    const values = DIMENSIONS.map((d) => Number(localEval[d.key]) || 0).filter((v) => v > 0);
    if (!values.length) return null;
    return (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1);
  }, [localEval]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-hairline/60 px-2 py-1.5">
        <span className="mr-1 inline-flex items-center gap-1 rounded bg-amber/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-amber">
          <Lock className="h-2 w-2" /> private
        </span>
        {[
          { id: 'rubric', label: 'Rubric', icon: ClipboardList },
          { id: 'scratchpad', label: 'Notes', icon: NotebookPen },
          { id: 'problems', label: 'Bank', icon: Send },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              'flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-medium transition',
              tab === item.id ? 'bg-[rgb(var(--accent)/0.12)] text-spark' : 'text-muted hover:text-ink',
            )}
          >
            <item.icon className="h-3 w-3" />
            {item.label}
          </button>
        ))}
        <span className="ml-auto inline-flex items-center gap-1 text-[8.5px] text-muted">
          {saving ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Save className="h-2.5 w-2.5" />}
          {saving ? 'saving' : 'autosaved'}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          {tab === 'rubric' ? (
            <motion.div
              key="rubric"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-2.5 p-2.5"
            >
              {DIMENSIONS.map((dimension) => {
                const value = Number(localEval[dimension.key]) || 0;
                return (
                  <div key={dimension.key}>
                    <div className="flex items-baseline justify-between">
                      <p className="text-[10.5px] font-medium text-ink">{dimension.label}</p>
                      <p className="font-mono text-[10px] text-muted">{value}/10</p>
                    </div>
                    <div className="mt-1 flex gap-0.5">
                      {Array.from({ length: 10 }).map((_, index) => {
                        const score = index + 1;
                        const active = score <= value;
                        return (
                          <button
                            key={score}
                            type="button"
                            onClick={() => patchEval({ [dimension.key]: score === value ? 0 : score })}
                            className={cn(
                              'h-4 flex-1 rounded-sm border transition',
                              active
                                ? 'border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.7)]'
                                : 'border-hairline/70 bg-[rgb(var(--bg-elevated)/0.5)] hover:border-[rgb(var(--accent)/0.35)]',
                            )}
                            aria-label={`${dimension.label}: ${score}`}
                          />
                        );
                      })}
                    </div>
                    <p className="mt-0.5 text-[8.5px] text-muted/80">{dimension.hint}</p>
                  </div>
                );
              })}

              <div>
                <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted">Signals</p>
                <div className="flex flex-wrap gap-1">
                  {CODE_QUALITY.map((signal) => {
                    const checked = Boolean(localEval.rubric?.[signal]);
                    return (
                      <button
                        key={signal}
                        type="button"
                        onClick={() =>
                          patchEval({
                            rubric: { ...(localEval.rubric || {}), [signal]: !checked },
                          })
                        }
                        className={cn(
                          'flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[8.5px] transition',
                          checked
                            ? 'border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.12)] text-spark'
                            : 'border-hairline text-muted hover:text-ink',
                        )}
                      >
                        {checked ? <Check className="h-2 w-2" /> : null}
                        {signal}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted">Recommendation</p>
                <div className="flex flex-wrap gap-1">
                  {RECOMMENDATIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => patchEval({ recommendation: option.id })}
                      className={cn(
                        'rounded-md border px-1.5 py-0.5 text-[8.5px] font-semibold transition',
                        localEval.recommendation === option.id ? option.tone : 'border-hairline text-muted hover:text-ink',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-hairline/60 bg-[rgb(var(--bg-base)/0.4)] px-2 py-1.5">
                <span className="text-[9px] uppercase tracking-wide text-muted">Average</span>
                <span className="flex items-center gap-1 font-mono text-[12px] font-semibold text-ink">
                  <Star className="h-3 w-3 text-amber" />
                  {average ?? '—'}
                </span>
              </div>

              <div>
                <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted">Private notes</p>
                <textarea
                  value={localEval.privateNotes || ''}
                  onChange={(e) => patchEval({ privateNotes: e.target.value })}
                  placeholder="Strengths, gaps, follow-ups for the debrief…"
                  className="h-20 w-full resize-none rounded-md border border-hairline bg-[rgb(var(--bg-base)/0.6)] p-2 text-[10px] leading-relaxed text-ink outline-none focus:border-[rgb(var(--accent)/0.5)]"
                />
              </div>
            </motion.div>
          ) : null}

          {tab === 'scratchpad' ? (
            <motion.div
              key="scratchpad"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex h-full flex-col p-2.5"
            >
              <p className="mb-1.5 text-[9px] text-muted">
                Free-form notes for you only. Never sent to the candidate&apos;s client.
              </p>
              <textarea
                value={localNotes}
                onChange={(e) => handleNotes(e.target.value)}
                placeholder={`Approach notes\n\n- Clarifying questions asked:\n- Complexity discussion:\n- Follow-up ideas:`}
                className="min-h-[180px] flex-1 resize-none rounded-md border border-hairline bg-[rgb(var(--bg-base)/0.6)] p-2 font-mono text-[10.5px] leading-relaxed text-ink outline-none focus:border-[rgb(var(--accent)/0.5)]"
              />
            </motion.div>
          ) : null}

          {tab === 'problems' ? (
            <motion.div
              key="problems"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-1 p-2"
            >
              <p className="px-1 pb-1 text-[9px] text-muted">
                Push into the live workspace as <span className="font-mono text-ink">{language}</span>.
              </p>
              {PROBLEMS.map((problem) => (
                <div
                  key={problem.id}
                  className="group rounded-md border border-hairline/60 bg-[rgb(var(--bg-base)/0.35)] p-1.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <p className="truncate text-[10px] font-medium text-ink">{problem.title}</p>
                    <span
                      className={cn(
                        'shrink-0 text-[8px] font-bold uppercase',
                        problem.difficulty === 'Easy'
                          ? 'text-success'
                          : problem.difficulty === 'Medium'
                            ? 'text-amber'
                            : 'text-danger',
                      )}
                    >
                      {problem.difficulty}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="truncate text-[8.5px] text-muted">{problem.tags.join(' · ')}</span>
                    <button
                      type="button"
                      onClick={() => onPushProblem?.(problem.id, language)}
                      disabled={activeProblem?.id === problem.id}
                      className={cn(
                        'shrink-0 rounded px-1.5 py-0.5 text-[8.5px] font-semibold transition',
                        activeProblem?.id === problem.id
                          ? 'bg-[rgb(var(--bg-elevated))] text-muted'
                          : 'bg-[rgb(var(--accent)/0.15)] text-spark hover:bg-[rgb(var(--accent)/0.25)]',
                      )}
                    >
                      {activeProblem?.id === problem.id ? 'active' : 'push'}
                    </button>
                  </div>
                </div>
              ))}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default InterviewerPanel;
