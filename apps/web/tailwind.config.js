/** @type {import('tailwindcss').Config} */
const config = {
  darkMode: ['class', '[data-theme="spark"]'],
  content: [
    './src/app/**/*.{js,jsx,ts,tsx,mdx}',
    './src/components/**/*.{js,jsx,ts,tsx}',
    './src/context/**/*.{js,jsx,ts,tsx}',
    './src/hooks/**/*.{js,jsx,ts,tsx}',
    './src/lib/**/*.{js,jsx,ts,tsx}',
    // Class names in shared domain packages must be scanned too, otherwise
    // Tailwind tree-shakes a token that only they reference.
    '../../packages/shared-types/**/*.{js,mjs,jsx,ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // All colours resolve to CSS variables so the Obsidian <-> Spark Paid
        // theme swap is a pure variable transition (no React re-render).
        base: 'rgb(var(--bg-base) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface) / <alpha-value>)',
        elevated: 'rgb(var(--bg-elevated) / <alpha-value>)',
        panel: 'rgb(var(--bg-panel) / <alpha-value>)',
        hairline: 'rgb(var(--border) / <alpha-value>)',
        ink: 'rgb(var(--text-primary) / <alpha-value>)',
        muted: 'rgb(var(--text-muted) / <alpha-value>)',
        spark: 'rgb(var(--accent) / <alpha-value>)',
        neon: 'rgb(var(--accent-2) / <alpha-value>)',
        violet: 'rgb(var(--accent-3) / <alpha-value>)',
        amber: 'rgb(var(--accent-4) / <alpha-value>)',
        danger: 'rgb(var(--danger) / <alpha-value>)',
        success: 'rgb(var(--success) / <alpha-value>)',
        warning: 'rgb(var(--warning) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
        display: ['var(--font-display)', 'var(--font-sans)', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgb(var(--accent) / 0.28), 0 0 24px -6px rgb(var(--accent) / 0.45)',
        'glow-lg': '0 0 0 1px rgb(var(--accent) / 0.4), 0 0 60px -12px rgb(var(--accent) / 0.65)',
        'glow-violet': '0 0 0 1px rgb(var(--accent-3) / 0.35), 0 0 48px -10px rgb(var(--accent-3) / 0.6)',
        hud: 'inset 0 1px 0 rgb(255 255 255 / 0.06), 0 20px 50px -30px rgb(0 0 0 / 0.9)',
        panel: '0 24px 60px -32px rgb(0 0 0 / 0.85)',
      },
      backgroundImage: {
        'circuit-grid': 'var(--bg-circuit)',
        'spark-sheen': 'linear-gradient(120deg, transparent 20%, rgb(var(--accent) / 0.18) 45%, transparent 70%)',
        'aurora': 'radial-gradient(60% 60% at 20% 10%, rgb(var(--accent-3) / 0.22) 0%, transparent 60%), radial-gradient(50% 50% at 85% 20%, rgb(var(--accent) / 0.18) 0%, transparent 65%), radial-gradient(70% 70% at 50% 100%, rgb(var(--accent-4) / 0.1) 0%, transparent 60%)',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(0.85)', opacity: '0.9' },
          '70%': { transform: 'scale(1.6)', opacity: '0' },
          '100%': { transform: 'scale(1.6)', opacity: '0' },
        },
        float: {
          '0%,100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'scan-line': {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(1200%)' },
        },
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'spin-slow': { to: { transform: 'rotate(360deg)' } },
      },
      animation: {
        'pulse-ring': 'pulse-ring 2.4s cubic-bezier(0.24, 0.6, 0.36, 1) infinite',
        float: 'float 7s ease-in-out infinite',
        shimmer: 'shimmer 3.2s linear infinite',
        'scan-line': 'scan-line 5s linear infinite',
        'fade-up': 'fade-up 0.5s cubic-bezier(0.16, 1, 0.3, 1) both',
        'spin-slow': 'spin-slow 14s linear infinite',
      },
      transitionTimingFunction: {
        spark: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      borderRadius: {
        xl2: '1.15rem',
      },
    },
  },
  plugins: [],
};

export default config;
