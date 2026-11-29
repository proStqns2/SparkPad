'use client';

// Multi-file workspace sidebar: create, rename, delete, switch language.
import { iconForFile } from '@/lib/icons';
import { TangoIcon } from '@/components/ui/TangoIcon';
import { useState } from 'react';
import { AnimatePresence, motion } from '@/lib/motion';
import {
  ChevronDown,
  FilePlus2,
  FileText,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { LANGUAGES } from '../../../shared/languages.mjs';
import { colorFromString } from '@/lib/utils';

const LANG_TINT = Object.fromEntries(LANGUAGES.map((l) => [l.id, l.tint]));

export function FileExplorer({
  files = [],
  activeFileId,
  presence = [],
  mySocketId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  readOnly = false,
}) {
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [draft, setDraft] = useState({ name: 'untitled.py', language: 'python' });
  const [newName, setNewName] = useState('');

  const authorsByFile = {};
  for (const person of presence) {
    if (!person.fileId || person.socketId === mySocketId) continue;
    (authorsByFile[person.fileId] ||= []).push(person);
  }

  const submitCreate = (event) => {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) return;
    onCreate?.(name, draft.language);
    setCreating(false);
    setDraft({ name: 'untitled.py', language: 'python' });
  };

  const submitRename = (event) => {
    event.preventDefault();
    const name = newName.trim();
    if (name && renaming) onRename?.(renaming.id, name);
    setRenaming(null);
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between px-3 pb-1.5 pt-3">
        <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-muted">Workspace</p>
        {!readOnly ? (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="rounded p-1 text-muted transition hover:bg-white/5 hover:text-ink"
            title="New file"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </header>

      <div className="flex-1 space-y-0.5 overflow-y-auto px-1.5 pb-2">
        <AnimatePresence initial={false}>
          {creating ? (
            <motion.form
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              onSubmit={submitCreate}
              className="mb-1 space-y-1.5 rounded-lg border border-[rgb(var(--accent)/0.35)] bg-[rgb(var(--accent)/0.06)] p-2"
            >
              <input
                autoFocus
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                onKeyDown={(e) => e.key === 'Escape' && setCreating(false)}
                className="w-full rounded border border-hairline bg-[rgb(var(--bg-base)/0.8)] px-1.5 py-1 font-mono text-[11px] text-ink outline-none focus:border-[rgb(var(--accent)/0.5)]"
                placeholder="solution.py"
                aria-label="New file name"
              />
              <select
                value={draft.language}
                onChange={(e) => {
                  const language = LANGUAGES.find((l) => l.id === e.target.value);
                  setDraft((d) => ({
                    ...d,
                    language: language.id,
                    name: d.name.includes('.') ? d.name.replace(/\.[^.]+$/, language.extension) : `untitled${language.extension}`,
                  }));
                }}
                className="w-full rounded border border-hairline bg-[rgb(var(--bg-base)/0.8)] px-1.5 py-1 text-[10px] text-ink outline-none"
                aria-label="New file language"
              >
                {LANGUAGES.map((language) => (
                  <option key={language.id} value={language.id}>
                    {language.label}
                  </option>
                ))}
              </select>
              <div className="flex gap-1">
                <button type="submit" className="flex-1 rounded bg-[rgb(var(--accent))] py-1 text-[10px] font-semibold text-[#04140f]">
                  Create
                </button>
                <button type="button" onClick={() => setCreating(false)} className="rounded px-2 py-1 text-[10px] text-muted">
                  <X className="h-3 w-3" />
                </button>
              </div>
            </motion.form>
          ) : null}
        </AnimatePresence>

        {files.map((file) => {
          const isActive = file.id === activeFileId;
          const collaborators = authorsByFile[file.id] || [];
          const tint = LANG_TINT[file.language] || '#8b98ad';
          return (
            <motion.div key={file.id} layout="position" className="group relative">
              {renaming?.id === file.id ? (
                <form onSubmit={submitRename} className="p-1">
                  <input
                    autoFocus
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onBlur={() => setRenaming(null)}
                    onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
                    className="w-full rounded border border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--bg-base)/0.9)] px-1.5 py-1 font-mono text-[11px] text-ink outline-none"
                    aria-label="Rename file"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelect?.(file.id)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition ${
                    isActive
                      ? 'bg-[rgb(var(--accent)/0.12)] text-ink'
                      : 'text-muted hover:bg-white/[0.04] hover:text-ink'
                  }`}
                  title={file.name}
                >
                  {iconForFile(file.name) ? (
                    <TangoIcon name={iconForFile(file.name)} size="sm" variant="plain" tone="mute" className="shrink-0" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: isActive ? tint : undefined }} />
                  )}
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{file.name}</span>

                  {collaborators.length ? (
                    <span className="flex -space-x-1">
                      {collaborators.slice(0, 2).map((person) => (
                        <span
                          key={person.socketId}
                          className="h-1.5 w-1.5 rounded-full ring-1 ring-[rgb(var(--bg-base))]"
                          style={{ background: colorFromString(person.name).solid }}
                          title={`${person.name} is here`}
                        />
                      ))}
                    </span>
                  ) : null}

                  {!readOnly ? (
                    <span className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenaming(file);
                          setNewName(file.name);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            setRenaming(file);
                            setNewName(file.name);
                          }
                        }}
                        className="rounded p-0.5 hover:bg-white/10"
                        title="Rename"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </span>
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete?.(file.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onDelete?.(file.id);
                        }}
                        className="rounded p-0.5 hover:bg-danger/20 hover:text-danger"
                        title="Delete"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </span>
                    </span>
                  ) : null}
                </button>
              )}
            </motion.div>
          );
        })}
      </div>

      {!readOnly ? (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="mx-1.5 mb-1.5 flex items-center justify-center gap-1 rounded-md border border-dashed border-hairline py-1.5 text-[10px] text-muted transition hover:border-[rgb(var(--accent)/0.4)] hover:text-ink"
        >
          <Plus className="h-3 w-3" /> New file
        </button>
      ) : null}

      <div className="border-t border-hairline/60 px-3 py-2">
        <div className="flex items-center justify-between text-[9px] text-muted">
          <span className="inline-flex items-center gap-1">
            <ChevronDown className="h-2.5 w-2.5" /> {files.length} file{files.length === 1 ? '' : 's'}
          </span>
          <span>{presence.length} online</span>
        </div>
      </div>
    </div>
  );
}

export default FileExplorer;
