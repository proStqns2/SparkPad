'use client';

// Compact real-time microphone level meter (driven by an AnalyserNode).
import { useEffect, useRef } from 'react';

/**
 * @param {object} props
 * @param {number} props.level   0..1 smoothed RMS level
 * @param {boolean} props.active
 * @param {'bars'|'sweep'} [props.variant]
 */
export function MicMeter({ level = 0, active = true, variant = 'sweep', bars = 16, height = 20, className = '' }) {
  const barsRef = useRef([]);
  const seeded = useRef(
    Array.from({ length: bars }, (_, i) => 0.2 + Math.abs(Math.sin(i * 1.7)) * 0.55),
  );

  useEffect(() => {
    if (variant !== 'bars') return;
    const nodes = barsRef.current;
    if (!nodes.length) return;
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (!node) continue;
      const jitter = active ? seeded.current[i] * 0.45 + level * 0.9 : 0.08;
      const target = Math.max(0.08, Math.min(1, jitter + Math.random() * level * 0.35));
      node.style.height = `${Math.round(target * height)}px`;
      node.style.opacity = String(0.45 + target * 0.55);
    }
  }, [level, active, variant, height]);

  if (variant === 'bars') {
    return (
      <div className={`flex items-end gap-[2px] ${className}`} style={{ height }} aria-hidden>
        {Array.from({ length: bars }).map((_, i) => (
          <span
            key={i}
            ref={(node) => {
              barsRef.current[i] = node;
            }}
            className="mic-bar"
            style={{ height: 3, width: 2.5 }}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-full bg-[rgb(var(--border)/0.6)] ${className}`}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level * 100)}
      aria-label="Microphone level"
      style={{ height: 4 }}
    >
      <div
        className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-75 ease-linear"
        style={{
          width: `${Math.max(3, Math.min(100, level * 130))}%`,
          background: active
            ? 'linear-gradient(90deg, rgb(var(--accent) / 0.7), rgb(var(--accent)) , rgb(var(--accent-4)))'
            : 'rgb(var(--border))',
          boxShadow: active ? '0 0 12px rgb(var(--accent) / 0.65)' : 'none',
        }}
      />
    </div>
  );
}

export default MicMeter;
