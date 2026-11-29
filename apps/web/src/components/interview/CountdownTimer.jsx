'use client';

// Shared interview countdown. Derives the remaining time from the server's
// authoritative snapshot + a locally ticked clock, so both panes agree.
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from '@/lib/motion';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { cn, formatDuration } from '@/lib/utils';

export function CountdownTimer({ timer, role, onControl }) {
  const [now, setNow] = useState(() => Date.now());
  const baseRef = useRef({ remaining: timer?.remainingSeconds ?? 0, at: Date.now(), running: Boolean(timer?.running) });

  useEffect(() => {
    if (!timer) return;
    baseRef.current = {
      remaining: timer.remainingSeconds ?? 0,
      at: Date.now(),
      running: Boolean(timer.running),
    };
    setNow(Date.now());
  }, [timer]);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const remaining = useMemo(() => {
    const base = baseRef.current;
    if (!base.running) return base.remaining;
    const elapsed = Math.floor((now - base.at) / 1000);
    return Math.max(0, base.remaining - elapsed);
  }, [now]);

  const duration = timer?.durationSeconds || 45 * 60;
  const progress = Math.max(0, Math.min(1, remaining / Math.max(1, duration)));
  const critical = remaining <= 60;
  const warning = remaining <= 300 && !critical;
  const isInterviewer = role === 'interviewer';

  const accent = critical ? 'rgb(var(--danger))' : warning ? 'rgb(var(--warning))' : 'rgb(var(--accent))';

  return (
    <div className="flex items-center gap-2">
      <div className="relative flex items-center gap-1.5 rounded-lg border border-hairline bg-[rgb(var(--bg-elevated)/0.6)] px-2 py-1">
        <Timer className={cn('h-3 w-3', critical ? 'text-danger' : warning ? 'text-amber' : 'text-muted')} />
        <motion.span
          key={remaining}
          initial={{ opacity: 0.6 }}
          animate={{ opacity: 1 }}
          className={cn(
            'font-mono text-[11px] font-semibold tabular-nums',
            critical ? 'text-danger' : warning ? 'text-amber' : 'text-ink',
          )}
        >
          {formatDuration(remaining)}
        </motion.span>
        {critical && remaining > 0 ? (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-lg"
            animate={{ boxShadow: ['0 0 0 0 rgb(var(--danger)/0.5)', '0 0 0 3px rgb(var(--danger)/0)'] }}
            transition={{ duration: 1.2, repeat: Infinity }}
          />
        ) : null}
      </div>

      {/* progress rail */}
      <div className="hidden h-1 w-16 overflow-hidden rounded-full bg-[rgb(var(--border))] lg:block" aria-hidden>
        <div
          className="h-full rounded-full transition-[width] duration-1000 ease-linear"
          style={{ width: `${progress * 100}%`, background: accent, boxShadow: `0 0 8px ${accent}` }}
        />
      </div>

      {isInterviewer ? (
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onControl?.(timer?.running ? 'pause' : 'start', duration)}
            className="rounded p-1 text-muted transition hover:bg-white/5 hover:text-ink"
            aria-label={timer?.running ? 'Pause timer' : 'Start timer'}
            title={timer?.running ? 'Pause' : 'Start'}
          >
            {timer?.running ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={() => onControl?.('reset', duration)}
            className="rounded p-1 text-muted transition hover:bg-white/5 hover:text-ink"
            aria-label="Reset timer"
            title="Reset"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default CountdownTimer;
