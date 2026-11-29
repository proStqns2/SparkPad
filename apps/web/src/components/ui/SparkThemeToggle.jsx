'use client';

// ─────────────────────────────────────────────────────────────────────────────
// The signature "Spark Paid" switch — a glowing HUD pill that morphs the whole
// platform between Obsidian dark and the Digital Core edition.
// ─────────────────────────────────────────────────────────────────────────────
import { motion } from '@/lib/motion';
import { Sparkles, Zap } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

export function SparkThemeToggle({ compact = false, className }) {
  const { isSpark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      role="switch"
      aria-checked={isSpark}
      aria-label={isSpark ? 'Switch to Obsidian theme' : 'Switch to Spark Paid theme'}
      title={isSpark ? 'Spark Paid is on — click for Obsidian' : 'Unlock the Spark Paid edition'}
      className={cn(
        'group relative inline-flex items-center gap-2 overflow-hidden rounded-full border px-3 py-1.5 text-xs font-semibold tracking-wide transition-all duration-500',
        isSpark
          ? 'border-[rgb(var(--accent)/0.55)] bg-[rgb(var(--accent)/0.12)] text-spark shadow-glow'
          : 'border-hairline bg-[rgb(var(--bg-elevated)/0.7)] text-muted hover:border-[rgb(var(--accent)/0.4)] hover:text-ink',
        className,
      )}
      style={{ transitionTimingFunction: 'cubic-bezier(0.16,1,0.3,1)' }}
    >
      {/* animated sheen when active */}
      {isSpark ? (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(115deg, transparent 30%, rgb(var(--accent) / 0.28) 48%, transparent 64%)',
            backgroundSize: '220% 100%',
          }}
          animate={{ backgroundPosition: ['200% 0%', '-60% 0%'] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'linear' }}
        />
      ) : null}

      <span className="relative flex items-center gap-1.5">
        <motion.span
          animate={isSpark ? { rotate: [0, -12, 10, 0], scale: [1, 1.15, 1] } : { rotate: 0, scale: 1 }}
          transition={{ duration: 1.6, repeat: isSpark ? Infinity : 0, repeatDelay: 2.4 }}
          className="inline-flex"
        >
          {isSpark ? <Zap className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
        </motion.span>
        {!compact ? <span className="whitespace-nowrap">{isSpark ? 'Spark Paid' : 'Spark Paid'}</span> : null}
      </span>

      {/* mini switch */}
      <span
        className={cn(
          'relative ml-0.5 inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-500',
          isSpark ? 'bg-[rgb(var(--accent))]' : 'bg-[rgb(var(--border))]',
        )}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
          className={cn(
            'absolute h-3 w-3 rounded-full bg-[rgb(var(--bg-base))] shadow',
            isSpark ? 'left-[13px]' : 'left-0.5',
          )}
        />
      </span>

      {/* corner sparkle in active mode */}
      {isSpark ? (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -right-1 -top-1 h-6 w-6 rounded-full"
          style={{ background: 'radial-gradient(circle, rgb(var(--accent-4) / 0.75), transparent 65%)' }}
          animate={{ opacity: [0.3, 0.95, 0.3], scale: [0.85, 1.15, 0.85] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        />
      ) : null}
    </button>
  );
}

export default SparkThemeToggle;
