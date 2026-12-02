// ─────────────────────────────────────────────────────────────────────────────
// plagiarism.mjs — source similarity via winnowed k-gram fingerprints.
//
// Used to compare candidate submissions (take-home reuse, copy-paste between
// candidates) and to show an interviewer when two solutions are suspiciously
// alike. It is intentionally explainable: every verdict reports the shared
// fingerprints and the matching spans, so a human can check the claim.
//
// Algorithm
//   1. strip comments/strings and normalise identifiers;
//   2. build k-grams of tokens (k = 5 by default);
//   3. winnow with a sliding window of w k-grams, keeping the minimum hash in
//      each window (robust to insertions and reordering of small blocks);
//   4. compare fingerprint sets with Jaccard and containment.
// ─────────────────────────────────────────────────────────────────────────────
import { stripNoise } from './complexity.mjs';

const DEFAULT_K = 5;
const DEFAULT_WINDOW = 4;

const LANGUAGE_KEYWORDS = new Set([
  'if', 'else', 'elif', 'for', 'while', 'do', 'return', 'def', 'class', 'function', 'const', 'let', 'var',
  'import', 'from', 'in', 'not', 'and', 'or', 'is', 'none', 'null', 'true', 'false', 'new', 'this', 'self',
  'public', 'private', 'protected', 'static', 'void', 'int', 'long', 'double', 'float', 'bool', 'string',
  'char', 'struct', 'typedef', 'template', 'typename', 'using', 'namespace', 'try', 'catch', 'except',
  'finally', 'throw', 'raise', 'with', 'as', 'lambda', 'yield', 'async', 'await', 'break', 'continue',
  'switch', 'case', 'default', 'package', 'interface', 'implements', 'extends', 'func', 'fn', 'pub', 'mut',
  'impl', 'match', 'use', 'mod', 'select', 'where', 'group', 'by', 'order', 'having', 'join', 'left',
  'right', 'inner', 'outer', 'on', 'insert', 'update', 'delete', 'into', 'distinct', 'union',
]);

/** 32-bit FNV-1a — fast, stable across runs, good enough for winnowing. */
export function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Tokens with identifiers normalised. Keeping keywords as-is while folding
 * user identifiers to `id` makes two solutions that renamed variables compare
 * as similar, which is exactly what a copy-paste looks like.
 */
export function tokenize(source, languageId = 'python') {
  const text = stripNoise(source, languageId).toLowerCase();
  const raw = text.match(/[a-z_][a-z0-9_]*|\d+(?:\.\d+)?|==|!=|<=|>=|&&|\|\||[+\-*/%<>=!&|^~?:;,.(){}[\]]/g) || [];
  return raw.map((token) => {
    if (/^\d/.test(token)) return '0';
    if (LANGUAGE_KEYWORDS.has(token)) return token;
    if (/^[a-z_]/.test(token)) return 'id';
    return token;
  });
}

/** All k-grams of the token stream, as strings. */
export function kgrams(tokens, k = DEFAULT_K) {
  if (tokens.length < k) return tokens.length ? [tokens.join(' ')] : [];
  const out = [];
  for (let i = 0; i + k <= tokens.length; i += 1) out.push(tokens.slice(i, i + k).join(' '));
  return out;
}

/**
 * Winnow a list of k-grams: keep, for every window of `w` consecutive grams,
 * the one with the smallest hash. Returns the selected hashes and their
 * positions in the original stream.
 */
export function winnow(grams, window = DEFAULT_WINDOW) {
  if (!grams.length) return [];
  const hashes = grams.map(hashString);
  const selected = new Map();
  let previousMin = -1;
  for (let i = 0; i + window <= hashes.length; i += 1) {
    let min = hashes[i];
    let minIndex = i;
    for (let j = i + 1; j < i + window; j += 1) {
      if (hashes[j] < min) {
        min = hashes[j];
        minIndex = j;
      }
    }
    if (min !== previousMin) {
      selected.set(min, minIndex);
      previousMin = min;
    }
  }
  return [...selected.entries()].map(([hash, index]) => ({ hash, index, gram: grams[index] }));
}

/**
 * Fingerprint a source file.
 * @returns {{ fingerprints: Set<number>, spans: Map<number, string>, tokens: number, grams: number }}
 */
export function fingerprint(source, languageId = 'python', { k = DEFAULT_K, window = DEFAULT_WINDOW } = {}) {
  const tokens = tokenize(source, languageId);
  const grams = kgrams(tokens, k);
  const selected = winnow(grams, window);
  const fingerprints = new Set();
  const spans = new Map();
  for (const entry of selected) {
    fingerprints.add(entry.hash);
    spans.set(entry.hash, entry.gram);
  }
  return { fingerprints, spans, tokens: tokens.length, grams: grams.length };
}

export function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Share of `a`'s fingerprints that also appear in `b`. */
export function containment(a, b) {
  if (!a.size) return 0;
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  return intersection / a.size;
}

/**
 * Compare two sources.
 * @returns {{ similarity, containment, shared, verdict, sharedGrams }}
 */
