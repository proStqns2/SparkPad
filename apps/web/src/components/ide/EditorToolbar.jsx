'use client';

// Editor toolbar: language, font size, keybindings, format, download, palette.
import { AnimatePresence, motion } from '@/lib/motion';
import {
  AlignLeft,
  ChevronDown,
  Command,
  Download,
  Loader2,
  Map,
  Minus,
  Play,
  Plus,
  Sparkles,
  Type,
  Wand2,
} from 'lucide-react';
import { useState } from 'react';
import { LANGUAGES } from 'sparkpad-shared/languages';
import { Tooltip } from '@/components/ui/Tooltip';

export function EditorToolbar({
  language,
  onLanguageChange,
  fontSize,
  onFontChange,
  keybinding,
  onKeybindingChange,
  wordWrap,
  onToggleWrap,
  minimap,
  onToggleMinimap,
  onFormat,
  onDownload,
  onOpenPalette,
  onRun,
  running,
  syncState,
  dirty,
  readOnly = false,
}) {
  const [keybindOpen, setKeybindOpen] = useState(false);
  const current = LANGUAGES.find((l) => l.id === language) || LANGUAGES[0];

  return (
    <div className="flex h-11 items-center gap-1.5 border-b border-hairline/70 bg-[rgb(var(--bg-panel)/0.6)] px-2.5">
      {/* Language selector */}
      <div className="relative">
        <select
          value={language}
          onChange={(e) => onLanguageChange?.(e.target.value)}
          disabled={readOnly}
          className="h-7 cursor-pointer appearance-none rounded-md border border-hairline bg-[rgb(var(--bg-elevated)/0.7)] pl-2 pr-6 text-[11px] font-medium text-ink outline-none transition hover:border-[rgb(var(--accent)/0.4)] disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Editor language"
        >
          {LANGUAGES.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted" />
      </div>

      <span
        className="hidden rounded px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide sm:inline"
        style={{ background: `${current.tint}22`, color: current.tint }}
      >
        {current.short}
      </span>

      <div className="mx-1 h-4 w-px bg-hairline/70" />

      {/* Font size */}
      <div className="flex items-center gap-0.5">
        <Tooltip label="Smaller text">
          <button
            type="button"
            onClick={() => onFontChange?.(Math.max(10, fontSize - 1))}
            className="rounded p-1 text-muted transition hover:bg-white/5 hover:text-ink"
            aria-label="Decrease font size"
          >
            <Minus className="h-3 w-3" />
          </button>
        </Tooltip>
        <span className="flex w-6 items-center justify-center gap-0.5 font-mono text-[10px] text-muted">
          <Type className="h-2.5 w-2.5" />
          {fontSize}
        </span>
        <Tooltip label="Larger text">
          <button
            type="button"
            onClick={() => onFontChange?.(Math.min(28, fontSize + 1))}
            className="rounded p-1 text-muted transition hover:bg-white/5 hover:text-ink"
            aria-label="Increase font size"
          >
            <Plus className="h-3 w-3" />
          </button>
        </Tooltip>
      </div>

      <div className="mx-1 hidden h-4 w-px bg-hairline/70 sm:block" />

      {/* Keybinding */}
      <div className="relative hidden sm:block">
        <button
          type="button"
          onClick={() => setKeybindOpen((v) => !v)}
          className="flex h-7 items-center gap-1 rounded-md border border-hairline bg-[rgb(var(--bg-elevated)/0.5)] px-2 text-[10px] font-medium uppercase tracking-wide text-muted transition hover:text-ink"
          aria-haspopup="menu"
          aria-expanded={keybindOpen}
        >
          {keybinding === 'vim' ? 'vim' : keybinding === 'emacs' ? 'emacs' : 'default'}
          <ChevronDown className="h-2.5 w-2.5" />
        </button>
        <AnimatePresence>
          {keybindOpen ? (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setKeybindOpen(false)} aria-hidden />
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="absolute left-0 z-20 mt-1 w-36 rounded-lg border border-hairline bg-[rgb(var(--bg-panel)/0.98)] p-1 shadow-panel"
              >
                {[
                  { id: 'standard', label: 'Default' },
                  { id: 'vim', label: 'Vim' },
                  { id: 'emacs', label: 'Emacs' },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      onKeybindingChange?.(option.id);
                      setKeybindOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-[11px] transition ${
                      keybinding === option.id ? 'bg-[rgb(var(--accent)/0.12)] text-spark' : 'text-muted hover:bg-white/5'
                    }`}
                  >
                    {option.label}
                    {keybinding === option.id ? <span>✓</span> : null}
                  </button>
                ))}
              </motion.div>
            </>
          ) : null}
        </AnimatePresence>
      </div>

      <Tooltip label={wordWrap ? 'Disable word wrap' : 'Enable word wrap'}>
        <button
          type="button"
          onClick={onToggleWrap}
          className={`rounded p-1 transition hover:bg-white/5 ${wordWrap ? 'text-spark' : 'text-muted hover:text-ink'}`}
          aria-pressed={wordWrap}
          aria-label="Toggle word wrap"
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </button>
      </Tooltip>

      <Tooltip label={minimap ? 'Hide minimap' : 'Show minimap'}>
        <button
          type="button"
          onClick={onToggleMinimap}
          className={`hidden rounded p-1 transition hover:bg-white/5 sm:block ${minimap ? 'text-spark' : 'text-muted hover:text-ink'}`}
          aria-pressed={minimap}
          aria-label="Toggle minimap"
        >
          <Map className="h-3.5 w-3.5" />
        </button>
      </Tooltip>

      <Tooltip label="Format document">
        <button
          type="button"
          onClick={onFormat}
          disabled={readOnly}
          className="rounded p-1 text-muted transition hover:bg-white/5 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Format document"
        >
          <Wand2 className="h-3.5 w-3.5" />
        </button>
      </Tooltip>

      <div className="ml-auto flex items-center gap-1.5">
        {/* sync badge */}
        <span className="hidden items-center gap-1.5 text-[9.5px] text-muted md:flex">
          {syncState === 'synced' ? (
            <>
              <Sparkles className="h-3 w-3 text-success" /> synced
            </>
          ) : syncState === 'peer' ? (
            <>
              <Sparkles className="h-3 w-3 text-success" /> peer sync
            </>
          ) : syncState === 'pending' ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-amber" /> syncing
            </>
          ) : (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-danger" /> offline
            </>
          )}
          {dirty ? <span className="text-amber">·</span> : null}
        </span>

        <Tooltip label="Command palette">
          <button
            type="button"
            onClick={onOpenPalette}
            className="hidden items-center gap-1 rounded-md border border-hairline px-1.5 py-1 text-[10px] text-muted transition hover:text-ink sm:flex"
            aria-label="Open command palette"
          >
            <Command className="h-3 w-3" />
            <span className="font-mono">⇧P</span>
          </button>
        </Tooltip>

        <Tooltip label="Download project (.zip)">
          <button
            type="button"
            onClick={onDownload}
            className="rounded p-1 text-muted transition hover:bg-white/5 hover:text-ink"
            aria-label="Download project"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </Tooltip>

        <button
          type="button"
          onClick={onRun}
          disabled={running}
          className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[rgb(var(--accent))] px-2.5 text-[11px] font-semibold text-[#04140f] transition hover:brightness-110 disabled:opacity-50"
        >
          {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
          Run
        </button>
      </div>
    </div>
  );
}

export default EditorToolbar;
