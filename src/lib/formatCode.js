// ─────────────────────────────────────────────────────────────────────────────
// Deterministic, dependency-free "formatters" for the languages used in
// interviews. These intentionally reindent rather than reflow, which is what
// keeps them safe (they never change program semantics).
// ─────────────────────────────────────────────────────────────────────────────

const INDENT_OPENERS = /(:\s*$|\{\s*$|\(\s*$|\[\s*$|\bdo\s*$|\bthen\s*$)/;

export function formatCode(source, language, tabSize = 2) {
  if (!source || !source.trim()) return source;
  switch (language) {
    case 'python':
      return formatPython(source, tabSize);
    case 'javascript':
    case 'typescript':
    case 'java':
    case 'c':
    case 'cpp':
    case 'go':
    case 'rust':
      return formatBraces(source, tabSize);
    case 'json':
      return formatJson(source, tabSize);
    case 'sql':
      return formatSql(source);
    case 'markdown':
      return formatMarkdown(source);
    default:
      return source;
  }
}

export function formatPython(source, tabSize = 4) {
  const unit = ' '.repeat(Math.max(2, Math.min(8, tabSize)));
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let depth = 0;
  let inMultiline = null;

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    const trimmed = line.trim();

    if (inMultiline) {
      out.push(line);
      if (line.includes(inMultiline)) inMultiline = null;
      continue;
    }

    if (!trimmed) {
      out.push('');
      continue;
    }

    if (trimmed.startsWith('#')) {
      out.push(unit.repeat(depth) + trimmed);
      continue;
    }

    const dedent = /^(elif\b|else\b|except\b|finally\b|case\b)/.test(trimmed) || trimmed.startsWith(')') || trimmed.startsWith(']') || trimmed.startsWith('}');
    if (dedent) depth = Math.max(0, depth - 1);

    out.push(unit.repeat(depth) + trimmed);

    // Track string literals so indentation never lands inside a docstring.
    const triple = trimmed.match(/("""|''')/);
    if (triple && (trimmed.split(triple[1]).length - 1) % 2 === 1) {
      inMultiline = triple[1];
      continue;
    }

    if (INDENT_OPENERS.test(trimmed) && !trimmed.startsWith('return') && !trimmed.endsWith('\\')) {
      depth += 1;
    }
  }

  return out.join('\n');
}

export function formatBraces(source, tabSize = 2) {
  const unit = ' '.repeat(Math.max(2, Math.min(8, tabSize)));
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let depth = 0;
  let inBlockComment = false;

  for (const raw of lines) {
    let line = raw.trim();
    if (!line) {
      out.push('');
      continue;
    }

    if (inBlockComment) {
      out.push(unit.repeat(depth) + line);
      if (line.includes('*/')) inBlockComment = false;
      continue;
    }
    if (line.startsWith('/*')) {
      out.push(unit.repeat(depth) + line);
      if (!line.includes('*/')) inBlockComment = true;
      continue;
    }
    // Preprocessor directives stay flush-left.
    if (line.startsWith('#')) {
      out.push(line);
      continue;
    }

    // Leading closers/clauses dedent one level.
    const leadingClosers = (line.match(/^[})\]]+/) || [''])[0].length;
    const clauseDedent = /^(else\b|catch\b|finally\b|\} else|\} catch|\} finally|case\b|default\s*:)/.test(line) ? 1 : 0;
    const indent = Math.max(0, depth - leadingClosers - clauseDedent);

    out.push(unit.repeat(indent) + line);

    // Naive but reliable brace counting that ignores strings and line comments.
    const stripped = line
      .replace(/\/\/.*$/, '')
      .replace(/"(?:[^"\\]|\\.)*"/g, '""')
      .replace(/'(?:[^'\\]|\\.)*'/g, "''")
      .replace(/`(?:[^`\\]|\\.)*`/g, '``');

    const opens = (stripped.match(/\{/g) || []).length;
    const closes = (stripped.match(/\}/g) || []).length;
    depth = Math.max(0, depth + opens - closes);
  }

  return out.join('\n');
}

export function formatJson(source, tabSize = 2) {
  try {
    return JSON.stringify(JSON.parse(source), null, tabSize);
  } catch {
    return source;
  }
}

const SQL_KEYWORDS = [
  'select',
  'from',
  'where',
  'group by',
  'order by',
  'having',
  'limit',
  'left join',
  'right join',
  'inner join',
  'outer join',
  'join',
  'union',
  'insert into',
  'values',
  'update',
  'set',
  'delete from',
];

export function formatSql(source) {
  const collapsed = source.replace(/\s+/g, ' ').trim();
  let formatted = collapsed;
  for (const keyword of SQL_KEYWORDS) {
    const pattern = new RegExp(`\\s+${keyword.replace(/ /g, '\\s+')}\\s+`, 'gi');
    formatted = formatted.replace(pattern, `\n${keyword.toUpperCase()} `);
  }
  return formatted
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

export function formatMarkdown(source) {
  return source
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Rough complexity summary, used by the IDE status bar. */
export function codeStats(source) {
  const lines = source ? source.split('\n').length : 0;
  const chars = source ? source.length : 0;
  const words = source ? source.match(/\b[A-Za-z_][A-Za-z0-9_]*\b/g)?.length ?? 0 : 0;
  return { lines, chars, words };
}