export function compareSources(left, right, { languageId = 'python', k = DEFAULT_K, window = DEFAULT_WINDOW, threshold = 0.5 } = {}) {
  const a = fingerprint(left, languageId, { k, window });
  const b = fingerprint(right, languageId, { k, window });
  const shared = [];
  for (const hash of a.fingerprints) if (b.fingerprints.has(hash)) shared.push(a.spans.get(hash));

  const similarity = jaccard(a.fingerprints, b.fingerprints);
  const contain = Math.max(containment(a.fingerprints, b.fingerprints), containment(b.fingerprints, a.fingerprints));

  // Containment catches "copied a chunk into a much larger file", which
  // Jaccard alone would dilute.
  const score = Math.max(similarity, contain * 0.85);
  let verdict = 'distinct';
  if (score >= 0.85) verdict = 'near-identical';
  else if (score >= threshold) verdict = 'suspicious';
  else if (score >= threshold * 0.6) verdict = 'related';

  return {
    similarity: Math.round(similarity * 1000) / 1000,
    containment: Math.round(contain * 1000) / 1000,
    score: Math.round(score * 1000) / 1000,
    shared: shared.length,
    fingerprints: { left: a.fingerprints.size, right: b.fingerprints.size },
    tokens: { left: a.tokens, right: b.tokens },
    verdict,
    sharedGrams: shared.slice(0, 12),
  };
}

/**
 * Compare every pair in a set of submissions.
 * @param {Array<{id: string, source: string, languageId?: string, author?: string}>} submissions
 */
export function compareSubmissions(submissions, { threshold = 0.5, k = DEFAULT_K, window = DEFAULT_WINDOW } = {}) {
  const prepared = submissions.map((submission) => ({
    ...submission,
    fp: fingerprint(submission.source, submission.languageId || 'python', { k, window }),
  }));

  const pairs = [];
  for (let i = 0; i < prepared.length; i += 1) {
    for (let j = i + 1; j < prepared.length; j += 1) {
      const a = prepared[i];
      const b = prepared[j];
      let shared = 0;
      for (const hash of a.fp.fingerprints) if (b.fp.fingerprints.has(hash)) shared += 1;
      const union = a.fp.fingerprints.size + b.fp.fingerprints.size - shared;
      const similarity = union === 0 ? 0 : shared / union;
      const contain = Math.max(
        a.fp.fingerprints.size ? shared / a.fp.fingerprints.size : 0,
        b.fp.fingerprints.size ? shared / b.fp.fingerprints.size : 0,
      );
      const score = Math.max(similarity, contain * 0.85);
      if (score >= threshold * 0.6) {
        pairs.push({
          left: a.id,
          right: b.id,
          leftAuthor: a.author || null,
          rightAuthor: b.author || null,
          similarity: Math.round(similarity * 1000) / 1000,
          containment: Math.round(contain * 1000) / 1000,
          score: Math.round(score * 1000) / 1000,
          flagged: score >= threshold,
        });
      }
    }
  }

  pairs.sort((x, y) => y.score - x.score);

  // Connected components over flagged pairs = clusters of related submissions.
  const parent = new Map(prepared.map((s) => [s.id, s.id]));
  const find = (id) => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root);
    let cursor = id;
    while (parent.get(cursor) !== root) {
      const next = parent.get(cursor);
      parent.set(cursor, root);
      cursor = next;
    }
    return root;
  };
  for (const pair of pairs.filter((p) => p.flagged)) {
    const ra = find(pair.left);
    const rb = find(pair.right);
    if (ra !== rb) parent.set(ra, rb);
  }
  const clusters = new Map();
  for (const submission of prepared) {
    const root = find(submission.id);
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root).push(submission.id);
  }

  return {
    pairs,
    flagged: pairs.filter((pair) => pair.flagged),
    clusters: [...clusters.values()].filter((members) => members.length > 1),
    threshold,
    submissions: prepared.length,
  };
}

/**
 * Coarse structural comparison — loop and branch counts — that survives heavy
 * renaming. Used to explain *why* two files were flagged.
 */
export function structuralProfile(source, languageId = 'python') {
  const text = stripNoise(source, languageId);
  const count = (pattern) => (text.match(pattern) || []).length;
  return {
    lines: text.split('\n').filter((line) => line.trim()).length,
    loops: count(/\b(for|while)\b/g),
    branches: count(/\b(if|elif|else|switch|case)\b/g),
    functions: count(/\b(def|function|func|fn)\b/g),
    returns: count(/\breturn\b/g),
    collections: count(/\[\s*\]|\{\s*\}|list\(|dict\(|set\(|new\s+\w+\s*\[/g),
  };
}

/** Human-readable explanation of a comparison for the interviewer panel. */
export function explainComparison(result) {
  const pct = (value) => `${Math.round(value * 100)}%`;
  const headline = {
    'near-identical': 'The two sources are near-identical after normalisation.',
    suspicious: 'The two sources share a substantial amount of structure.',
    related: 'The two sources are related but clearly distinct.',
    distinct: 'The two sources are distinct.',
  }[result.verdict];
  const lines = [
    headline,
    `Jaccard similarity ${pct(result.similarity)}, containment ${pct(result.containment)}.`,
    `${result.shared} shared fingerprints out of ${result.fingerprints.left} and ${result.fingerprints.right}.`,
  ];
  if (result.sharedGrams?.length) {
    lines.push(`Example shared token run: ${result.sharedGrams[0]}`);
  }
  lines.push('Identifiers were normalised, so renamed variables still match; this is a signal, not a verdict.');
  return lines.join('\n');
}

export default compareSources;
