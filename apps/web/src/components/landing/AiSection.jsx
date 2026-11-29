'use client';

// Landing section for the AI agent layer and the speech tab. Uses the
// pictogram set as the visual anchor, framed through <TangoIcon> so the
// artwork sits inside the theme instead of on top of it.
import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bug,
  Check,
  MessageSquare,
  Mic,
  Shield,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { motion } from '@/lib/motion';
import { TangoIcon } from '@/components/ui/TangoIcon';
import { cn } from '@/lib/utils';

const AGENTS = [
  {
    id: 'interviewer',
    art: 'agents',
    icon: MessageSquare,
    name: 'Interviewer Agent',
    line: 'Asks the next question. Never writes the answer.',
    detail:
      'Reads the file, the problem and the last three runs, then picks the single decision the candidate should make next. Four hint levels from Socratic prompt to pseudocode skeleton.',
    accent: 'spark',
  },
  {
    id: 'reviewer',
    art: 'tools',
    icon: Shield,
    name: 'Code Auditor',
    line: 'Bugs and complexity, with line numbers.',
    detail:
      'Runs a real static pass first — nested loops, mutation while iterating, mutable defaults, overflow, swallowed exceptions — then explains only what it can defend from the code.',
    accent: 'danger',
  },
  {
    id: 'coach',
    art: 'preferences',
    icon: Bug,
    name: 'Debug Coach',
    line: 'A stack trace becomes one 30-second experiment.',
    detail:
      'States the symptom, names the two most likely causes, and hands over a single experiment that distinguishes them. No full rewrites, ever.',
    accent: 'amber',
  },
  {
    id: 'architect',
    art: 'device',
    icon: Activity,
    name: 'Complexity & Systems',
    line: 'Proves the bound, then finds the bottleneck.',
    detail:
      'Exact time and space in terms of the real n, plus what breaks first at 10^6 and 10^9 inputs — for algorithms and for system-design sketches.',
    accent: 'violet',
  },
];

const ACCENTS = {
  spark: 'border-[rgb(var(--accent)/0.35)] bg-[rgb(var(--accent)/0.08)] text-spark',
  danger: 'border-danger/30 bg-danger/[0.07] text-danger',
  amber: 'border-amber/30 bg-amber/[0.07] text-amber',
  violet: 'border-[rgb(var(--accent-3)/0.35)] bg-[rgb(var(--accent-3)/0.1)] text-violet',
};

