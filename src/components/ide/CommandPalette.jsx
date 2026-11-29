'use client';

// Fuzzy command palette (⌘/Ctrl+Shift+P) built for keyboard-only use.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@/lib/motion';
import { Search } from 'lucide-react';

/**
 * @param {object} props
 * @param {boolean} props.open
 * @param {()=>void} props.onClose
 * @param {Array<{id:string,label:string,hint?:string,group?:string,keys?:string,icon?:any,run:()=>void,runnable?:boolean}>} props.commands
 */
export function CommandPalette({ open, onClose, commands }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const available = commands.filter((c) => c.runnable !== false);
    if (!term) return available;
    return available
      .map((command) => {
        const haystack = `${command.label} ${command.group || ''} ${command.hint || ''}`.toLowerCase();
        let score = 0;
        if (haystack.includes(term)) score += 10;
        // subsequence match
        let cursor = 0;
        for (const char of term) {
          const found = haystack.indexOf(char, cursor);
          if (found === -1) return { command, score: -1 };
          score += found === cursor ? 2 : 1;
          cursor = found + 1;
        }
        return { command, score };
      })
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.command);
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setIndex((i) => Math.min(filtered.length - 1, i + 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const command = filtered[index];
        if (command) {
          onClose();
          command.run();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, index, onClose]);

  // Keep the active row visible.
  useEffect(() => {
    const node = listRef.current?.children?.[index];
    node?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  if (typeof document === 'undefined') return null;

  let lastGroup = null;

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[170] flex items-start justify-center p-4 pt-[12vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="absolute inset-0 bg-[rgb(3_5_10/0.6)] backdrop-blur-sm" onClick={onClose} aria-hidden />
          <motion.div
            role="dialog"
            aria-label="Command palette"
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className="relative w-full max-w-xl overflow-hidden rounded-xl border border-hairline bg-[rgb(var(--bg-panel)/0.98)] shadow-glow backdrop-blur-xl"
          >
            <div className="flex items-center gap-2 border-b border-hairline/70 px-3.5 py-3">
              <Search className="h-4 w-4 text-muted" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Run a command…"
                className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted"
                aria-label="Search commands"
              />
              <span className="kbd">esc</span>
            </div>

            <div ref={listRef} className="max-h-[46vh] overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-muted">No matching commands</p>
              ) : (
                filtered.map((command, i) => {
                  const showGroup = command.group && command.group !== lastGroup;
                  lastGroup = command.group;
                  return (
                    <div key={command.id}>
                      {showGroup ? (
                        <p className="px-2.5 pb-1 pt-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-muted/70">
                          {command.group}
                        </p>
                      ) : null}
                      <button
                        type="button"
                        onMouseEnter={() => setIndex(i)}
                        onClick={() => {
                          onClose();
                          command.run();
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                          i === index ? 'bg-[rgb(var(--accent)/0.12)] text-ink' : 'text-muted hover:bg-white/5'
                        }`}
                      >
                        {command.icon ? <command.icon className="h-3.5 w-3.5 shrink-0" /> : null}
                        <span className="text-xs font-medium">{command.label}</span>
                        {command.hint ? <span className="truncate text-[10px] text-muted/80">{command.hint}</span> : null}
                        {command.keys ? <span className="ml-auto shrink-0 font-mono text-[9px] text-muted">{command.keys}</span> : null}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center gap-3 border-t border-hairline/70 px-3.5 py-2 text-[9.5px] text-muted">
              <span className="inline-flex items-center gap-1">
                <span className="kbd">↑</span>
                <span className="kbd">↓</span> navigate
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="kbd">↵</span> run
              </span>
              <span className="ml-auto inline-flex items-center gap-1">
                <span className="kbd">ctrl</span>+<span className="kbd">shift</span>+<span className="kbd">p</span>
              </span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export default CommandPalette;
