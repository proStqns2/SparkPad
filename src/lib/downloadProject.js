'use client';

// Bundles the whole room (or local sandbox) into a .zip using JSZip.
import JSZip from 'jszip';
import { downloadBlob, slugify } from '@/lib/utils';
import { LANGUAGES } from '../../shared/languages.mjs';

/**
 * @param {object} args
 * @param {Array<{name:string, content:string, language:string}>} args.files
 * @param {string} [args.title]
 * @param {string} [args.roomCode]
 * @param {string} [args.problemStatement]
 * @param {Array} [args.runs]
 */
export async function downloadProject({ files = [], title = 'sparkpad-session', roomCode, problemStatement, runs = [] }) {
  const zip = new JSZip();
  const root = zip.folder(slugify(title) || 'sparkpad-session');

  for (const file of files) {
    root.file(file.name, file.content ?? '');
  }

  const languageList = [...new Set(files.map((f) => f.language))].map(
    (id) => LANGUAGES.find((l) => l.id === id)?.label || id,
  );

  const readme = [
    `# ${title}`,
    '',
    roomCode ? `SparkPad room: \`${roomCode}\`` : '',
    `Exported: ${new Date().toISOString()}`,
    `Languages: ${languageList.join(', ')}`,
    '',
    '## Files',
    '',
    ...files.map((f) => `- \`${f.name}\` (${f.language})`),
    '',
    problemStatement ? '## Problem statement\n' : '',
    problemStatement || '',
  ]
    .filter(Boolean)
    .join('\n');
  root.file('README.md', readme);

  if (runs.length) {
    const runLog = runs
      .map(
        (run) =>
          `### ${new Date(run.ranAt || Date.now()).toISOString()} · ${run.language}\n\n` +
          `exit=${run.exitCode} time=${run.timeMs}ms memory=${run.memoryKb}KB engine=${run.engine}\n\n` +
          '```\n' +
          (run.stdout || run.stderr || '(no output)') +
          '\n```\n',
      )
      .join('\n');
    root.file('execution-log.md', `# Execution log\n\n${runLog}`);
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  downloadBlob(blob, `${slugify(title) || 'sparkpad-session'}.zip`);
}

export default downloadProject;