export function AiSection() {
  const [active, setActive] = useState(0);
  const [typed, setTyped] = useState('');
  const timers = useRef([]);

  const demo = AGENTS[active];

  // Typewriter demo of an agent answer — deterministic, cheap, and it shows the
  // streaming behaviour the panel actually has.
  const DEMO_TEXT = [
    'Line 6 — Nested loop. `for i in nums` contains a second pass, so the inner block runs n² times.',
    'Your Set lookups are already O(1); the outer scan is the only quadratic term left.',
    'One 30-second check: print len(seen) right after the append. If it never grows past 1, the key is wrong, not the algorithm.',
    'Complexity as written: O(n²) time, O(n) space. Target is O(n) — a single pass with a complement map gets you there.',
  ][active % 4];

  useEffect(() => {
    setTyped('');
    timers.current.forEach(clearTimeout);
    timers.current = [];
    let index = 0;
    const step = () => {
      index += 2;
      setTyped(DEMO_TEXT.slice(0, index));
      if (index < DEMO_TEXT.length) {
        timers.current.push(setTimeout(step, 18));
      }
    };
    timers.current.push(setTimeout(step, 220));
    return () => timers.current.forEach(clearTimeout);
  }, [active, DEMO_TEXT]);

  return (
    <section id="agents" className="relative scroll-mt-24 px-5 py-20 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline/80 bg-[rgb(var(--bg-elevated)/0.6)] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
            <Sparkles className="h-3 w-3 text-spark" />
            AI agents
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Four specialists,
            <span className="text-gradient-spark"> one console</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Every agent sees the same context — the file, the problem, the run history — and answers
            in a form you can act on. With no key configured the built-in analyser takes over, so
            the room never goes dark.
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          {/* agent cards */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            {AGENTS.map((agent, index) => {
              const Icon = agent.icon;
              const isActive = index === active;
              return (
                <motion.button
                  key={agent.id}
                  type="button"
                  onClick={() => setActive(index)}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.99 }}
                  className={cn(
                    'group relative overflow-hidden rounded-xl border p-3.5 text-left transition',
                    isActive
                      ? ACCENTS[agent.accent]
                      : 'border-hairline/70 bg-[rgb(var(--bg-panel)/0.55)] hover:border-[rgb(var(--accent)/0.3)]',
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <TangoIcon
                      name={agent.art}
                      size="xl"
                      variant="tile"
                      tone={isActive ? 'accent' : 'none'}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                        <Icon className="h-3 w-3 opacity-70" />
                        {agent.name}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-muted">{agent.line}</p>
                    </div>
                  </div>
                  <p
                    className={cn(
                      'mt-2 text-[10.5px] leading-relaxed transition-opacity',
                      isActive ? 'text-ink/80' : 'text-muted/70 line-clamp-2',
                    )}
                  >
                    {agent.detail}
                  </p>
                </motion.button>
              );
            })}
          </div>

          {/* live-looking console */}
          <div className="hud-corners relative overflow-hidden rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-base)/0.75)] shadow-panel">
            <div className="flex items-center gap-1.5 border-b border-hairline/60 px-3 py-2">
              <span className="flex gap-1" aria-hidden>
                <span className="h-2 w-2 rounded-full bg-danger/60" />
                <span className="h-2 w-2 rounded-full bg-amber/60" />
                <span className="h-2 w-2 rounded-full bg-success/60" />
              </span>
              <span className="ml-1 flex items-center gap-1 text-[9.5px] font-medium text-muted">
                <TangoIcon name={demo.art} size="xs" variant="plain" tone="mute" />
                {demo.name}
              </span>
              <span className="ml-auto flex items-center gap-1 rounded border border-[rgb(var(--accent)/0.3)] bg-[rgb(var(--accent)/0.1)] px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-spark">
                <span className="pulse-dot" /> streaming
              </span>
            </div>

            <div className="space-y-3 p-3.5">
              <div className="ml-auto w-fit max-w-[85%] rounded-lg bg-[rgb(var(--accent)/0.14)] px-2.5 py-1.5 text-[10.5px] text-ink">
                Review the current file
              </div>
              <div className="rounded-lg border border-hairline/70 bg-[rgb(var(--bg-panel)/0.7)] px-2.5 py-2">
                <p className="whitespace-pre-wrap font-mono text-[10.5px] leading-relaxed text-ink/90">
                  {typed}
                  <span className="ml-0.5 inline-block h-3 w-1 animate-pulse bg-[rgb(var(--accent))] align-middle" />
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Time', value: 'O(n²)' },
                  { label: 'Space', value: 'O(n)' },
                  { label: 'Findings', value: '3' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-md border border-hairline/60 bg-[rgb(var(--bg-elevated)/0.5)] px-2 py-1.5 text-center"
                  >
                    <p className="font-mono text-[12px] font-semibold text-ink">{stat.value}</p>
                    <p className="text-[8px] uppercase tracking-wider text-muted">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* speech */}
        <div className="mt-8 grid gap-6 overflow-hidden rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-surface)/0.6)] p-5 sm:grid-cols-[auto_1fr] sm:p-7">
          <div className="flex items-start gap-4">
            <TangoIcon name="speech" size="2xl" variant="tile" className="shrink-0" />
            <div className="sm:hidden">
              <h3 className="text-lg font-bold text-ink">Speech, its own tab</h3>
              <p className="mt-1 text-[12px] text-muted">Narrate or dictate — never mid-call.</p>
            </div>
          </div>

          <div>
            <div className="hidden items-center gap-2 sm:flex">
              <h3 className="text-lg font-bold tracking-tight text-ink">Speech, its own tab</h3>
              <span className="rounded border border-hairline px-1.5 py-0.5 text-[8.5px] uppercase tracking-wider text-muted">
                new
              </span>
            </div>
            <p className="mt-1 hidden max-w-xl text-[12px] leading-relaxed text-muted sm:block">
              Read the problem statement aloud, hear an agent answer, or dictate interview notes
              without touching the call controls. Both directions use the AI voice when a key is
              present and the system voice otherwise.
            </p>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {[
                {
                  icon: Volume2,
                  title: 'Narrate',
                  body: 'Natural TTS, sentence-chunked so long passages start playing instantly. Download the WAV.',
                },
                {
                  icon: Mic,
                  title: 'Dictate',
                  body: 'Live partials via the Web Speech API, with a Whisper pass for a cleaner transcript.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-lg border border-hairline/60 bg-[rgb(var(--bg-panel)/0.6)] p-3"
                >
                  <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
                    <item.icon className="h-3 w-3 text-spark" />
                    {item.title}
                  </p>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-muted">{item.body}</p>
                </div>
              ))}
            </div>

            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              {['Output device routing', 'Echo cancellation', 'Noise suppression', 'Auto gain'].map((item) => (
                <li key={item} className="flex items-center gap-1 text-[10px] text-muted">
                  <Check className="h-2.5 w-2.5 text-spark" /> {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-6 flex justify-center">
          <a
            href="/dashboard"
            className="group inline-flex items-center gap-2 rounded-full border border-hairline/80 bg-[rgb(var(--bg-elevated)/0.6)] px-4 py-2 text-[12px] font-medium text-ink transition hover:border-[rgb(var(--accent)/0.45)]"
          >
            Open a room and try the agents
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </a>
        </div>
      </div>
    </section>
  );
}

export default AiSection;
