'use client';

import { motion } from '@/lib/motion';
import {
  Activity,
  Check,
  Command,
  FileArchive,
  FormInput,
  Layers,
  Mic,
  MonitorPlay,
  Radio,
  ScanSearch,
  Sliders,
  Sparkles,
  Terminal,
  Video,
} from 'lucide-react';

const LANGUAGES = [
  { name: 'Python 3', tint: '#3776ab' },
  { name: 'C++17', tint: '#00599c' },
  { name: 'C11', tint: '#a8b9cc' },
  { name: 'Java 17', tint: '#b07219' },
  { name: 'JavaScript', tint: '#f7df1e' },
  { name: 'TypeScript', tint: '#3178c6' },
  { name: 'Go', tint: '#00add8' },
  { name: 'Rust', tint: '#dea584' },
  { name: 'SQL', tint: '#e38c00' },
  { name: 'HTML/CSS', tint: '#e34c26' },
  { name: 'Bash', tint: '#89e051' },
  { name: 'Markdown', tint: '#8b98ad' },
];

const IDE_FEATURES = [
  { icon: Command, title: 'Command palette', body: '⌘/Ctrl+Shift+P runs, formats, downloads or flips theme.' },
  { icon: Sliders, title: 'Vim / Emacs modes', body: 'Keybinding toggle plus font-size and wrap controls.' },
  { icon: FileArchive, title: 'Export as .zip', body: 'Download the whole workspace bundle in one click.' },
  { icon: Sparkles, title: 'Format on demand', body: 'Deterministic indentation pass for Python, JS/TS, C-family and JSON.' },
  { icon: Terminal, title: 'Shared terminal', body: 'Runs broadcast to both panes with stdout, stderr, time and memory.' },
  { icon: ScanSearch, title: 'Live cursors', body: 'Remote selections are colour-coded with the author’s name.' },
];

const AV_FEATURES = [
  { icon: Mic, label: 'Strict audio constraints first, graceful fallbacks after' },
  { icon: Activity, label: 'Real-time frequency analyser + voice-activity ring' },
  { icon: Layers, label: 'Mid-call microphone, camera and speaker switching' },
  { icon: Radio, label: 'ICE restart with exponential backoff on drops' },
  { icon: MonitorPlay, label: 'Screen share as a second video track' },
  { icon: Video, label: 'Connection quality from live getStats()' },
];

const RUBRICS = [
  { label: 'Technical depth', value: 8 },
  { label: 'Problem solving', value: 7 },
  { label: 'Communication', value: 9 },
  { label: 'Code quality', value: 8 },
];

