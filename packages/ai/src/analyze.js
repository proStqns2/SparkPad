// ─────────────────────────────────────────────────────────────────────────────
// server/ai/analyze.js — a real static analyser, no LLM involved.
//
// Two jobs:
//   1. Give the agents structured facts to reason about (so "is this O(n^2)?"
//      is answered from the AST-ish scan, not from vibes).
//   2. Keep the product useful with no API key: the reviewer, coach and
//      architect all degrade to these findings.
//
// This is intentionally heuristic — it flags patterns worth a human look, and
// never claims correctness. Each finding carries the evidence it was based on.
// ─────────────────────────────────────────────────────────────────────────────

const RULES = [];

/** Register a rule. `test(ctx)` returns findings or nothing. */
function rule(definition) {
  RULES.push(definition);
}

/** Strip strings and comments so the pattern rules don't fire on prose. */
function stripNoise(source, language) {
  let out = source;

  // Block comments
  if (['javascript', 'typescript', 'cpp', 'c', 'java', 'go', 'rust'].includes(language)) {
    out = out.replace(/\/\*[\s\S]*?\*\//g, (match) => ' '.repeat(match.length));
    out = out.replace(/\/\/[^\n]*/g, (match) => ' '.repeat(match.length));
  }
  if (language === 'python' || language === 'bash') {
    out = out.replace(/#[^\n]*/g, (match) => ' '.repeat(match.length));
  }
  if (['javascript', 'typescript', 'python', 'bash'].includes(language)) {
    out = out.replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, (match) => ' '.repeat(match.length));
  }
  // Literal offsets survive because every replacement preserves length.
  return out;
}

const lineOf = (source, index) => source.slice(0, index).split('\n').length;

/** Extract loop bodies bounded by indentation (python) or braces (C-likes). */
function collectLoops(code, language) {
  const loops = [];
  const lines = code.split('\n');

  if (language === 'python') {
    lines.forEach((line, index) => {
      const match = /^(\s*)(for|while)\b/.exec(line);
      if (!match) return;
      const indent = match[1].length;
      let depth = 0;
      for (let j = index + 1; j < lines.length; j += 1) {
        const inner = lines[j];
        if (!inner.trim()) continue;
        const innerIndent = inner.length - inner.trimStart().length;
        if (innerIndent <= indent) break;
        if (/^\s*(for|while)\b/.test(inner)) depth += 1;
      }
      loops.push({ line: index + 1, indent, nested: depth, text: line.trim() });
    });
    return loops;
  }

  // Braced languages: walk characters, tracking brace depth from the loop header.
  const header = /\b(for|while)\s*\(/g;
  let match;
  while ((match = header.exec(code)) !== null) {
    const open = code.indexOf('{', match.index);
    if (open === -1) continue;
    let depth = 0;
    let end = open;
    for (let i = open; i < code.length; i += 1) {
      if (code[i] === '{') depth += 1;
      else if (code[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    const body = code.slice(open, end);
    loops.push({
      line: lineOf(code, match.index),
      nested: (body.match(/\b(for|while)\s*\(/g) || []).length,
      text: code.slice(match.index, open).trim(),
    });
  }
  return loops;
}

/** Functions/methods with their body, for cyclomatic-ish scoring. */
function collectFunctions(code, language) {
  const functions = [];
  if (language === 'python') {
    const re = /^(\s*)def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:->[^:]+)?:/gm;
    let match;
    while ((match = re.exec(code)) !== null) {
      const start = match.index;
      const indent = match[1].length;
      const lines = code.slice(start).split('\n');
      let end = start;
      for (let i = 1; i < lines.length; i += 1) {
        const line = lines[i];
        if (!line.trim()) continue;
        const lineIndent = line.length - line.trimStart().length;
        if (lineIndent <= indent) break;
        end = start + lines.slice(0, i + 1).join('\n').length;
      }
      functions.push({
        name: match[2],
        params: match[3].split(',').map((p) => p.trim()).filter(Boolean),
        line: lineOf(code, start),
        body: code.slice(start, end || code.length),
      });
    }
    return functions;
  }

  const re = /(?:function\s+([A-Za-z_]\w*)|(?:const|let|var)\s+([A-Za-z_]\w*)\s*=\s*(?:async\s*)?\(|([A-Za-z_]\w*)\s*\([^)]*\)\s*\{)/g;
  let match;
  while ((match = re.exec(code)) !== null) {
    const name = match[1] || match[2] || match[3];
    if (!name || ['if', 'for', 'while', 'switch', 'catch'].includes(name)) continue;
    const open = code.indexOf('{', match.index);
    if (open === -1) continue;
    let depth = 0;
    let end = open;
    for (let i = open; i < code.length; i += 1) {
      if (code[i] === '{') depth += 1;
      else if (code[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    const body = code.slice(open, end);
    if (body.length < 2) continue;
    const paramMatch = code.slice(match.index, open).match(/\(([^)]*)\)/);
    functions.push({
      name,
      params: (paramMatch?.[1] || '').split(',').map((p) => p.trim()).filter(Boolean),
      line: lineOf(code, match.index),
      body,
    });
  }
  return functions;
}

function complexityScore(code) {
  const decisions = (code.match(/\b(if|elif|else\s+if|for|while|case|catch|except|\?\?|\?\.|&&|\|\|)\b/g) || []).length;
  return 1 + decisions;
}

// ── Rules ───────────────────────────────────────────────────────────────────

rule({
  id: 'nested-loops',
  title: 'Nested loop — quadratic or worse',
  severity: 'warning',
  category: 'complexity',
  languages: '*',
  test({ code, language }) {
    const loops = collectLoops(code, language);
    return loops
      .filter((loop) => loop.nested > 0)
      .slice(0, 3)
      .map((loop) => ({
        line: loop.line,
        message: `\`${loop.text}\` contains ${loop.nested} nested loop${loop.nested > 1 ? 's' : ''}; the body runs O(n^${loop.nested + 1}) in the worst case.`,
        suggestion: 'A hash map, two pointers, or a single sorted pass usually removes a factor of n.',
        evidence: loop.text,
      }));
  },
});

rule({
  id: 'unbounded-recursion',
  title: 'Recursive call without a visible base case',
  severity: 'warning',
  category: 'correctness',
  languages: '*',
  test({ code, functions }) {
    const findings = [];
    for (const fn of functions) {
      const selfCall = new RegExp(`\\b${fn.name}\\s*\\(`, 'g');
      const calls = (fn.body.match(selfCall) || []).length;
      if (calls < 2) continue;
      const hasGuard =
        /\b(if|unless|guard|match)\b/.test(fn.body.slice(0, 240)) ||
        /==\s*0|===\s*0|len\([^)]*\)\s*<=\s*1|isEmpty|\.length\s*<=\s*1/.test(fn.body);
      if (!hasGuard) {
        findings.push({
          line: fn.line,
          message: `\`${fn.name}\` calls itself but no early return for the empty/terminal case is visible in the first few lines.`,
          suggestion: 'Add an explicit base case before the recursive call and confirm it is reachable.',
          evidence: fn.body.split('\n').slice(0, 2).join(' ').trim(),
        });
      }
    }
    return findings.slice(0, 2);
  },
});

rule({
  id: 'mutation-while-iterating',
  title: 'Collection mutated while being iterated',
  severity: 'error',
  category: 'correctness',
  languages: ['python', 'javascript', 'typescript', 'java'],
  test({ code, language }) {
    const findings = [];
    if (language === 'python') {
      const re = /for\s+(\w+)\s+in\s+(\w+)\s*:/g;
      let match;
      while ((match = re.exec(code)) !== null) {
        const [, item, collection] = match;
        const body = code.slice(match.index, match.index + 400);
        if (new RegExp(`\\b${collection}\\.(remove|pop|append|insert|clear)\\s*\\(`).test(body)) {
          findings.push({
            line: lineOf(code, match.index),
            message: `\`${collection}\` is modified inside a \`for\` loop over it — iteration order and bounds become undefined.`,
            suggestion: `Iterate over a copy (\`for ${item} in list(${collection}):\`) or collect removals and filter afterwards.`,
            evidence: match[0],
          });
        }
      }
    } else {
      const re = /for\s*\(\s*(?:const|let|var)\s+\w+\s+(?:of|in)\s+(\w+)/g;
      let match;
      while ((match = re.exec(code)) !== null) {
        const collection = match[1];
        const body = code.slice(match.index, match.index + 400);
        if (new RegExp(`\\b${collection}\\.(splice|pop|push|shift|unshift|sort|reverse)\\s*\\(`).test(body)) {
          findings.push({
            line: lineOf(code, match.index),
            message: `\`${collection}\` is mutated while being iterated.`,
            suggestion: 'Iterate a copy (`[...arr]`) or build a new array with filter/map.',
            evidence: match[0],
          });
        }
      }
    }
    return findings.slice(0, 2);
  },
});

rule({
  id: 'equality-in-condition',
  title: 'Loose equality can hide type coercion',
  severity: 'warning',
  category: 'correctness',
  languages: ['javascript', 'typescript'],
  test({ code }) {
    const findings = [];
    const re = /[^=!<>]==[^=]/g;
    let match;
    while ((match = re.exec(code)) !== null) {
      findings.push({
        line: lineOf(code, match.index),
        message: '`==` performs coercion: `0 == ""` and `[] == false` are both true, and `NaN == NaN` is false.',
        suggestion: 'Use `===` unless you specifically want coercion.',
        evidence: code.slice(Math.max(0, match.index - 30), match.index + 30).trim(),
      });
      if (findings.length >= 2) break;
    }
    return findings;
  },
});

rule({
  id: 'bare-except',
  title: 'Exception handling swallows everything',
  severity: 'warning',
  category: 'robustness',
  languages: ['python', 'javascript', 'typescript', 'java'],
  test({ code, language }) {
    const findings = [];
    if (language === 'python') {
      const re = /except\s*(?:Exception|BaseException)?\s*(?:as\s+\w+)?\s*:\s*\n(\s+)(pass|\.\.\.)/g;
      let match;
      while ((match = re.exec(code)) !== null) {
        findings.push({
          line: lineOf(code, match.index),
          message: 'A bare `except: pass` hides real bugs — including KeyboardInterrupt and failed assertions.',
          suggestion: 'Catch the specific exception and at minimum log it.',
          evidence: match[0].split('\n')[0],
        });
      }
    } else {
      const re = /catch\s*(?:\(\s*\w+\s*\))?\s*\{\s*\}/g;
      let match;
      while ((match = re.exec(code)) !== null) {
        findings.push({
          line: lineOf(code, match.index),
          message: 'An empty `catch` block discards the error silently.',
          suggestion: 'Log it, rethrow, or handle a known failure mode explicitly.',
          evidence: match[0],
        });
      }
    }
    return findings.slice(0, 2);
  },
});

rule({
  id: 'integer-overflow-risk',
  title: 'Possible 32-bit overflow (C/C++/Java)',
  severity: 'warning',
  category: 'correctness',
  languages: ['c', 'cpp', 'java'],
  test({ code, language }) {
    const findings = [];
    const re = /int\s+(\w+)\s*=\s*([^;]+);/g;
    let match;
    while ((match = re.exec(code)) !== null) {
      const expr = match[2];
      if (/\*\s*\w+/.test(expr) && !/int64_t|long long|long\b/.test(expr)) {
        findings.push({
          line: lineOf(code, match.index),
          message: `\`int ${match[1]} = ${expr.trim()}\` multiplies two 32-bit values; the product can overflow before assignment.`,
          suggestion: language === 'java' ? 'Use `long` and cast before multiplying.' : 'Use `long long` (or `int64_t`) for the accumulator.',
          evidence: match[0],
        });
      }
    }
    return findings.slice(0, 2);
  },
});

rule({
  id: 'mutable-default-arg',
  title: 'Mutable default argument is shared across calls',
  severity: 'error',
  category: 'correctness',
  languages: ['python'],
  test({ code }) {
    const findings = [];
    const re = /def\s+\w+\s*\(([^)]*=\s*(\[\]|\{\}|set\(\))[^)]*)\)/g;
    let match;
    while ((match = re.exec(code)) !== null) {
      findings.push({
        line: lineOf(code, match.index),
        message: 'A list/dict default is created once and reused, so state leaks between calls.',
        suggestion: 'Default to `None` and create the container inside the function.',
        evidence: match[0],
      });
    }
    return findings;
  },
});

rule({
  id: 'unbounded-input',
  title: 'No input validation before parsing',
  severity: 'info',
  category: 'robustness',
  languages: '*',
  test({ code, language, entry }) {
    if (!entry) return [];
    const hasEmptyGuard = /if\s*(not\s+\w+|\(\s*!\s*\w+)|length\s*===?\s*0|len\([^)]*\)\s*===?\s*0|isEmpty\(\)/.test(code);
    const parses = /\b(int\(|parseInt|Integer\.parseInt|std::stoi|strconv\.Atoi|\.split\(|json\.Loads)/.test(code);
    if (parses && !hasEmptyGuard) {
      return [
        {
          line: 1,
          message: 'Input is parsed with no guard for the empty case — the most common hidden-test failure.',
          suggestion: 'Return early for empty input (and trim trailing newlines) before parsing.',
          evidence: 'no empty-input guard detected',
        },
      ];
    }
    return [];
  },
});

rule({
  id: 'todo-marker',
  title: 'Unfinished work left in the file',
  severity: 'info',
  category: 'hygiene',
  languages: '*',
  test({ raw }) {
    const findings = [];
    const re = /\b(TODO|FIXME|XXX|HACK)\b[^\n]*/g;
    let match;
    while ((match = re.exec(raw)) !== null) {
      findings.push({
        line: lineOf(raw, match.index),
        message: 'Unfinished marker in shipped code.',
        suggestion: 'Either implement it or delete it before the interview ends.',
        evidence: match[0].trim(),
      });
      if (findings.length >= 3) break;
    }
    return findings;
  },
});

rule({
  id: 'linear-search-in-loop',
  title: 'Linear membership test inside a loop',
  severity: 'warning',
  category: 'complexity',
  languages: ['python', 'javascript', 'typescript'],
  test({ code, language }) {
    const findings = [];
    const needle = language === 'python' ? /\bin\s+(?!range|enumerate|zip|set\(|dict\()(\w+)\b/g : /\b(\w+)\.(includes|indexOf)\s*\(/g;
    let match;
    while ((match = needle.exec(code)) !== null) {
      const context = code.slice(Math.max(0, match.index - 160), match.index);
      if (!/\b(for|while)\b/.test(context)) continue;
      findings.push({
        line: lineOf(code, match.index),
        message: 'A membership test is executed on every loop iteration — O(n²) even though the code looks linear.',
        suggestion: 'Build a Set/Map once before the loop and query that in O(1).',
        evidence: match[0],
      });
      if (findings.length >= 2) break;
    }
    return findings;
  },
});

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * @param {object} args
 * @param {string} args.source
 * @param {string} args.language
 * @param {string} [args.entry]   file name, used for entry-point heuristics
 * @param {number} [args.inputLines]
 */
export function analyzeCode({ source = '', language = 'python', entry = '', inputLines = 0 }) {
  const code = stripNoise(source, language);
  const functions = collectFunctions(code, language);
  const loops = collectLoops(code, language);
  const lines = source.split('\n');

  const context = { code, raw: source, language, functions, loops, entry, inputLines };

  const findings = [];
  for (const definition of RULES) {
    if (definition.languages !== '*' && !definition.languages.includes(language)) continue;
    try {
      const result = definition.test(context);
      if (!result?.length) continue;
      for (const finding of result) {
        findings.push({
          rule: definition.id,
          title: definition.title,
          severity: finding.severity || definition.severity,
          category: definition.category,
          ...finding,
        });
      }
    } catch {
      // A rule must never take the request down.
    }
  }

  // Order by severity then line so the UI lists blockers first.
  const order = { error: 0, warning: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || (a.line || 0) - (b.line || 0));

  const deepest = loops.reduce((max, loop) => Math.max(max, loop.nested + 1), loops.length ? 1 : 0);
  const totalComplexity = functions.reduce((sum, fn) => sum + complexityScore(fn.body), 0);
  const longest = functions.reduce((max, fn) => Math.max(max, fn.body.split('\n').length), 0);

  return {
    language,
    metrics: {
      lines: lines.length,
      codeLines: lines.filter((line) => line.trim()).length,
      functions: functions.length,
      loops: loops.length,
      nestedLoopDepth: deepest,
      cyclomatic: totalComplexity,
      longestFunctionLines: longest,
      // Coarse bucket the interviewer UI shows as a badge.
      estimatedComplexity: deepest >= 3 ? 'O(n³)+' : deepest === 2 ? 'O(n²)' : loopHasBinarySearch(code) ? 'O(n log n)' : loops.length ? 'O(n)' : 'O(1)',
    },
    findings,
    functions: functions.map(({ name, params, line }) => ({ name, params, line })),
    summary: summarize(findings),
  };
}

function loopHasBinarySearch(code) {
  return /while\s*\(?\s*(low|lo|left)\s*<\s*(high|hi|right)/i.test(code) || /mid\s*=\s*\(?\s*(low|lo|left)\s*\+\s*(high|hi|right)/i.test(code);
}

function summarize(findings) {
  if (findings.length === 0) {
    return 'No structural red flags detected. This is a heuristic scan, not a proof of correctness — test the edge cases explicitly.';
  }
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.filter((f) => f.severity === 'warning').length;
  const parts = [];
  if (errors) parts.push(`${errors} likely correctness bug${errors === 1 ? '' : 's'}`);
  if (warnings) parts.push(`${warnings} risk${warnings === 1 ? '' : 's'} worth confirming`);
  return `${parts.join(' and ')} found by static scan.`;
}

export default analyzeCode;
