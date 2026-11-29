'use client';

// Offline fallback workspace used when the realtime engine cannot be reached.
// It keeps the IDE, local execution and notes usable so the app never dies on a
// flaky network — edits simply stay in this browser.
import { boilerplateFor, getLanguage } from '../../shared/languages.mjs';

const SANDBOX_KEY = 'sparkpad:sandbox-files';

export function getSandboxFallback({ language = 'python', title = 'Local sandbox' } = {}) {
  const lang = getLanguage(language);
  let files = null;

  try {
    const raw = window.localStorage.getItem(SANDBOX_KEY);
    if (raw) files = JSON.parse(raw);
  } catch {
    files = null;
  }

  if (!Array.isArray(files) || files.length === 0) {
    files = [
      {
        id: 'sandbox-solution',
        name: `solution${lang.extension}`,
        language: lang.id,
        content: boilerplateFor(lang.id),
      },
      {
        id: 'sandbox-notes',
        name: 'notes.md',
        language: 'markdown',
        content: boilerplateFor('markdown'),
      },
    ];
  }

  return { title, files };
}

export function saveSandboxFile(fileId, content) {
  try {
    const raw = window.localStorage.getItem(SANDBOX_KEY);
    const files = raw ? JSON.parse(raw) : [];
    const next = files.map((f) => (f.id === fileId ? { ...f, content } : f));
    window.localStorage.setItem(SANDBOX_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota errors */
  }
}

export default getSandboxFallback;
