// ─────────────────────────────────────────────────────────────────────────────
// complexity.mjs — static Big-O estimation from source code.
//
// This is a heuristic, not a proof: it reads the shape of the code (loop
// nesting, halving, recursion, hidden iteration in library calls) and reports
// the most likely class with the reasons it believes it. The confidence is part
// of the output, because an estimate the user cannot interrogate is worse than
// none. It powers the Complexity panel and primes the AI architect agent.
// ─────────────────────────────────────────────────────────────────────────────

/** Ordered from cheapest to most expensive; used to compare two estimates. */
export const COMPLEXITY_ORDER = [
  'O(1)',
  'O(log n)',
  'O(n)',
  'O(n log n)',
  'O(n²)',
  'O(n³)',
  'O(2ⁿ)',
  'O(n!)',
  'O(?)',
];

const RANK = Object.fromEntries(COMPLEXITY_ORDER.map((notation, index) => [notation, index]));

const LOOP_PATTERNS = [
  /\bfor\s*\(/g, // C-family, JavaScript, Java
  /\bwhile\s*\(/g,
  /\bdo\s*\{/g,
  /\bfor\s+\w+\s+in\b/g, // Python loops and comprehensions
  /\bwhile\s+[^\s(][^\n:]*:/g, // Python while
  /\bfor\s+\w+\s*:=\s*range/g, // Go range
  /\.forEach\s*\(/g,
  /\.map\s*\(/g,
  /\.filter\s*\(/g,
  /\.reduce\s*\(/g,
  /\.flatMap\s*\(/g,
];

const SORT_PATTERNS = [
  /\bsorted\s*\(/,
  /\.sort\s*\(/,
  /Arrays\.sort\s*\(/,
  /Collections\.sort\s*\(/,
  /std::sort\s*\(/,
  /sort\.Slice\s*\(/,
  /sort\.Ints\s*\(/,
  /ORDER\s+BY\b/i,
];

const HALVING_PATTERNS = [
  />>\s*1\b/,
  /\/\s*2\b/,
  /\/\/\s*2\b/,
  /\bmid\b/,
  /\b(left|lo|low)\s*=\s*mid/,
  /\b(right|hi|high)\s*=\s*mid/,
  /\bright\s*-\s*left\b/,
  /\bmid\s*=\s*\(/,
];

const HASH_PATTERNS = [
  /\bnew\s+Map\b/,
  /\bnew\s+Set\b/,
  /\bHashMap\b/,
  /\bHashSet\b/,
  /\bunordered_map\b/,
  /\bunordered_set\b/,
  /\bdict\s*\(/,
  /\bset\s*\(/,
  /\bCounter\s*\(/,
  /\bdefaultdict\b/,
  /\b\{\s*\}\s*;/,
  /\bnew\s+Object\b/,
];

const LINEAR_SEARCH_PATTERNS = [
  /\bif\s+[^:\n]+\b(?:not\s+)?in\s+[A-Za-z_]\w*(?:\[[^\]]+\])?\s*:/m, // Python membership in a branch
  /\.indexOf\s*\(/,
  /\.includes\s*\(/,
  /\.find\s*\(/,
  /\.contains\s*\(/,
  /\bany\s*\(/,
];

/**
 * Remove comments and string literals while preserving newlines. The small
 * lexer is deliberately language-agnostic for quotes, then applies the right
 * line/block comment markers for the selected language. Preserving literal
 * boundaries first matters: `"https://host"` must not be mistaken for a line
 * comment and change a complexity estimate.
 */
export function stripNoise(source, languageId = 'python') {
  const text = String(source ?? '');
  const pythonLike = ['python', 'ruby', 'shell'].includes(languageId);
  const sql = languageId === 'sql';
  const out = [];
  let i = 0;
  let mode = 'code';
  let quote = '';
  let triple = false;
  let escaped = false;

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    if (mode === 'line-comment') {
      if (ch === '\n') {
        out.push('\n');
        mode = 'code';
      } else out.push(' ');
      i += 1;
      continue;
    }
    if (mode === 'block-comment') {
      if (ch === '*' && next === '/') {
        out.push('  ');
        i += 2;
        mode = 'code';
      } else {
        out.push(ch === '\n' ? '\n' : ' ');
        i += 1;
      }
      continue;
    }
    if (mode === 'string') {
      if (ch === '\n') {
        out.push('\n');
        if (!triple && !escaped) mode = 'code';
        escaped = false;
        i += 1;
        continue;
      }
      if (escaped) {
        escaped = false;
        out.push(' ');
        i += 1;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        out.push(' ');
        i += 1;
        continue;
      }
      if (triple && text.startsWith(quote.repeat(3), i)) {
        out.push('   ');
        i += 3;
        mode = 'code';
        triple = false;
        continue;
      }
      if (!triple && ch === quote) {
        out.push(' ');
        i += 1;
        mode = 'code';
        continue;
      }
      out.push(' ');
      i += 1;
      continue;
    }

    if (pythonLike && ch === '#') {
      mode = 'line-comment';
      out.push(' ');
      i += 1;
      continue;
    }
    if (sql && ch === '-' && next === '-') {
      mode = 'line-comment';
      out.push('  ');
      i += 2;
      continue;
    }
    if (!pythonLike && !sql && ch === '/' && next === '/') {
      mode = 'line-comment';
      out.push('  ');
      i += 2;
      continue;
    }
    if (!pythonLike && !sql && ch === '/' && next === '*') {
      mode = 'block-comment';
      out.push('  ');
      i += 2;
      continue;
    }

    if (ch === '"' || ch === "'" || (!pythonLike && !sql && ch === '`')) {
      quote = ch;
      triple = pythonLike && text.startsWith(ch.repeat(3), i);
      mode = 'string';
      const width = triple ? 3 : 1;
      out.push(' '.repeat(width));
      i += width;
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out.join('');
}

/**
 * Loop nesting depth. Brace languages are measured with a brace stack;
 * Python with indentation. Both are approximate but catch the cases that
 * matter (a loop inside a loop inside a loop).
 */
export function loopDepth(source, languageId = 'python') {
  const text = stripNoise(source, languageId);
  if (languageId === 'python') {
    let max = 0;
    const stack = [];
    for (const rawLine of text.split('\n')) {
      const line = rawLine.replace(/\s+$/, '');
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const indent = line.match(/^\s*/)[0].replace(/\t/g, '    ').length;
      while (stack.length && stack[stack.length - 1] >= indent) stack.pop();
      if (/^\s*(for|while)\b/.test(line)) {
        stack.push(indent);
        max = Math.max(max, stack.length);
      }
    }
    const comprehensions = text
      .split('\n')
      .map((line) => (line.match(/\bfor\s+\w+\s+in\b/g) || []).length);
    max = Math.max(max, Math.min(3, Math.max(0, ...comprehensions)));
    const collectionPasses = /\.(?:forEach|map|filter|reduce|flatMap)\s*\(/.test(text);
    if (collectionPasses) max = Math.max(max, 1);
    return max;
  }

  // Brace languages: every `{` pushes the loops that were opened just before it
  // onto a stack, every `}` pops them. The nesting at a loop keyword is the sum
  // of the stack plus the loops opened in the current, not-yet-braced header.
  const stack = [];
  let pending = 0;
  let current = 0;
  let max = 0;
  const tokens = text.match(/[{}]|\b(?:for|while|do)\b/g) || [];
  for (const token of tokens) {
    if (token === '{') {
      stack.push(pending);
      current += pending;
      pending = 0;
    } else if (token === '}') {
      if (stack.length) current -= stack.pop();
    } else {
      pending += 1;
      max = Math.max(max, current + pending);
    }
  }
  const collectionPasses = (text.match(/\.(?:forEach|map|filter|reduce|flatMap)\s*\(/g) || []).length;
  if (collectionPasses) max = Math.max(max, 1);
  return max;
}

function countMatches(text, patterns) {
  let count = 0;
  for (const pattern of patterns) {
    const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    count += (text.match(global) || []).length;
  }
  return count;
}

function anyMatch(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

/** Function names that call themselves — direct recursion. */
export function findRecursion(source, languageId = 'python') {
  const text = stripNoise(source, languageId);
  const names = new Set();
  const declarations = [
    /\bdef\s+([A-Za-z_]\w*)\s*\(/g,
    /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g,
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/g,
    /\b(?:public|private|protected|static|\s)+[\w<>[\],\s]+\s+([A-Za-z_]\w*)\s*\([^)]*\)\s*\{/g,
    /\bfunc\s+([A-Za-z_]\w*)\s*\(/g,
    /\bfn\s+([A-Za-z_]\w*)\s*\(/g,
  ];
  for (const pattern of declarations) {
    let match;
    while ((match = pattern.exec(text))) names.add(match[1]);
  }
  const recursive = [];
  for (const name of names) {
    const uses = (text.match(new RegExp(`\\b${name}\\s*\\(`, 'g')) || []).length;
    if (uses >= 2) recursive.push(name);
  }
  return recursive;
}

function maxDepthToNotation(depth) {
  if (depth <= 0) return 'O(1)';
  if (depth === 1) return 'O(n)';
  if (depth === 2) return 'O(n²)';
  if (depth === 3) return 'O(n³)';
  return 'O(n³)';
}

function maxNotation(a, b) {
  return (RANK[a] ?? RANK['O(?)']) >= (RANK[b] ?? RANK['O(?)']) ? a : b;
}

/**
 * Estimate time and space complexity.
 * @returns {{
 *   time: { notation: string, confidence: number },
 *   space: { notation: string, confidence: number },
 *   metrics: object,
 *   reasons: Array<{ kind: string, notation: string, why: string }>,
 *   caveats: string[]
 * }}
 */
export function estimateComplexity(source, languageId = 'python') {
  const text = stripNoise(source, languageId);
  const reasons = [];
  const caveats = [];

  if (!text.trim()) {
    return {
      time: { notation: 'O(?)', confidence: 0 },
      space: { notation: 'O(?)', confidence: 0 },
      metrics: { loops: 0, depth: 0, recursion: [], halving: false, sorts: 0, hashStructures: 0 },
      reasons: [],
      caveats: ['No source to analyse.'],
    };
  }

  const loops = countMatches(text, LOOP_PATTERNS);
  const depth = loopDepth(source, languageId);
  const recursion = findRecursion(source, languageId);
  const halving = anyMatch(text, HALVING_PATTERNS);
  const sorts = countMatches(text, SORT_PATTERNS);
  const hashStructures = countMatches(text, HASH_PATTERNS);
  const linearSearch = anyMatch(text, LINEAR_SEARCH_PATTERNS);
  const logarithmicLoop = halving && depth === 1;

  let time = 'O(1)';
  let confidence = 0.45;

  if (loops === 0 && recursion.length === 0) {
    reasons.push({ kind: 'constant', notation: 'O(1)', why: 'No loops or recursion found.' });
    confidence = 0.6;
  }

  if (loops > 0) {
    const loopNotation = logarithmicLoop ? 'O(log n)' : maxDepthToNotation(Math.max(1, depth));
    time = maxNotation(time, loopNotation);
    reasons.push({
      kind: 'loops',
      notation: loopNotation,
      why: `${loops} loop${loops === 1 ? '' : 's'} with a maximum nesting depth of ${depth}${logarithmicLoop ? ' and a halving search space' : ''}.`,
    });
    confidence = Math.max(confidence, depth >= 2 ? 0.75 : logarithmicLoop ? 0.7 : 0.6);
  }

  if (sorts > 0) {
    time = maxNotation(time, 'O(n log n)');
    reasons.push({
      kind: 'sort',
      notation: 'O(n log n)',
      why: `${sorts} sorting call${sorts === 1 ? '' : 's'}; comparison sorts dominate when the input is not tiny.`,
    });
    if (depth >= 2) {
      reasons.push({
        kind: 'sort-in-loop',
        notation: 'O(n² log n)',
        why: 'A sort appears near a nested loop — if it runs per iteration, it multiplies.',
      });
      caveats.push('Sorting inside a loop may push this to O(n² log n) or worse.');
    }
    confidence = Math.max(confidence, 0.65);
  }

  if (halving && loops > 0) {
    const singleLoop = depth <= 1;
    if (singleLoop) {
      time = maxNotation(time, 'O(log n)');
      reasons.push({
        kind: 'halving',
        notation: 'O(log n)',
        why: 'The search space is halved (or a midpoint is used) inside a single loop.',
      });
      confidence = Math.max(confidence, 0.7);
    } else {
      reasons.push({
        kind: 'halving-nested',
        notation: 'O(n log n)',
        why: 'Halving appears inside nested loops, so the log factor multiplies the outer loop.',
      });
      time = maxNotation(time, 'O(n log n)');
      confidence = Math.max(confidence, 0.55);
    }
  }

  if (recursion.length) {
    const branching = /\breturn\s+[^;]*\b\w+\s*\([^)]*\)\s*[+*]\s*\w+\s*\(/m.test(text) ||
      /\b\w+\s*\([^)]*\)\s*\+\s*\w+\s*\(/m.test(text);
    const memo = /memo|cache|dp\[|@lru_cache|visited|seen/i.test(text);
    if (branching && !memo) {
      time = maxNotation(time, 'O(2ⁿ)');
      reasons.push({
        kind: 'branching-recursion',
        notation: 'O(2ⁿ)',
        why: `Recursive call${recursion.length > 1 ? 's' : ''} (${recursion.join(', ')}) combine two or more sub-results without memoisation.`,
      });
      confidence = Math.max(confidence, 0.6);
    } else if (memo) {
      time = maxNotation(time, 'O(n)');
      reasons.push({
        kind: 'memoised-recursion',
        notation: 'O(n)',
        why: `Recursion (${recursion.join(', ')}) is memoised, so each state is computed once.`,
      });
      confidence = Math.max(confidence, 0.55);
    } else {
      time = maxNotation(time, 'O(n)');
      reasons.push({
        kind: 'linear-recursion',
        notation: 'O(n)',
        why: `Single recursive call per frame (${recursion.join(', ')}).`,
      });
      confidence = Math.max(confidence, 0.5);
    }
  }

  if (linearSearch && depth >= 2) {
    reasons.push({
      kind: 'linear-membership',
      notation: 'O(n²)',
      why: 'A membership test (in / includes / indexOf) appears inside nested loops; on a list that is a linear scan per iteration.',
    });
    caveats.push('A membership test on a list inside a loop is O(n) each; on a set or map it is O(1).');
    time = maxNotation(time, 'O(n²)');
  }

  // ── Space ────────────────────────────────────────────────────────────────
  let space = 'O(1)';
  let spaceConfidence = 0.45;
  if (hashStructures > 0) {
    space = 'O(n)';
    spaceConfidence = 0.6;
    reasons.push({ kind: 'space-hash', notation: 'O(n)', why: 'An auxiliary hash structure grows with the input.' });
  }
  if (/\[\s*\[|\bnew\s+Array\s*\(|\.slice\s*\(|\.copy\s*\(|list\s*\(|vector<[^>]+>\s+\w+\s*\(/.test(text)) {
    space = maxNotation(space, 'O(n)');
    spaceConfidence = Math.max(spaceConfidence, 0.5);
    reasons.push({ kind: 'space-copy', notation: 'O(n)', why: 'The code allocates a new collection proportional to the input.' });
  }
  if (recursion.length) {
    space = maxNotation(space, 'O(n)');
    spaceConfidence = Math.max(spaceConfidence, 0.5);
    reasons.push({ kind: 'space-stack', notation: 'O(n)', why: 'Recursion depth grows with the input unless the recursion is logarithmic.' });
  }

  if (depth >= 3) caveats.push('Three or more nested loops: consider whether the inner loops really depend on n.');
  if (loops > 0 && depth === 0) caveats.push('Loops were found but their nesting could not be determined; treating them as flat.');

  return {
    time: { notation: time, confidence: Math.round(confidence * 100) / 100 },
    space: { notation: space, confidence: Math.round(spaceConfidence * 100) / 100 },
    metrics: { loops, depth, recursion, halving, sorts, hashStructures, linearSearch },
    reasons,
    caveats,
  };
}

/** Compare two estimates by time, then space. Negative when `a` is cheaper. */
export function compareComplexity(a, b) {
  const timeDelta = (RANK[a.time.notation] ?? 99) - (RANK[b.time.notation] ?? 99);
  if (timeDelta !== 0) return timeDelta;
  return (RANK[a.space.notation] ?? 99) - (RANK[b.space.notation] ?? 99);
}

/** Whether an estimate matches a stated reference such as "O(n log n)". */
export function matchesReference(estimate, reference = '') {
  const stated = String(reference).match(/O\([^)]*\)/g) || [];
  if (!stated.length) return { matched: null, stated, estimated: estimate.time.notation };
  const matched = stated.some((notation) => notation.replace(/\s+/g, '') === estimate.time.notation.replace(/\s+/g, ''));
  return { matched, stated, estimated: estimate.time.notation };
}

/** One-paragraph explanation for the Complexity panel and the AI prompt. */
export function explainComplexity(estimate) {
  const lines = [`Time ${estimate.time.notation} (confidence ${Math.round(estimate.time.confidence * 100)}%).`];
  for (const reason of estimate.reasons) lines.push(`• ${reason.why}`);
  lines.push(`Space ${estimate.space.notation}.`);
  for (const caveat of estimate.caveats) lines.push(`! ${caveat}`);
  return lines.join('\n');
}

export default estimateComplexity;
