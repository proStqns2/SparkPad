'use client';

// Minimal, dependency-free markdown for agent output: headings, bold/italic,
// inline + fenced code, bullet/numbered lists, blockquotes. Built as React
// nodes (never innerHTML), so model output can't inject markup.
import { Fragment } from 'react';

function inline(text, keyPrefix) {
  const nodes = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|_([^_]+)_|\*([^*]+)\*)/g;
  let last = 0;
  let match;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b${index}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c${index}`}
          className="rounded border border-hairline/70 bg-[rgb(var(--bg-elevated)/0.7)] px-1 py-px font-mono text-[0.92em] text-spark"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(
        <em key={`${keyPrefix}-i${index}`} className="italic text-ink/85">
          {token.slice(1, -1)}
        </em>,
      );
    }
    last = match.index + token.length;
    index += 1;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes.map((node, i) => (typeof node === 'string' ? <Fragment key={`${keyPrefix}-t${i}`}>{node}</Fragment> : node));
}

export function MarkdownLite({ text = '' }) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      const buffer = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buffer.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`fence-${i}`}
          className="my-1 overflow-x-auto rounded-md border border-hairline/70 bg-[rgb(var(--bg-base)/0.85)] p-2 font-mono text-[10px] leading-relaxed text-ink/90"
        >
          <code>{buffer.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    if (/^#{1,6}\s/.test(line)) {
      const depth = line.match(/^#+/)[0].length;
      blocks.push(
        <p
          key={`h-${i}`}
          className={depth <= 2 ? 'mt-2 mb-0.5 text-[11.5px] font-bold text-ink' : 'mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted'}
        >
          {inline(line.replace(/^#+\s*/, ''), `h${i}`)}
        </p>,
      );
      i += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const buffer = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buffer.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-1 border-l-2 border-[rgb(var(--accent)/0.4)] pl-2 text-[10px] italic text-muted"
        >
          {inline(buffer.join(' '), `q${i}`)}
        </blockquote>,
      );
      continue;
    }

    if (/^\s*(?:[-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*(?:[-*]|\d+\.)\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*(?:[-*]|\d+\.)\s+/, ''));
        i += 1;
      }
      const Tag = ordered ? 'ol' : 'ul';
      blocks.push(
        <Tag
          key={`l-${i}`}
          className={`my-1 space-y-0.5 pl-3.5 text-[10.5px] leading-relaxed ${ordered ? 'list-decimal' : 'list-disc'}`}
        >
          {items.map((item, index) => (
            <li key={index} className="marker:text-[rgb(var(--accent)/0.7)]">
              {inline(item, `li${i}-${index}`)}
            </li>
          ))}
        </Tag>,
      );
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-[10.5px] leading-relaxed text-ink/90">
        {inline(line, `p${i}`)}
      </p>,
    );
    i += 1;
  }

  return <div className="space-y-0.5">{blocks}</div>;
}

export default MarkdownLite;
