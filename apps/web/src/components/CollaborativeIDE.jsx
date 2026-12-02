'use client';

// ─────────────────────────────────────────────────────────────────────────────
// CollaborativeIDE — the full editor shell.
//
//   ┌ toolbars ────────────────────────────────────────────────┐
//   │ files │ tabs + Monaco                          │ presence │
//   ├──────────────────────────────────────────────────────────┤
//   │ terminal                                                 │
//   └──────────────────────────────────────────────────────────┘
//
// Owns: file tabs, local edit pipeline, remote doc application, command palette,
// formatting, zip export, run execution and the keyboard shortcuts.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileCode2, Loader2, TerminalSquare, Trash2 } from 'lucide-react';
import { CodeEditor } from '@/components/ide/CodeEditor';
import { FileExplorer } from '@/components/ide/FileExplorer';
import { EditorToolbar } from '@/components/ide/EditorToolbar';
import { TerminalPanel } from '@/components/ide/TerminalPanel';
import { CommandPalette } from '@/components/ide/CommandPalette';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { api } from '@/lib/api';
import { formatCode, codeStats } from '@/lib/formatCode';
import { downloadProject } from '@/lib/downloadProject';
import { LANGUAGES, getLanguage, languageByExtension } from 'sparkpad-shared/languages';
import { cn, colorFromString } from '@/lib/utils';

