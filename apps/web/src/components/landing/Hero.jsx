'use client';

import Link from 'next/link';
import { motion } from '@/lib/motion';
import {
  ArrowRight,
  Code2,
  Cpu,
  Fingerprint,
  Mic,
  MonitorPlay,
  Play,
  Radio,
  Users,
  Video,
  Zap,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { SparkLogo } from '@/components/ui/SparkLogo';

const STATS = [
  { value: '13', label: 'Languages', icon: Code2 },
  { value: '<35ms', label: 'Code sync', icon: Radio },
  { value: 'P2P', label: 'Encrypted A/V', icon: Fingerprint },
  { value: '8', label: 'Rubric dims', icon: Users },
];

const FLOATERS = [
  { icon: Code2, label: 'solution.py', x: '4%', y: '18%', delay: 0.1, rotate: -6 },
  { icon: Mic, label: 'mic · live', x: '82%', y: '12%', delay: 0.25, rotate: 5 },
  { icon: Video, label: 'peer.js', x: '88%', y: '58%', delay: 0.4, rotate: -4 },
  { icon: MonitorPlay, label: 'screen share', x: '2%', y: '64%', delay: 0.55, rotate: 6 },
];

export function Hero() {
  const { isSpark } = useTheme();

  return (
    <section className="relative overflow-hidden px-5 pb-24 pt-14 md:pt-20 lg:px-8">
      {/* Orbiting device floaters */}
      <div className="pointer-events-none absolute inset-0 hidden lg:block" aria-hidden>
        {FLOATERS.map((floater) => (
          <motion.div
            key={floater.label}
            className="absolute"
            style={{ left: floater.x, top: floater.y }}
            initial={{ opacity: 0, y: 18, rotate: 0 }}
            animate={{ opacity: 1, y: 0, rotate: floater.rotate }}
            transition={{ delay: floater.delay, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          >
            <motion.div
              animate={{ y: [0, -12, 0] }}
              transition={{ duration: 6 + floater.delay * 4, repeat: Infinity, ease: 'easeInOut' }}
              className="flex items-center gap-2 rounded-xl border border-hairline/80 bg-[rgb(var(--bg-panel)/0.82)] px-3 py-2 shadow-panel backdrop-blur-md"
            >
              <floater.icon className="h-3.5 w-3.5 text-spark" />
              <span className="font-mono text-[10px] text-muted">{floater.label}</span>
            </motion.div>
          </motion.div>
        ))}
      </div>

      <div className="relative mx-auto max-w-4xl text-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="inline-flex items-center gap-2 rounded-full border border-hairline bg-[rgb(var(--bg-elevated)/0.65)] px-3 py-1.5 backdrop-blur"
        >
          <span className="pulse-dot" />
          <span className="text-[11px] font-medium tracking-wide text-muted">
            Real-time interviews · WebRTC · Multiplayer IDE
          </span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="mt-6 text-balance text-5xl font-extrabold leading-[1.05] tracking-[-0.03em] md:text-6xl lg:text-[68px]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Interviews that feel like{' '}
          <span className="relative inline-block">
            <span className="gradient-text">pair programming</span>
            <motion.span
              aria-hidden
              className="absolute -bottom-1 left-0 h-[3px] w-full rounded-full"
              style={{ background: 'linear-gradient(90deg, rgb(var(--accent)), rgb(var(--accent-4)))' }}
              initial={{ scaleX: 0, originX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.9, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
            />
          </span>
          <br />
          with your whole team.
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.14 }}
          className="mx-auto mt-6 max-w-2xl text-balance text-[15px] leading-relaxed text-muted md:text-base"
        >
          SparkPad combines a Monaco-powered multiplayer IDE, crystal-clear WebRTC audio and video, a
          whiteboard for system design, and interviewer-only evaluation tools — in one link you can share.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2 }}
          className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
        >
          <Link href="/dashboard?create=1" className="btn-primary group h-11 w-full px-6 text-sm sm:w-auto">
            <Zap className="h-4 w-4" />
            Start an interview
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <Link href="/dashboard?join=1" className="btn-ghost h-11 w-full px-6 text-sm sm:w-auto">
            <Play className="h-4 w-4" />
            Join with a room code
          </Link>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-muted"
        >
          <span className="inline-flex items-center gap-1.5">
            <Cpu className="h-3 w-3 text-spark" /> Sandboxed execution
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Fingerprint className="h-3 w-3 text-spark" /> Peer-to-peer media
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3 w-3 text-spark" /> No install for candidates
          </span>
        </motion.div>
      </div>

      {/* Product preview window */}
      <motion.div
        initial={{ opacity: 0, y: 32, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.9, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="relative mx-auto mt-16 max-w-6xl"
      >
        <div
          aria-hidden
          className="absolute inset-x-8 -top-6 h-24 rounded-[40px] blur-3xl"
          style={{ background: 'radial-gradient(ellipse, rgb(var(--accent)/0.22), transparent 70%)' }}
        />
        <div className="hud-corners relative overflow-hidden rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-panel)/0.92)] shadow-panel">
          <div className="flex items-center justify-between border-b border-hairline/70 px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
            </div>
            <span className="rounded-md border border-hairline bg-[rgb(var(--bg-base)/0.6)] px-2 py-0.5 font-mono text-[10px] text-muted">
              sparkpad.app/room/SPARK7Q
            </span>
            <span className="chip-muted">
              <span className="pulse-dot" /> live
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[190px_1fr_230px]">
            <FilePane />
            <CodePane isSpark={isSpark} />
            <VideoPane />
          </div>
        </div>
      </motion.div>

      <div className="mx-auto mt-14 grid max-w-4xl grid-cols-2 gap-3 md:grid-cols-4">
        {STATS.map((stat, index) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: index * 0.06, duration: 0.5 }}
            className="rounded-xl border border-hairline/70 bg-[rgb(var(--bg-surface)/0.6)] p-3.5 text-center backdrop-blur"
          >
            <stat.icon className="mx-auto h-4 w-4 text-spark" />
            <p className="mt-1.5 text-xl font-bold tracking-tight text-ink">{stat.value}</p>
            <p className="text-[10px] uppercase tracking-wider text-muted">{stat.label}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function FilePane() {
  const files = [
    { name: 'solution.py', active: true },
    { name: 'test_cases.py' },
    { name: 'notes.md' },
    { name: 'design.excalidraw' },
  ];
  return (
    <div className="hidden border-r border-hairline/70 p-3 md:block">
      <p className="mb-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted">Workspace</p>
      <div className="space-y-1">
        {files.map((file) => (
          <div
            key={file.name}
            className={`flex items-center gap-2 rounded-md px-2 py-1.5 font-mono text-[10px] ${
              file.active ? 'bg-[rgb(var(--accent)/0.12)] text-spark' : 'text-muted'
            }`}
          >
            <Code2 className="h-3 w-3" />
            {file.name}
          </div>
        ))}
      </div>
      <p className="mb-2 mt-5 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted">In the room</p>
      <div className="space-y-1.5">
        {[
          { name: 'Ada L.', role: 'Interviewer', color: '#00f5d4' },
          { name: 'Grace H.', role: 'Candidate', color: '#ffb703' },
        ].map((person) => (
          <div key={person.name} className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: person.color }} />
            <span className="text-[10px] text-ink">{person.name}</span>
            <span className="ml-auto text-[8px] uppercase tracking-wide text-muted">{person.role}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CodePane({ isSpark }) {
  const lines = [
    ['def', ' two_sum(nums, target):'],
    ['    ', '# hash map → O(n) instead of O(n²)'],
    ['    ', 'seen = {}'],
    ['    ', 'for i, n in enumerate(nums):'],
    ['        ', 'need = target - n'],
    ['        ', 'if need in seen:'],
    ['            ', 'return [seen[need], i]'],
    ['        ', 'seen[n] = i'],
    ['    ', 'return []'],
  ];
  return (
    <div className="relative min-h-[220px] p-4 font-mono text-[11px] leading-[1.7]">
      <div className="mb-3 flex items-center gap-2">
        <span className="rounded border border-hairline px-1.5 py-0.5 text-[9px] text-muted">solution.py</span>
        <span className="rounded border border-[rgb(var(--accent)/0.3)] bg-[rgb(var(--accent)/0.1)] px-1.5 py-0.5 text-[9px] text-spark">
          Python 3
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-[9px] text-muted">
          <span className="pulse-dot scale-75" /> 2 editing
        </span>
      </div>
      {lines.map(([indent, rest], index) => (
        <div key={index} className="flex gap-3">
          <span className="w-4 select-none text-right text-[9px] text-muted/50">{index + 1}</span>
          <span>
            <span className="text-[#c792ea]">{indent}</span>
            <span className={rest.includes('return') || rest.includes('for') ? 'text-[#82aaff]' : 'text-[#d6deeb]'}>
              {rest}
            </span>
          </span>
        </div>
      ))}
      {/* remote caret */}
      <span className="absolute left-[196px] top-[124px] h-[15px] w-[2px] bg-[#ffb703]">
        <span className="absolute -top-4 left-0 whitespace-nowrap rounded bg-[#ffb703] px-1 text-[8px] font-semibold text-black">
          Grace
        </span>
      </span>
      {isSpark ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(60% 40% at 70% 90%, rgb(var(--accent)/0.08), transparent 70%)' }}
        />
      ) : null}
    </div>
  );
}

function VideoPane() {
  return (
    <div className="hidden border-l border-hairline/70 p-3 md:block">
      <div className="relative overflow-hidden rounded-lg border border-hairline bg-[rgb(var(--bg-base)/0.85)] p-3">
        <div className="flex items-center justify-between">
          <SparkLogo size={18} withWordmark={false} animated={false} />
          <span className="text-[8px] uppercase tracking-wider text-muted">Ada L.</span>
        </div>
        <div className="mt-3 flex items-end gap-[3px]" aria-hidden>
          {[0.3, 0.6, 0.9, 0.45, 0.75, 0.35, 0.85, 0.55, 0.25, 0.7, 0.4, 0.65].map((h, i) => (
            <span
              key={i}
              className="w-[3px] rounded-sm"
              style={{
                height: `${h * 26}px`,
                background: 'linear-gradient(to top, rgb(var(--accent)/0.35), rgb(var(--accent)))',
              }}
            />
          ))}
        </div>
        <p className="mt-2 font-mono text-[8px] text-muted">-31ms · 48 kHz</p>
      </div>
      <div className="mt-2 flex gap-1.5">
        {[Mic, Video, MonitorPlay].map((Icon, index) => (
          <span
            key={index}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-hairline bg-[rgb(var(--bg-elevated)/0.7)]"
          >
            <Icon className="h-3 w-3 text-muted" />
          </span>
        ))}
      </div>
      <div className="mt-3 rounded-lg border border-hairline/70 p-2">
        <p className="text-[9px] font-semibold uppercase tracking-wider text-muted">Chat</p>
        <p className="mt-1 text-[10px] leading-relaxed text-ink/80">
          <span className="font-semibold text-spark">Ada:</span> Try the edge case with duplicates.
        </p>
      </div>
    </div>
  );
}

export default Hero;
