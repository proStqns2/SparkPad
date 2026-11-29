'use client';

import { motion } from '@/lib/motion';
import { cn } from '@/lib/utils';

/**
 * Brand mark: an animated bolt inside a pulsing HUD ring. In Spark Paid mode the
 * ring gains a second counter-rotating arc and a stronger glow.
 */
export function SparkLogo({ size = 34, withWordmark = true, className, animated = true }) {
  const ring = size + 10;
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="relative inline-flex items-center justify-center" style={{ width: ring, height: ring }}>
        {/* pulsing halo */}
        {animated ? (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-full"
            style={{ background: 'radial-gradient(circle, rgb(var(--accent) / 0.35) 0%, transparent 70%)' }}
            animate={{ scale: [0.9, 1.18, 0.9], opacity: [0.55, 0.95, 0.55] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          />
        ) : null}

        {/* rotating HUD arc — Spark only */}
        <span
          aria-hidden
          className="spark-only absolute inset-0 rounded-full"
          style={{
            background: 'conic-gradient(from 0deg, transparent 0deg, rgb(var(--accent) / 0.9) 40deg, transparent 90deg, transparent 260deg, rgb(var(--accent-3) / 0.8) 300deg, transparent 340deg)',
            maskImage: 'radial-gradient(circle, transparent 62%, #000 64%)',
            WebkitMaskImage: 'radial-gradient(circle, transparent 62%, #000 64%)',
            animation: 'rotate-hud 6s linear infinite',
          }}
        />

        <span
          className="absolute inset-[3px] rounded-full"
          style={{ border: '1px solid rgb(var(--accent) / 0.35)', background: 'rgb(var(--bg-panel) / 0.9)' }}
        />

        <svg
          width={size * 0.62}
          height={size * 0.62}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden
          className="relative z-10"
        >
          <defs>
            <linearGradient id="spark-bolt" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgb(var(--accent))" />
              <stop offset="100%" stopColor="rgb(var(--accent-4))" />
            </linearGradient>
          </defs>
          <motion.path
            d="M13.5 2 5 14h5.4L9 22l8.7-12h-5.3L13.5 2Z"
            fill="url(#spark-bolt)"
            animate={animated ? { opacity: [0.85, 1, 0.85] } : undefined}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        </svg>
      </span>

      {withWordmark ? (
        <span className="flex flex-col leading-none">
          <span
            className="text-[15px] font-extrabold tracking-tight"
            style={{ fontFamily: 'var(--font-display)', letterSpacing: '-0.02em' }}
          >
            Spark<span className="text-spark">Pad</span>
          </span>
          <span className="spark-only mt-0.5 text-[8px] font-semibold uppercase tracking-[0.32em] text-amber">
            Digital Core
          </span>
        </span>
      ) : null}
    </span>
  );
}

export default SparkLogo;