export function ShowcaseSections() {
  return (
    <>
      {/* ── IDE showcase ─────────────────────────────────────────────────── */}
      <section id="ide" className="relative px-5 py-20 lg:px-8">
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >
            <span className="chip">The IDE</span>
            <h2
              className="mt-4 text-4xl font-extrabold tracking-[-0.02em]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              An IDE that behaves like <span className="gradient-text">a real one</span>
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
              Monaco is configured with IntelliSense, snippets, multi-file tabs and a per-language boilerplate
              generator. Every keystroke is transformed into a delta — not a full document — so sync stays
              instant even on huge files.
            </p>

            <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
              {IDE_FEATURES.map((feature) => (
                <div key={feature.title} className="flex items-start gap-2.5 rounded-lg border border-hairline/60 p-2.5">
                  <feature.icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-spark" />
                  <div>
                    <p className="text-[11.5px] font-semibold text-ink">{feature.title}</p>
                    <p className="text-[10.5px] leading-relaxed text-muted">{feature.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="hud-corners overflow-hidden rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-panel)/0.9)] p-4 shadow-panel"
          >
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Languages</p>
              <span className="chip-muted">13 runtimes</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {LANGUAGES.map((language, index) => (
                <motion.div
                  key={language.name}
                  initial={{ opacity: 0, scale: 0.96 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.02 }}
                  className="flex items-center gap-2 rounded-md border border-hairline/60 bg-[rgb(var(--bg-base)/0.5)] px-2 py-1.5"
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: language.tint }} />
                  <span className="truncate text-[10.5px] text-ink/85">{language.name}</span>
                </motion.div>
              ))}
            </div>

            <div className="mt-4 rounded-lg border border-hairline/70 bg-[rgb(var(--bg-base)/0.75)] p-3 font-mono text-[10.5px]">
              <p className="text-muted">$ ./run solution.py</p>
              <p className="mt-1 text-[#7ee787]">hello world</p>
              <p className="text-[#7ee787]">45</p>
              <p className="mt-1.5 flex items-center gap-2 text-[9.5px] text-muted">
                <span className="inline-flex items-center gap-1 rounded bg-[rgb(var(--success)/0.12)] px-1.5 py-0.5 text-success">
                  exit 0
                </span>
                <span>12 ms</span>
                <span>·</span>
                <span>python3 · local</span>
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── Audio / video showcase ───────────────────────────────────────── */}
      <section id="av" className="relative px-5 py-20 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-2xl text-center">
            <span className="chip">Audio &amp; video</span>
            <h2
              className="mt-4 text-4xl font-extrabold tracking-[-0.02em]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Crystal clear, <span className="gradient-text">peer to peer</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Media never touches our servers. The engine only relays SDP and ICE candidates, so
              conversations stay between participants while the UI gives you full confidence in your hardware.
            </p>
          </div>

          <div className="mt-12 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="hud-corners relative overflow-hidden rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-panel)/0.9)] p-5 shadow-panel"
            >
              <div className="flex items-center justify-between">
                <span className="chip">
                  <span className="pulse-dot" /> live
                </span>
                <span className="font-mono text-[10px] text-muted">opus · 48 kHz · p2p</span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                {[
                  { name: 'Ada (you)', role: 'Interviewer', level: 0.72, mute: false },
                  { name: 'Grace', role: 'Candidate', level: 0.34, mute: false },
                ].map((peer) => (
                  <div
                    key={peer.name}
                    className="relative overflow-hidden rounded-xl border border-hairline/70 bg-[rgb(var(--bg-base)/0.85)] p-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[11px] font-semibold text-ink">{peer.name}</p>
                        <p className="text-[9px] uppercase tracking-wider text-muted">{peer.role}</p>
                      </div>
                      <Mic className="h-3.5 w-3.5 text-spark" />
                    </div>
                    <div className="mt-6 flex h-10 items-end gap-[3px]">
                      {Array.from({ length: 22 }).map((_, i) => {
                        // Deterministic jitter: Math.random() here would desync SSR and client
                        // markup and blow away the tree on hydration.
                        const jitter = ((i * 37) % 11) * 0.55;
                        const h = Math.max(3, Math.sin(i * 0.7) * peer.level * 36 + jitter);
                        return (
                          <span
                            key={i}
                            className="w-[3px] rounded-sm"
                            style={{
                              height: `${h}px`,
                              background: 'linear-gradient(to top, rgb(var(--accent)/0.3), rgb(var(--accent)))',
                              opacity: 0.55 + (h / 44) * 0.45,
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {[Mic, Video, MonitorPlay].map((Icon, i) => (
                  <span
                    key={i}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border"
                    style={{
                      borderColor: i === 0 ? 'rgb(var(--accent)/0.5)' : 'rgb(var(--border))',
                      background: i === 0 ? 'rgb(var(--accent)/0.12)' : 'rgb(var(--bg-elevated)/0.7)',
                    }}
                  >
                    <Icon className={`h-3.5 w-3.5 ${i === 0 ? 'text-spark' : 'text-muted'}`} />
                  </span>
                ))}
                <span className="ml-auto inline-flex items-center gap-2 rounded-lg border border-hairline px-2.5 text-[10px] text-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" /> 31 ms · good
                </span>
              </div>
            </motion.div>

            <div className="grid gap-2.5">
              {AV_FEATURES.map((feature, index) => (
                <motion.div
                  key={feature.label}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: index * 0.04 }}
                  className="flex items-center gap-3 rounded-xl border border-hairline/70 bg-[rgb(var(--bg-surface)/0.6)] px-3.5 py-3"
                >
                  <feature.icon className="h-4 w-4 shrink-0 text-spark" />
                  <p className="text-[12px] leading-snug text-ink/85">{feature.label}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Interviewer tools ────────────────────────────────────────────── */}
      <section id="interviewer" className="relative px-5 py-20 lg:px-8">
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="order-2 rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-panel)/0.9)] p-5 shadow-panel lg:order-1"
          >
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
                Evaluation · private
              </p>
              <span className="chip border-amber/40 bg-amber/10 text-amber">interviewer only</span>
            </div>

            <div className="mt-4 space-y-3">
              {RUBRICS.map((rubric) => (
                <div key={rubric.label}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-ink/85">{rubric.label}</span>
                    <span className="font-mono text-muted">{rubric.value}/10</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[rgb(var(--border))]">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${rubric.value * 10}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full"
                      style={{ background: 'linear-gradient(90deg, rgb(var(--accent)), rgb(var(--accent-4)))' }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-lg border border-hairline/70 bg-[rgb(var(--bg-base)/0.6)] p-3">
              <p className="text-[9px] uppercase tracking-wider text-muted">Private notes</p>
              <p className="mt-1 font-mono text-[10.5px] leading-relaxed text-ink/75">
                Strong hash-map reasoning. Needed a nudge on tie-breaking; recovered quickly. Recommend
                <span className="text-spark"> hire</span>.
              </p>
            </div>

            <div className="mt-3 flex items-center gap-1.5">
              {['Strong hire', 'Hire', 'No hire'].map((option, i) => (
                <span
                  key={option}
                  className={`rounded-md px-2 py-1 text-[10px] font-medium ${
                    i === 1
                      ? 'bg-[rgb(var(--accent)/0.15)] text-spark ring-1 ring-[rgb(var(--accent)/0.4)]'
                      : 'text-muted'
                  }`}
                >
                  {option}
                </span>
              ))}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="order-1 lg:order-2"
          >
            <span className="chip">For interviewers</span>
            <h2
              className="mt-4 text-4xl font-extrabold tracking-[-0.02em]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Evaluate without <span className="gradient-text">leaking the rubric</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              A private pane holds your scratchpad, structured scores and notes. It is filtered out of the
              candidate&apos;s snapshot on the server and protected by row-level security in Postgres — two
              independent guarantees that candidates never see it.
            </p>

            <ul className="mt-5 space-y-2">
              {[
                'Push a problem from the bank into the workspace with one click',
                'Shared countdown with start / pause / reset',
                'Session history with code snapshots and execution logs',
                'Lock the room or end the interview from the toolbar',
                'Generate an invite link with a role baked in',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 text-[12.5px] text-ink/85">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-spark" />
                  {item}
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
      </section>

      {/* ── Pricing ──────────────────────────────────────────────────────── */}
      <section id="pricing" className="relative px-5 py-20 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <div className="text-center">
            <span className="chip">Pricing</span>
            <h2
              className="mt-4 text-4xl font-extrabold tracking-[-0.02em]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Free to interview. <span className="gradient-text">Spark Paid</span> to look unreal.
            </h2>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-hairline bg-[rgb(var(--bg-surface)/0.6)] p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Community</p>
              <p className="mt-2 text-3xl font-extrabold tracking-tight text-ink">$0</p>
              <p className="text-[11px] text-muted">forever · unlimited rooms</p>
              <ul className="mt-4 space-y-2">
                {['Multiplayer IDE', 'WebRTC audio & video', 'All 13 languages', 'Local execution engine'].map((item) => (
                  <li key={item} className="flex items-center gap-2 text-[12px] text-ink/80">
                    <Check className="h-3.5 w-3.5 text-muted" /> {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="hud-corners relative overflow-hidden rounded-2xl border border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.06)] p-6 shadow-glow">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-spark">Spark Paid</p>
                <FormInput className="h-3.5 w-3.5 text-amber" />
              </div>
              <p className="mt-2 text-3xl font-extrabold tracking-tight text-ink">
                $0<span className="text-sm font-medium text-muted"> in this build</span>
              </p>
              <p className="text-[11px] text-muted">Flip the switch in the header to preview it</p>
              <ul className="mt-4 space-y-2">
                {[
                  'Digital Core theme + animated circuit grid',
                  'Particle & shimmer micro-animations',
                  'HUD borders and neon glow system',
                  'Priority execution queue',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2 text-[12px] text-ink/90">
                    <Check className="h-3.5 w-3.5 text-spark" /> {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default ShowcaseSections;
