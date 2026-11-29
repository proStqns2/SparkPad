'use client';

import { motion } from '@/lib/motion';
import {
  ClipboardList,
  Code2,
  Gauge,
  Languages,
  Mic,
  MonitorPlay,
  Palette,
  PenTool,
  ShieldCheck,
  Timer,
  Users,
  Wand2,
} from 'lucide-react';

const FEATURES = [
  {
    icon: Code2,
    title: 'Multiplayer Monaco IDE',
    body: 'Character-level operational transformation, per-file version logs and live remote cursors with name badges.',
    accent: 'var(--accent)',
  },
  {
    icon: Mic,
    title: 'Studio-grade audio',
    body: 'Echo cancellation, noise suppression and auto gain on by default, with a live frequency meter so nobody wonders whether the mic works.',
    accent: 'var(--accent-4)',
  },
  {
    icon: MonitorPlay,
    title: 'Screen share that follows',
    body: 'Swap between camera and screen mid-call, pick from any device, and watch latency/packet stats in the HUD.',
    accent: 'var(--accent-3)',
  },
  {
    icon: Languages,
    title: '13 languages',
    body: 'Python, C, C++, Java, JavaScript, TypeScript, Go, Rust, SQL, HTML/CSS, Bash and notes — each with a real starter template.',
    accent: 'var(--accent)',
  },
  {
    icon: Gauge,
    title: 'Sandboxed execution',
    body: 'Judge0-first pipeline with Piston and a local runner fallback. Returns stdout, stderr, wall time and memory per run.',
    accent: 'var(--success)',
  },
  {
    icon: PenTool,
    title: 'System design canvas',
    body: 'Vector whiteboard strokes sync in real time — sketch lanes, queues and caches without leaving the interview.',
    accent: 'var(--accent-4)',
  },
  {
    icon: ClipboardList,
    title: 'Private rubrics',
    body: 'Interviewer-only scratchpad, 4 scoring dimensions and notes, protected by row-level security.',
    accent: 'var(--accent-3)',
  },
  {
    icon: Timer,
    title: 'Shared countdown',
    body: 'Start, pause and reset the clock; the client relays remaining seconds so both panes agree to the second.',
    accent: 'var(--warning)',
  },
  {
    icon: Palette,
    title: 'Spark Paid edition',
    body: 'A single switch flips the entire platform between Obsidian dark and the neon Digital Core aesthetic.',
    accent: 'var(--accent)',
  },
];

const CRAFT = [
  { icon: Users, label: 'Full-mesh WebRTC', detail: '2–4 participants, no media server needed' },
  { icon: ShieldCheck, label: 'RLS everywhere', detail: 'Candidates can never read evaluations' },
  { icon: Wand2, label: 'Command palette', detail: 'Ctrl/⌘+Shift+P for every action' },
];

export function FeatureGrid() {
  return (
    <section id="product" className="relative px-5 py-24 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-2xl text-center">
          <span className="chip">Everything in one link</span>
          <h2
            className="mt-4 text-4xl font-extrabold tracking-[-0.02em] md:text-[42px]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            A whole interview stack, <span className="gradient-text">not four tools</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Every surface is built for the moment a candidate hesitates: clear audio, shared cursors, instant
            feedback from the compiler, and a rubric that opens beside the code.
          </p>
        </div>

        <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <motion.article
              key={feature.title}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ delay: (index % 3) * 0.05, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="sheen group relative overflow-hidden rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-surface)/0.66)] p-5 backdrop-blur transition-colors duration-300 hover:border-[rgb(var(--accent)/0.35)]"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
                style={{ background: `rgb(${feature.accent} / 0.35)` }}
              />
              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl border"
                style={{
                  borderColor: `rgb(${feature.accent} / 0.3)`,
                  background: `rgb(${feature.accent} / 0.1)`,
                  color: `rgb(${feature.accent})`,
                }}
              >
                <feature.icon className="h-4 w-4" />
              </div>
              <h3 className="mt-3.5 text-sm font-semibold tracking-tight text-ink">{feature.title}</h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{feature.body}</p>
            </motion.article>
          ))}
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {CRAFT.map((item) => (
            <div
              key={item.label}
              className="flex items-start gap-3 rounded-xl border border-hairline/70 bg-[rgb(var(--bg-base)/0.5)] p-3.5"
            >
              <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-spark" />
              <div>
                <p className="text-xs font-semibold text-ink">{item.label}</p>
                <p className="text-[11px] text-muted">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default FeatureGrid;
