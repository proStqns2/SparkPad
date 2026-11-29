'use client';

// ─────────────────────────────────────────────────────────────────────────────
// ThemeContext — owns the Obsidian ↔ Spark Paid theme switch.
//
// • Persists to localStorage, mirrors into `data-theme` on <html> so every CSS
//   variable flips in one paint, and syncs to Supabase when signed in.
// • Also owns UI density preferences that the IDE reads (font size, vim mode).
// ─────────────────────────────────────────────────────────────────────────────
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

const STORAGE_KEY = 'sparkpad:theme';
const PREFS_KEY = 'sparkpad:prefs';

export const THEMES = {
  obsidian: {
    id: 'obsidian',
    label: 'Obsidian',
    blurb: 'Clean developer dark',
  },
  spark: {
    id: 'spark',
    label: 'Spark Paid',
    blurb: 'Digital Core edition',
  },
};

const DEFAULT_PREFS = {
  editorFontSize: 14,
  editorTabSize: 2,
  keybinding: 'standard', // 'standard' | 'vim' | 'emacs'
  minimap: true,
  wordWrap: false,
  lineNumbers: 'on',
  autoFormatOnSave: true,
  reduceMotion: false,
  sounds: false,
};

const ThemeContext = createContext(null);

function readPrefs() {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function ThemeProvider({ children, persistTheme }) {
  const [theme, setThemeState] = useState('obsidian');
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [mounted, setMounted] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const switchTimer = useRef(null);

  // Hydrate from localStorage once on the client.
  useEffect(() => {
    let stored = 'obsidian';
    try {
      stored = window.localStorage.getItem(STORAGE_KEY) || 'obsidian';
    } catch {
      /* private mode */
    }
    if (!THEMES[stored]) stored = 'obsidian';
    setThemeState(stored);
    setPrefs(readPrefs());
    setMounted(true);
  }, []);

  // Reflect the theme on <html> for CSS + Monaco + scrollbars.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = 'dark';
  }, [theme]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.reduceMotion = prefs.reduceMotion ? 'true' : 'false';
  }, [prefs.reduceMotion]);

  const setTheme = useCallback(
    (next) => {
      const value = typeof next === 'function' ? next(theme) : next;
      if (!THEMES[value] || value === theme) return;
      setThemeState(value);
      setIsSwitching(true);
      if (switchTimer.current) clearTimeout(switchTimer.current);
      switchTimer.current = setTimeout(() => setIsSwitching(false), 620);
      try {
        window.localStorage.setItem(STORAGE_KEY, value);
      } catch {
        /* ignore quota / private mode */
      }
      // Fire-and-forget persistence to the profile row.
      persistTheme?.(value);
    },
    [theme, persistTheme],
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'spark' ? 'obsidian' : 'spark');
  }, [setTheme, theme]);

  const setPref = useCallback((key, value) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_PREFS);
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(DEFAULT_PREFS));
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      isSpark: theme === 'spark',
      isSwitching,
      mounted,
      prefs,
      setPref,
      resetPrefs,
      monacoTheme: theme === 'spark' ? 'sparkpad-spark' : 'sparkpad-obsidian',
    }),
    [theme, setTheme, toggleTheme, isSwitching, mounted, prefs, setPref, resetPrefs],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}

export default ThemeContext;
