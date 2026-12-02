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
  Search,
  Send,
  Star,
  Unlock,
} from 'lucide-react';
import { RUBRIC_DIMENSIONS, SIGNALS, RECOMMENDATIONS, weightedScore, summarizeEvaluation } from 'sparkpad-shared/rubric';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

const VERDICT_TONES = {
  strong_hire: 'text-spark border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.12)]',
  hire: 'text-success border-success/40 bg-success/10',
  lean_hire: 'text-success border-success/30 bg-success/5',
  lean_no_hire: 'text-danger border-danger/30 bg-danger/5',
  no_hire: 'text-danger border-danger/40 bg-danger/10',
  strong_no_hire: 'text-danger border-danger/60 bg-danger/15',
  pending: 'text-muted border-hairline bg-[rgb(var(--bg-elevated)/0.7)]',
};

export function InterviewerPanel({
  scratchpad,
  onScratchpadChange,
  evaluation,
  onEvaluationChange,
  onPushProblem,
  onRevealHint,
  candidateCanEdit = true,
  onCandidateEditChange,
  language,
  activeProblem,
  saving = false,
}) {
  const [tab, setTab] = useState('rubric'); // rubric | scratchpad | problems
  const [bankSearch, setBankSearch] = useState('');
  const [problemBank, setProblemBank] = useState([]);
  const [solutionData, setSolutionData] = useState(null);
  const [solutionLanguage, setSolutionLanguage] = useState('');
  const [solutionLoading, setSolutionLoading] = useState(false);
  const [solutionError, setSolutionError] = useState('');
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

  useEffect(() => {
    let cancelled = false;
    api
      .problems()
      .then((payload) => {
        const items = Array.isArray(payload) ? payload : payload?.items;
        if (!cancelled) setProblemBank(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (!cancelled) setProblemBank([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setSolutionData(null);
    setSolutionLanguage('');
    setSolutionError('');
  }, [activeProblem?.id]);

  const loadSolution = async () => {
    if (!activeProblem?.id || solutionLoading) return;
    setSolutionLoading(true);
    setSolutionError('');
    try {
      const result = await api.problemSolution(activeProblem.id);
      setSolutionData(result);
      const available = Object.keys(result?.solution || {}).filter((key) => !['approach', 'complexity'].includes(key));
      setSolutionLanguage(available.includes(language) ? language : available[0] || '');
    } catch (error) {
      setSolutionError(error.message || 'Could not load the private reference solution.');
    } finally {
      setSolutionLoading(false);
    }
  };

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

  const score = useMemo(() => weightedScore(localEval), [localEval]);
  const summary = useMemo(() => summarizeEvaluation(localEval), [localEval]);
  const scored = score > 0;
  const filteredProblems = useMemo(() => {
    const term = bankSearch.trim().toLowerCase();
    if (!term) return problemBank;
    return problemBank.filter((problem) =>
      [problem.title, problem.difficulty, ...(problem.tags || [])].join(' ').toLowerCase().includes(term),
    );
  }, [problemBank, bankSearch]);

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
        <button
          type="button"
          onClick={() => onCandidateEditChange?.(!candidateCanEdit)}
          aria-label={candidateCanEdit ? 'Pause candidate editing' : 'Resume candidate editing'}
          aria-pressed={!candidateCanEdit}
          title={candidateCanEdit ? 'Pause candidate editing' : 'Resume candidate editing'}
          className={cn(
            'ml-auto inline-flex h-6 w-6 items-center justify-center rounded-md transition hover:bg-white/[0.05]',
            candidateCanEdit ? 'text-muted hover:text-amber' : 'text-amber',
          )}
        >
          {candidateCanEdit ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
        </button>
        <span className="inline-flex items-center gap-1 text-[8.5px] text-muted">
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
              {RUBRIC_DIMENSIONS.map((dimension) => {
                const value = Number(localEval[dimension.id]) || 0;
                return (
                  <div key={dimension.id}>
                    <div className="flex items-baseline justify-between">
                      <p className="text-[10.5px] font-medium text-ink">{dimension.label}</p>
                      <p className="font-mono text-[10px] text-muted">{value}/10</p>
                    </div>
                    <div className="mt-1 flex gap-0.5">
                      {Array.from({ length: 10 }).map((_, index) => {
                        const rating = index + 1;
                        const active = rating <= value;
                        const anchor = dimension.anchors.reduce((best, candidate) =>
                          Math.abs(candidate.score - rating) < Math.abs(best.score - rating) ? candidate : best,
                        dimension.anchors[0]);
                        return (
                          <button
                            key={rating}
                            type="button"
                            onClick={() => patchEval({ [dimension.id]: rating === value ? 0 : rating })}
                            className={cn(
                              'h-4 flex-1 rounded-sm border transition',
                              active
                                ? 'border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.7)]'
                                : 'border-hairline/70 bg-[rgb(var(--bg-elevated)/0.5)] hover:border-[rgb(var(--accent)/0.35)]',
                            )}
                            aria-label={`${dimension.label}: ${rating}`}
                            title={`${rating}/10 · ${anchor.text}`}
                          />
                        );
                      })}
                    </div>
                    <p className="mt-0.5 text-[8.5px] text-muted/80">{dimension.blurb}</p>
                  </div>
                );
              })}

              <div>
                <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted">Observed signals</p>
                <div className="flex flex-wrap gap-1">
                  {SIGNALS.map((signal) => {
                    const activeSignals = Array.isArray(localEval.signals) ? localEval.signals : [];
                    const checked = activeSignals.includes(signal.id);
                    return (
                      <button
                        key={signal.id}
                        type="button"
                        onClick={() =>
                          patchEval({
                            signals: checked
                              ? activeSignals.filter((id) => id !== signal.id)
                              : [...activeSignals, signal.id],
                          })
                        }
                        className={cn(
                          'flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[8.5px] transition',
                          checked
                            ? 'border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.12)] text-spark'
                            : 'border-hairline text-muted hover:text-ink',
                        )}
                        title={`${signal.dimension} · ${signal.polarity}`}
                        aria-pressed={checked}
                      >
                        {checked ? <Check className="h-2 w-2" /> : null}
                        {signal.label}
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
                        localEval.recommendation === option.id ? VERDICT_TONES[option.id] : 'border-hairline text-muted hover:text-ink',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-hairline/60 bg-[rgb(var(--bg-base)/0.4)] px-2 py-1.5">
                <span className="text-[9px] uppercase tracking-wide text-muted">Weighted score · {summary.completion}% complete</span>
                <span className="flex items-center gap-1 font-mono text-[12px] font-semibold text-ink">
                  <Star className="h-3 w-3 text-amber" />
                  {scored ? `${score.toFixed(1)}/10` : '—'}
                </span>
              </div>
              {scored ? (
                <p className="-mt-1 text-[8.5px] text-muted">
                  Suggested: {RECOMMENDATIONS.find((option) => option.id === summary.suggested)?.label || summary.suggested}
                  {localEval.recommendation !== 'pending' && !summary.agreesWithScore ? ' · differs from your verdict' : ''}
                </p>
              ) : null}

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
              <label className="relative block">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted" />
                <input
                  value={bankSearch}
                  onChange={(event) => setBankSearch(event.target.value)}
                  placeholder="Search title, difficulty or tag…"
                  aria-label="Search problem bank"
                  className="h-7 w-full rounded-md border border-hairline bg-[rgb(var(--bg-base)/0.55)] pl-7 pr-2 text-[9px] text-ink outline-none focus:border-[rgb(var(--accent)/0.5)]"
                />
              </label>
              <p className="px-1 pb-1 text-[9px] text-muted">
                {filteredProblems.length} problems · push as <span className="font-mono text-ink">{language}</span>.
              </p>
              {activeProblem ? (
                <section className="space-y-1 rounded-md border border-[rgb(var(--accent)/0.24)] bg-[rgb(var(--accent)/0.04)] p-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[8.5px] font-semibold uppercase tracking-wide text-spark">Private reference solution</p>
                    <button
                      type="button"
                      onClick={loadSolution}
                      disabled={solutionLoading}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-[rgb(var(--accent)/0.12)] px-1.5 py-1 text-[8px] font-semibold text-spark disabled:opacity-60"
                    >
                      {solutionLoading ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : null}
                      {solutionLoading ? 'loading' : solutionData?.id === activeProblem.id ? 'reload' : 'load privately'}
                    </button>
                  </div>
                  {solutionError ? <p className="text-[8.5px] text-danger">{solutionError}</p> : null}
                  {solutionData?.id === activeProblem.id ? (
                    <>
                      {solutionData.solution?.approach ? (
                        <p className="text-[8.5px] leading-relaxed text-muted">{solutionData.solution.approach}</p>
                      ) : null}
                      {solutionData.solution?.complexity ? (
                        <p className="text-[8px] font-mono text-muted">{solutionData.solution.complexity}</p>
                      ) : null}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[8px] text-muted">Not sent to the candidate.</span>
                        <select
                          value={solutionLanguage}
                          onChange={(event) => setSolutionLanguage(event.target.value)}
                          aria-label="Reference solution language"
                          className="max-w-[110px] rounded border border-hairline bg-[rgb(var(--bg-base)/0.7)] px-1 py-0.5 text-[8px] text-ink"
                        >
                          {Object.keys(solutionData.solution || {})
                            .filter((key) => !['approach', 'complexity'].includes(key))
                            .map((key) => <option key={key} value={key}>{key}</option>)}
                        </select>
                      </div>
                      <pre className="max-h-48 overflow-auto rounded border border-hairline/50 bg-[rgb(var(--bg-base)/0.75)] p-2 font-mono text-[8px] leading-relaxed text-ink">
                        {solutionData.solution?.[solutionLanguage] || 'No solution for this language.'}
                      </pre>
                    </>
                  ) : (
                    <p className="text-[8.5px] text-muted">Load an owner-only solution for your debrief. Candidate tokens are denied by the API.</p>
                  )}
                </section>
              ) : null}
              {activeProblem?.hints?.length ? (
                <div className="space-y-1 rounded-md border border-amber/20 bg-amber/5 p-1.5">
                  <p className="px-0.5 text-[8.5px] font-semibold uppercase tracking-wide text-amber">
                    Reveal hints · {activeProblem.title}
                  </p>
                  {activeProblem.hints.map((hint, index) => {
                    const revealed = activeProblem.revealedHintIndices?.includes(index);
                    return (
                      <div key={`${activeProblem.id}-hint-${index}`} className="flex items-start gap-1.5 rounded border border-hairline/50 bg-[rgb(var(--bg-base)/0.45)] p-1.5">
                        <p className="min-w-0 flex-1 text-[8.5px] leading-relaxed text-muted">{hint}</p>
                        <button
                          type="button"
                          onClick={() => onRevealHint?.(activeProblem.id, index)}
                          disabled={revealed}
                          className="shrink-0 rounded bg-[rgb(var(--accent)/0.12)] px-1.5 py-1 text-[8px] font-semibold text-spark disabled:bg-[rgb(var(--bg-elevated))] disabled:text-muted"
                        >
                          {revealed ? 'sent' : 'reveal'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {filteredProblems.length ? filteredProblems.map((problem) => (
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
              )) : (
                <p className="rounded-md border border-dashed border-hairline p-3 text-center text-[9px] text-muted">
                  No problems match that search.
                </p>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default InterviewerPanel;