export function CollaborativeIDE({
  files = [],
  activeFileId,
  onSelectFile,
  onCursor,
  remoteCursors = {},
  mySocketId,
  presence = [],
  onEdit,
  getContent,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onChangeLanguage,
  roomCode,
  token,
  runs = [],
  onRunResult,
  readOnly = false,
  sandboxMode = false,
  syncState = 'synced',
  onDownloadFallback,
}) {
  const toast = useToast();
  const { prefs, setPref, isSpark } = useTheme();
  const editorRef = useRef(null);

  const [doc, setDoc] = useState('');
  const [stdin, setStdin] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [dirty, setDirty] = useState(false);

  const activeFile = files.find((f) => f.id === activeFileId) || files[0] || null;
  const language = activeFile?.language || 'python';
  const languageMeta = getLanguage(language);
  const executable = Boolean(languageMeta.judge0Id);

  // ── Keep the visible doc in sync with the active file ─────────────────────
  useEffect(() => {
    if (!activeFileId) return;
    const content = getContent?.(activeFileId) ?? '';
    setDoc(content);
    setDirty(false);
  }, [activeFileId, getContent]);

  // Remote ops and resyncs arrive as window events from the room session.
  useEffect(() => {
    const handleRemote = (event) => {
      const { doc: next, fileId } = event.detail || {};
      // `activeFileId` can still be null when the first patch lands (the files
      // list arrives a tick before the selection settles), and treating that as
      // a mismatch dropped the peer's entire document — the editor looked dead
      // while the other side was typing into it. Only ignore a patch that
      // genuinely belongs to a *different*, known file.
      if (fileId && activeFileId && fileId !== activeFileId) return;
      setDoc(next ?? '');
    };
    const handlePush = () => {
      // A problem was pushed: the file content follows through code:op, but the
      // language may have changed, so refresh the doc on the next tick.
      setTimeout(() => setDoc(getContent?.(activeFileId) ?? ''), 60);
    };
    window.addEventListener('sparkpad:remote-doc', handleRemote);
    window.addEventListener('sparkpad:problem-pushed', handlePush);
    return () => {
      window.removeEventListener('sparkpad:remote-doc', handleRemote);
      window.removeEventListener('sparkpad:problem-pushed', handlePush);
    };
  }, [activeFileId, getContent]);

  // ── Local edits ───────────────────────────────────────────────────────────
  const handleChange = useCallback(
    (next) => {
      setDoc(next);
      setDirty(true);
      onEdit?.(next, activeFileId);
      // The badge settles once the engine acknowledges (handled upstream).
      setTimeout(() => setDirty(false), 900);
    },
    [onEdit, activeFileId],
  );

  // ── Run ───────────────────────────────────────────────────────────────────
  const run = useCallback(async () => {
    if (running) return;
    if (!executable) {
      toast.warning('Preview-only language', `${languageMeta.label} can be previewed but not executed.`);
      return;
    }
    const source = getContent?.(activeFileId) ?? doc;
    if (!source.trim()) {
      toast.warning('Nothing to run', 'Write some code first.');
      return;
    }
    setRunning(true);
    setTerminalOpen(true);
    setResult(null);
    try {
      const payload = await api.execute({ language, source, stdin, roomCode });
      setResult(payload);
      onRunResult?.(payload);
      if (payload.exitCode !== 0 && payload.stderr) {
        toast.error('Run finished with errors', payload.stderr.split('\n')[0].slice(0, 120));
      }
    } catch (error) {
      const failure = {
        stdout: '',
        stderr: error.message,
        exitCode: 1,
        timeMs: 0,
        memoryKb: 0,
        engine: 'none',
        language,
        ranAt: Date.now(),
      };
      setResult(failure);
      onRunResult?.(failure);
      toast.error('Execution failed', error.message);
    } finally {
      setRunning(false);
    }
  }, [running, executable, languageMeta.label, getContent, activeFileId, doc, language, stdin, roomCode, onRunResult, toast]);

  // Global run shortcut (also fired from Monaco's own keybinding).
  useEffect(() => {
    const onRun = () => run();
    const onFormat = () => handleFormat();
    const onSave = () => toast.info('Workspace saved', 'Changes sync automatically to the room.');
    window.addEventListener('sparkpad:run', onRun);
    window.addEventListener('sparkpad:format', onFormat);
    window.addEventListener('sparkpad:save', onSave);
    return () => {
      window.removeEventListener('sparkpad:run', onRun);
      window.removeEventListener('sparkpad:format', onFormat);
      window.removeEventListener('sparkpad:save', onSave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  // Command palette shortcut.
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        setPaletteOpen(true);
      }
      if ((event.metaKey || event.ctrlKey) && event.key === '`') {
        event.preventDefault();
        setTerminalOpen((v) => !v);
      }
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        run();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [run]);

  // ── Format ────────────────────────────────────────────────────────────────
  const handleFormat = useCallback(() => {
    if (readOnly) return;
    const current = getContent?.(activeFileId) ?? doc;
    const formatted = formatCode(current, language, prefs.editorTabSize);
    if (formatted === current) {
      toast.info('Already formatted', 'Nothing to change.');
      return;
    }
    setDoc(formatted);
    onEdit?.(formatted, activeFileId);
    toast.success('Formatted', `${languageMeta.label} reindented.`);
  }, [getContent, activeFileId, doc, language, prefs.editorTabSize, onEdit, toast, languageMeta.label, readOnly]);

  // ── Download ──────────────────────────────────────────────────────────────
  const handleDownload = useCallback(async () => {
    const bundle = files.map((file) => ({
      name: file.name,
      language: file.language,
      content: getContent?.(file.id) ?? '',
    }));
    try {
      await downloadProject({
        files: bundle,
        title: roomCode ? `sparkpad-${roomCode}` : 'sparkpad-session',
        roomCode,
        runs,
      });
      toast.success('Project downloaded', `${bundle.length} file${bundle.length === 1 ? '' : 's'} zipped.`);
    } catch (error) {
      onDownloadFallback?.(bundle);
      toast.error('Download failed', error.message);
    }
  }, [files, getContent, roomCode, runs, toast, onDownloadFallback]);

  const handleLanguageChange = useCallback(
    (nextLanguage) => {
      if (readOnly || !activeFile) return;
      onChangeLanguage?.(activeFile.id, nextLanguage);
    },
    [activeFile, onChangeLanguage, readOnly],
  );

  const stats = useMemo(() => codeStats(doc), [doc]);
  const collaborators = presence.filter((p) => p.socketId !== mySocketId);

  const commands = useMemo(
    () => [
      { id: 'run', label: 'Run code', group: 'Execution', keys: '⌘↵', icon: TerminalSquare, run },
      ...(!readOnly
        ? [{ id: 'format', label: 'Format document', group: 'Editor', run: handleFormat }]
        : []),
      { id: 'palette', label: 'Show command palette', group: 'Editor', keys: '⇧⌘P', run: () => setPaletteOpen(true) },
      { id: 'terminal', label: terminalOpen ? 'Hide terminal' : 'Show terminal', group: 'View', run: () => setTerminalOpen((v) => !v) },
      { id: 'explorer', label: explorerOpen ? 'Hide file explorer' : 'Show file explorer', group: 'View', run: () => setExplorerOpen((v) => !v) },
      { id: 'wrap', label: prefs.wordWrap ? 'Disable word wrap' : 'Enable word wrap', group: 'View', run: () => setPref('wordWrap', !prefs.wordWrap) },
      { id: 'minimap', label: prefs.minimap ? 'Hide minimap' : 'Show minimap', group: 'View', run: () => setPref('minimap', !prefs.minimap) },
      { id: 'font-up', label: 'Increase font size', group: 'View', run: () => setPref('editorFontSize', Math.min(28, prefs.editorFontSize + 1)) },
      { id: 'font-down', label: 'Decrease font size', group: 'View', run: () => setPref('editorFontSize', Math.max(10, prefs.editorFontSize - 1)) },
      { id: 'vim', label: prefs.keybinding === 'vim' ? 'Disable Vim mode' : 'Enable Vim mode', group: 'Keybindings', run: () => setPref('keybinding', prefs.keybinding === 'vim' ? 'standard' : 'vim') },
      { id: 'download', label: 'Download project as .zip', group: 'Export', icon: Download, run: handleDownload },
      ...(readOnly
        ? []
        : [{ id: 'new-file', label: 'New file', group: 'Files', icon: FileCode2, run: () => onCreateFile?.(`untitled${languageMeta.extension}`, languageMeta.id) }]),
      ...(readOnly
        ? []
        : LANGUAGES.filter((l) => l.id !== language).map((l) => ({
            id: `lang-${l.id}`,
            label: `Switch language to ${l.label}`,
            group: 'Language',
            run: () => handleLanguageChange(l.id),
          }))),
    ],
    [
      run,
      handleFormat,
      terminalOpen,
      explorerOpen,
      prefs.wordWrap,
      prefs.keybinding,
      prefs.editorFontSize,
      prefs.minimap,
      setPref,
      handleDownload,
      readOnly,
      onCreateFile,
      languageMeta,
      language,
      handleLanguageChange,
    ],
  );

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <EditorToolbar
        language={language}
        onLanguageChange={handleLanguageChange}
        fontSize={prefs.editorFontSize}
        onFontChange={(value) => setPref('editorFontSize', value)}
        keybinding={prefs.keybinding}
        onKeybindingChange={(value) => setPref('keybinding', value)}
        wordWrap={prefs.wordWrap}
        onToggleWrap={() => setPref('wordWrap', !prefs.wordWrap)}
        minimap={prefs.minimap}
        onToggleMinimap={() => setPref('minimap', !prefs.minimap)}
        onFormat={handleFormat}
        onDownload={handleDownload}
        onOpenPalette={() => setPaletteOpen(true)}
        onRun={run}
        running={running}
        // The room owns this decision (see room/[roomId]/page.jsx): without a
        // server the editor still syncs peer-to-peer, so forcing `offline` here
        // would tell the user their typing is not reaching anyone while it is.
        syncState={syncState}
        dirty={dirty}
        readOnly={readOnly}
      />

      <div className="flex min-h-0 flex-1">
        {/* Explorer */}
        {explorerOpen ? (
          <aside className="hidden w-[186px] shrink-0 flex-col border-r border-hairline/70 bg-[rgb(var(--bg-panel)/0.5)] md:flex">
            <FileExplorer
              files={files}
              activeFileId={activeFileId}
              presence={presence}
              mySocketId={mySocketId}
              onSelect={onSelectFile}
              onCreate={onCreateFile}
              onRename={onRenameFile}
              onDelete={onDeleteFile}
              readOnly={readOnly}
            />
          </aside>
        ) : null}

        {/* Editor column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* File tabs */}
          <div className="flex h-9 items-stretch overflow-x-auto border-b border-hairline/60 bg-[rgb(var(--bg-base)/0.35)]">
            {files.map((file) => {
              const active = file.id === activeFileId;
              const meta = LANGUAGES.find((l) => l.id === file.language);
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => onSelectFile?.(file.id)}
                  className={cn(
                    'group relative flex shrink-0 items-center gap-1.5 border-r border-hairline/50 px-3 text-[11px] transition',
                    active ? 'bg-[rgb(var(--bg-surface)/0.8)] text-ink' : 'text-muted hover:bg-white/[0.03] hover:text-ink',
                  )}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta?.tint || '#8b98ad' }} />
                  <span className="font-mono">{file.name}</span>
                  {!readOnly && files.length > 1 ? (
                    <span
                      role="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFile?.(file.id);
                      }}
                      className="ml-0.5 rounded p-0.5 opacity-0 transition hover:bg-danger/20 hover:text-danger group-hover:opacity-100"
                      title="Delete file"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </span>
                  ) : null}
                  {active ? (
                    <span
                      aria-hidden
                      className="absolute inset-x-0 bottom-0 h-[2px]"
                      style={{ background: 'linear-gradient(90deg, rgb(var(--accent)), rgb(var(--accent-4)))' }}
                    />
                  ) : null}
                </button>
              );
            })}
            <div className="ml-auto flex items-center gap-1.5 px-2.5">
              {collaborators.slice(0, 4).map((person) => (
                <span
                  key={person.socketId}
                  className="relative flex h-4 items-center gap-1 rounded-full px-1.5 text-[8.5px] font-semibold text-[#04140f]"
                  style={{ background: colorFromString(person.name).solid }}
                  title={`${person.name} · ${person.role}`}
                >
                  {person.name.split(' ')[0]}
                </span>
              ))}
            </div>
          </div>

          {/* Monaco */}
          <div className="relative min-h-0 flex-1">
            {activeFile ? (
              <CodeEditor
                ref={editorRef}
                value={doc}
                language={language}
                filePath={activeFile.name}
                onChange={handleChange}
                onCursor={onCursor}
                remoteCursors={remoteCursors}
                mySocketId={mySocketId}
                fontSize={prefs.editorFontSize}
                tabSize={prefs.editorTabSize}
                minimap={prefs.minimap}
                wordWrap={prefs.wordWrap}
                keybinding={prefs.keybinding}
                readOnly={readOnly}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Preparing workspace…
              </div>
            )}

            {/* preview-only notice */}
            {!executable ? (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-amber/40 bg-amber/10 px-3 py-1 text-[10px] font-medium text-amber backdrop-blur">
                {languageMeta.label} · preview only — switch language to execute
              </div>
            ) : null}
          </div>

          {/* Status bar */}
          <div className="flex h-6 items-center gap-3 border-t border-hairline/60 bg-[rgb(var(--bg-base)/0.5)] px-2.5 text-[9.5px] text-muted">
            <span className="font-mono">Ln {stats.lines} · {stats.chars} chars</span>
            <span className="hidden sm:inline">{languageMeta.label}</span>
            <span className="hidden md:inline">UTF-8</span>
            <span className="hidden md:inline">Spaces: {prefs.editorTabSize}</span>
            {isSpark ? <span className="hidden text-spark lg:inline">spark mode</span> : null}
            <button
              type="button"
              onClick={() => setTerminalOpen((v) => !v)}
              className="ml-auto inline-flex items-center gap-1 transition hover:text-ink"
            >
              <TerminalSquare className="h-3 w-3" /> terminal
            </button>
          </div>
        </div>
      </div>

      <TerminalPanel
        open={terminalOpen}
        onClose={() => setTerminalOpen(false)}
        onRun={run}
        running={running}
        result={result}
        history={runs}
        language={language}
        executable={executable}
        stdin={stdin}
        onStdinChange={setStdin}
        onClear={() => setResult(null)}
        sandboxMode={sandboxMode}
      />

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />
    </div>
  );
}

export default CollaborativeIDE;
