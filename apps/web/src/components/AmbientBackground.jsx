'use client';

// Fixed, GPU-cheap atmosphere layers. All of the motion is CSS-only so it costs
// nothing on the JS thread while someone is typing in the editor.
export function AmbientBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Base vignette, present in both themes */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 80% at 50% -10%, rgb(var(--bg-elevated) / 0.85) 0%, transparent 55%), radial-gradient(80% 60% at 12% 100%, rgb(var(--accent-2) / 0.08) 0%, transparent 60%)',
        }}
      />
      <div className="aurora-layer" />
      <div className="spark-grid" />
      <div className="spark-particles" />
      {/* Subtle film grain */}
      <div
        className="absolute inset-0 opacity-[0.035] mix-blend-soft-light"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}

export default AmbientBackground;
