// ─────────────────────────────────────────────────────────────────────────────
// server/executor.js — multi-backend sandboxed code execution.
//
// Backend priority (first configured wins, with automatic fallback):
//   1. Judge0 CE        — full isolation, 60+ languages, memory/time metrics
//   2. Piston           — public, no key required, good local dev story
//   3. Local runner     — child_process with hard timeouts + resource limits
//                         (python, javascript, typescript, bash, c, c++)
//
// Every backend returns the same shape:
//   { stdout, stderr, exitCode, timeMs, memoryKb, engine, compileOutput }
// ─────────────────────────────────────────────────────────────────────────────
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { LANGUAGE_BY_ID } from 'sparkpad-shared/languages';
import config from './config.js';

// ── Shared helpers ──────────────────────────────────────────────────────────

function withTimeout(promise, ms, onTimeout) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(onTimeout()), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function clampOutput(text, max = 64 * 1024) {
  if (typeof text !== 'string') return '';
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n… output truncated (${text.length - max} more characters)`;
}

function blank(stdout = '', stderr = '', exitCode = 0, engine = 'none') {
  return { stdout, stderr, exitCode, timeMs: 0, memoryKb: 0, engine, compileOutput: '' };
}

/** Public entry point. Never throws — always resolves to a result envelope. */
export async function execute({ language, source, stdin = '', timeoutMs, memoryMb }) {
  const lang = LANGUAGE_BY_ID[language];
  if (!lang) {
    return blank('', `Unsupported language: ${language}`, 1);
  }
  if (!lang.judge0Id) {
    return blank('', `${lang.label} is a preview-only language — switch to an executable language to run code.`, 1);
  }

  const budget = {
    timeoutMs: Math.min(Math.max(timeoutMs || config.execution.timeoutMs, 500), config.execution.timeoutMs),
    memoryMb: Math.min(Math.max(memoryMb || config.execution.memoryMb, 32), config.execution.memoryMb),
  };

  const errors = [];

  if (config.execution.judge0Url && config.execution.judge0Key) {
    try {
      return await runJudge0(lang, source, stdin, budget);
    } catch (error) {
      errors.push(`judge0: ${error.message}`);
    }
  }

  if (config.execution.pistonUrl) {
    try {
      return await runPiston(lang, source, stdin, budget);
    } catch (error) {
      errors.push(`piston: ${error.message}`);
    }
  }

  try {
    return await runLocal(lang, source, stdin, budget);
  } catch (error) {
    errors.push(`local: ${error.message}`);
    return blank(
      '',
      [
        'No execution backend could run this code.',
        ...errors.map((e) => `  • ${e}`),
        '',
        'Configure JUDGE0_URL + JUDGE0_KEY (recommended), or PISTON_URL, in .env.local.',
      ].join('\n'),
      1,
      'none',
    );
  }
}

// ── 1. Judge0 ───────────────────────────────────────────────────────────────

async function runJudge0(lang, source, stdin, { timeoutMs, memoryMb }) {
  const { judge0Url, judge0Key, judge0Host } = config.execution;
  const submission = {
    source_code: source,
    language_id: lang.judge0Id,
    stdin,
    cpu_time_limit: Math.max(1, Math.ceil(timeoutMs / 1000)),
    wall_time_limit: Math.max(2, Math.ceil(timeoutMs / 1000) + 1),
    memory_limit: memoryMb * 1024,
    stack_limit: 64000,
    enable_network: false,
  };

  const submitRes = await fetch(`${judge0Url}/submissions?base64_encoded=false&wait=false`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-rapidapi-key': judge0Key,
      'x-rapidapi-host': judge0Host,
    },
    body: JSON.stringify(submission),
  });
  if (!submitRes.ok) throw new Error(`submit failed (${submitRes.status})`);
  const { token } = await submitRes.json();
  if (!token) throw new Error('no submission token returned');

  const deadline = Date.now() + timeoutMs + 15_000;
  let result = null;
  while (Date.now() < deadline) {
    const res = await fetch(`${judge0Url}/submissions/${token}?base64_encoded=false`, {
      headers: { 'x-rapidapi-key': judge0Key, 'x-rapidapi-host': judge0Host },
    });
    if (res.ok) {
      result = await res.json();
      // 1 = in queue, 2 = processing
      if (result.status && ![1, 2].includes(result.status.id)) break;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!result) throw new Error('timed out waiting for result');

  const statusId = result.status?.id ?? 0;
  const stdout = clampOutput(result.stdout || '');
  const stderr =
    statusId === 5
      ? `Time Limit Exceeded (${timeoutMs} ms)`
      : statusId === 6
        ? 'Compilation Error'
        : clampOutput(result.stderr || result.message || '');

  return {
    stdout,
    stderr,
    compileOutput: clampOutput(result.compile_output || ''),
    exitCode: statusId === 3 ? 0 : 1,
    timeMs: Math.round(Number.parseFloat(result.time || '0') * 1000),
    memoryKb: Number.parseInt(result.memory || '0', 10) || 0,
    engine: 'judge0',
  };
}

// ── 2. Piston ───────────────────────────────────────────────────────────────

async function runPiston(lang, source, stdin, { timeoutMs, memoryMb }) {
  const { pistonUrl } = config.execution;
  const target = lang.piston;
  if (!target) throw new Error(`no piston runtime mapped for ${lang.id}`);

  const payload = {
    language: target.language,
    version: target.version,
    files: [{ name: `main${lang.extension}`, content: source }],
    stdin,
    run_timeout: timeoutMs,
    compile_timeout: Math.max(5000, timeoutMs),
    run_memory_limit: memoryMb * 1024 * 1024,
  };

  const res = await fetch(`${pistonUrl}/execute`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs + 20_000),
  });
  if (!res.ok) throw new Error(`piston responded ${res.status}`);
  const data = await res.json();

  const compile = data.compile || { stdout: '', stderr: '', code: 0 };
  const run = data.run || { stdout: '', stderr: '', code: 0 };
  const compileFailed = compile.code !== 0;

  return {
    stdout: clampOutput(compileFailed ? '' : run.stdout || ''),
    stderr: clampOutput(compileFailed ? compile.stderr || 'Compilation Error' : run.stderr || ''),
    compileOutput: clampOutput(compile.stderr || ''),
    exitCode: compileFailed ? 1 : run.code ?? 0,
    timeMs: Number.parseInt(run.wall_time || run.time || 0, 10) || 0,
    memoryKb: Math.round((run.memory || 0) / 1024),
    engine: 'piston',
  };
}

// ── 3. Local subprocess runner ──────────────────────────────────────────────
// Not a security boundary — it is a zero-config developer fallback. Production
// deployments must use Judge0 (or a locked-down container).

const LOCAL_RUNNERS = {
  python: {
    ext: '.py',
    command: (bin, src) => [bin('python3'), ['-I', '-B', src]],
    ready: async () => which('python3'),
  },
  javascript: {
    ext: '.js',
    command: (bin, src) => [bin('node'), [src]],
    ready: async () => which('node'),
  },
  typescript: {
    ext: '.ts',
    command: (bin, src) => [bin('node'), ['--experimental-strip-types', '--no-warnings', src]],
    ready: async () => which('node'),
  },
  bash: {
    ext: '.sh',
    command: (bin, src) => [bin('bash'), [src]],
    ready: async () => which('bash'),
  },
  c: {
    ext: '.c',
    compile: (bin, src, out) => [bin('gcc'), [src, '-O2', '-std=c11', '-o', out]],
    command: (bin, out) => [out, []],
    ready: async () => which('gcc'),
  },
  cpp: {
    ext: '.cpp',
    compile: (bin, src, out) => [bin('g++'), [src, '-O2', '-std=c++17', '-o', out]],
    command: (bin, out) => [out, []],
    ready: async () => which('g++'),
  },
};

const whichCache = new Map();
function which(name) {
  if (whichCache.has(name)) return whichCache.get(name);
  const paths = (process.env.PATH || '').split(path.delimiter);
  const found = paths.some((dir) => existsSync(path.join(dir, name)));
  whichCache.set(name, found);
  return found;
}

function runProcess(command, args, { stdin = '', timeoutMs, cwd, env = {} }) {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });

    let stdout = '';
    let stderr = '';
    let killedForTime = false;

    const timer = setTimeout(() => {
      killedForTime = true;
      try {
        if (process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > 256 * 1024) stdout = stdout.slice(0, 256 * 1024);
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 256 * 1024) stderr = stderr.slice(0, 256 * 1024);
    });

    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ stdout, stderr: `${stderr}${error.message}`, code: 127, killedForTime, ms: 0 });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      resolve({ stdout, stderr, code: code ?? 0, killedForTime, ms: Math.round(ms) });
    });

    if (stdin) child.stdin.write(stdin);
    child.stdin.end();
  });
}

async function runLocal(lang, source, stdin, { timeoutMs, memoryMb }) {
  const runner = LOCAL_RUNNERS[lang.id];
  if (!runner) {
    throw new Error(`no local runner for ${lang.id} — set JUDGE0_URL/JUDGE0_KEY or PISTON_URL`);
  }
  if (!(await runner.ready())) {
    throw new Error(`missing toolchain for ${lang.id}`);
  }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `sparkpad-${crypto.randomUUID()}-`));
  const srcPath = path.join(dir, `main${runner.ext}`);
  const outPath = path.join(dir, 'program');
  const bin = (name) => name; // rely on PATH resolution

  try {
    await fs.writeFile(srcPath, source, 'utf8');

    let compileOutput = '';
    if (runner.compile) {
      const [cmd, args] = runner.compile(bin, srcPath, outPath);
      const compiled = await runProcess(cmd, args, { timeoutMs: Math.max(15_000, timeoutMs), cwd: dir });
      compileOutput = `${compiled.stdout}${compiled.stderr}`;
      if (compiled.code !== 0) {
        return {
          stdout: '',
          stderr: clampOutput(compileOutput || 'Compilation Error'),
          compileOutput: clampOutput(compileOutput),
          exitCode: 1,
          timeMs: compiled.ms,
          memoryKb: 0,
          engine: 'local',
        };
      }
    }

    // Interpreted languages read the source file directly; compiled ones run
    // the produced binary.
    const [cmd, args] = runner.command(bin, runner.compile ? outPath : srcPath);
    const result = await runProcess(cmd, args, {
      stdin,
      timeoutMs,
      cwd: dir,
      env: { NODE_OPTIONS: `--max-old-space-size=${memoryMb}` },
    });

    return {
      stdout: clampOutput(result.stdout),
      stderr: result.killedForTime
        ? `Time Limit Exceeded (${timeoutMs} ms)`
        : clampOutput(result.stderr),
      compileOutput: clampOutput(compileOutput),
      exitCode: result.killedForTime ? 124 : result.code,
      timeMs: result.ms,
      memoryKb: 0,
      engine: 'local',
    };
  } finally {
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Which backend would serve a request right now (shown in the UI). */
export function activeEngine() {
  if (config.execution.judge0Url && config.execution.judge0Key) return 'judge0';
  if (config.execution.pistonUrl) return 'piston';
  return 'local';
}

export default { execute, activeEngine };
