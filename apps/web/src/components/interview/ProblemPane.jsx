'use client';

// Problem statement with a tiny markdown renderer (headings, lists, code fences,
// inline code, bold) — no external dependency, XSS-safe by construction.
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, HelpCircle, Lightbulb, Lock, Unlock } from 'lucide-react';

const DIFFICULTY = {
  Easy: 'text-success border-success/40 bg-success/10',
  Medium: 'text-amber border-amber/40 bg-amber/10',
  Hard: 'text-danger border-danger/40 bg-danger/10',
};

function renderInline(text, keyPrefix) {
  const nodes = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${index}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${index}`}
          className="rounded border border-hairline bg-[rgb(var(--bg-elevated))] px-1 py-0.5 font-mono text-[0.92em] text-spark"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(
        <em key={`${keyPrefix}-i-${index}`} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
    index += 1;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export function Markdown({ source = '' }) {
  const blocks = useMemo(() => {
    const lines = String(source).replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim().startsWith('```')) {
        const lang = line.trim().slice(3).trim();
        const buffer = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          buffer.push(lines[i]);
          i += 1;
        }
        i += 1;
        out.push(
          <pre
            key={`code-${i}`}
            className="overflow-x-auto rounded-lg border border-hairline bg-[rgb(var(--bg-base)/0.85)] p-2.5 font-mono text-[11px] leading-relaxed text-ink/90"
          >
            <code>{buffer.join('\n')}</code>
            {lang ? <span className="mt-1 block text-[8px] uppercase tracking-wider text-muted">{lang}</span> : null}
          </pre>,
        );
        continue;
      }

      if (/^#{1,6}\s/.test(line)) {
        const level = line.match(/^#+/)[0].length;
        const text = line.replace(/^#+\s*/, '');
        out.push(
          <p
            key={`h-${i}`}
            className={
              level <= 2
                ? 'mt-2 text-[13px] font-bold tracking-tight text-ink'
                : 'mt-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted'
            }
          >
            {renderInline(text, `h-${i}`)}
          </p>,
        );
        i += 1;
        continue;
      }

      if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
        const items = [];
        const ordered = /^\s*\d+\./.test(line);
        while (i < lines.length && (/^\s*[-*]\s+/.test(lines[i]) || /^\s*\d+\.\s+/.test(lines[i]))) {
          items.push(lines[i].replace(/^\s*(?:[-*]|\d+\.)\s+/, ''));
          i += 1;
        }
        out.push(
          ordered ? (
            <ol key={`l-${i}`} className="ml-4 list-decimal space-y-0.5 text-[11.5px] leading-relaxed text-ink/85">
              {items.map((item, index) => (
                <li key={index}>{renderInline(item, `l-${i}-${index}`)}</li>
              ))}
            </ol>
          ) : (
            <ul key={`l-${i}`} className="ml-4 list-disc space-y-0.5 text-[11.5px] leading-relaxed text-ink/85">
              {items.map((item, index) => (
                <li key={index}>{renderInline(item, `l-${i}-${index}`)}</li>
              ))}
            </ul>
          ),
        );
        continue;
      }

      if (!line.trim()) {
        i += 1;
        continue;
      }

      out.push(
        <p key={`p-${i}`} className="text-[11.5px] leading-relaxed text-ink/85">
          {renderInline(line, `p-${i}`)}
        </p>,
      );
      i += 1;
    }

    return out;
  }, [source]);

  return <div className="space-y-1.5">{blocks}</div>;
}

export function ProblemPane({ problem, role }) {
  const [openHints, setOpenHints] = useState(false);
  const isInterviewer = role === 'interviewer';
  const hintItems = useMemo(() => {
    if (isInterviewer) return (problem?.hints || []).map((hint, index) => ({ index, hint }));
    return problem?.revealedHints || [];
  }, [isInterviewer, problem]);
  const hintCount = Number(problem?.hintCount ?? problem?.hints?.length ?? 0);

  useEffect(() => {
    setOpenHints(false);
  }, [problem?.id]);

  if (!problem) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-5 text-center">
        <HelpCircle className="h-5 w-5 text-muted/60" />
        <p className="text-[11.5px] font-medium text-ink">No problem pushed yet</p>
        <p className="max-w-[220px] text-[10px] leading-relaxed text-muted">
          {isInterviewer
            ? 'Pick a problem from the bank and push it to the workspace — candidates see it instantly.'
            : 'Your interviewer will push the problem here. In the meantime, use the whiteboard to sketch.'}
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 border-b border-hairline/60 px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-[12.5px] font-bold leading-tight tracking-tight text-ink">{problem.title}</h3>
          <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wide ${DIFFICULTY[problem.difficulty] || DIFFICULTY.Medium}`}>
            {problem.difficulty}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {(problem.tags || []).map((tag) => (
            <span key={tag} className="rounded bg-[rgb(var(--bg-elevated)/0.8)] px-1.5 py-0.5 text-[8.5px] text-muted">
              {tag}
            </span>
          ))}
          {problem.estimatedMinutes ? (
            <span className="text-[8.5px] text-muted">~{problem.estimatedMinutes} min</span>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
        <Markdown source={problem.statement || ''} />

        {problem.referenceComplexity ? (
          <p className="mt-3 rounded border border-hairline/60 bg-[rgb(var(--bg-base)/0.45)] px-2 py-1.5 text-[9.5px] text-muted">
            <span className="font-semibold text-ink/80">Target:</span> {problem.referenceComplexity}
          </p>
        ) : null}
      </div>

      {hintCount > 0 ? (
        <div className="shrink-0 border-t border-hairline/60">
          <button
            type="button"
            onClick={() => setOpenHints((value) => !value)}
            className="flex w-full items-center justify-between px-3 py-2 text-[10px] font-semibold text-muted transition hover:text-ink"
            aria-expanded={openHints}
          >
            <span className="inline-flex items-center gap-1.5">
              {isInterviewer || hintItems.length ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {isInterviewer
                ? `Hints (${hintCount})`
                : hintItems.length
                  ? `Hints (${hintItems.length}/${hintCount} revealed)`
                  : `Hints (${hintCount} available)`}
            </span>
            {openHints ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
          {openHints ? hintItems.length ? (
            <ul className="space-y-1.5 px-3 pb-2.5">
              {hintItems.map(({ index, hint }) => (
                <li key={index} className="flex gap-1.5 text-[10.5px] leading-relaxed text-muted">
                  <Lightbulb className="mt-0.5 h-3 w-3 shrink-0 text-amber" />
                  {hint}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 pb-2.5 text-[9.5px] leading-relaxed text-muted">
              No hints have been revealed yet. Ask the interviewer if you need one.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default ProblemPane;
