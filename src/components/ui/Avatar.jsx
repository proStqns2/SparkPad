'use client';

import { colorFromString, initialsOf } from '@/lib/utils';

/**
 * Identity avatar with a deterministic per-user colour, optional live ring and
 * mic meter slot.
 */
export function Avatar({ name = 'Guest', src, size = 32, ring = false, speaking = false, role, className = '' }) {
  const colors = colorFromString(name);
  const fontSize = Math.max(10, Math.round(size * 0.38));

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${className}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(140deg, ${colors.solid}, ${colors.soft})`,
        boxShadow: ring
          ? `0 0 0 2px rgb(var(--bg-base)), 0 0 0 ${speaking ? 3 : 2}px ${speaking ? colors.solid : colors.border}`
          : undefined,
      }}
      title={role ? `${name} · ${role}` : name}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full rounded-full object-cover" />
      ) : (
        <span
          className="font-semibold uppercase tracking-wide text-[#050811]"
          style={{ fontSize, lineHeight: 1 }}
        >
          {initialsOf(name)}
        </span>
      )}
      {speaking ? (
        <span
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{ animation: 'pulse-ring 1.6s cubic-bezier(0.24,0.6,0.36,1) infinite', border: `2px solid ${colors.solid}` }}
        />
      ) : null}
    </span>
  );
}

export default Avatar;
