#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// scripts/dev.mjs — one-command development environment.
//
//   npm run dev
//
// Starts Next.js on an internal port (3001) and the SparkPad engine on 3000.
// The engine proxies everything that isn't /api or /socket.io to Next, so the
// whole app lives on a single origin: no CORS, no cookie/host mismatch, and the
// sandbox preview proxy works unchanged.
// ─────────────────────────────────────────────────────────────────────────────
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE_PORT = process.env.ENGINE_PORT || process.env.PORT || '3000';
const NEXT_PORT = process.env.NEXT_PORT || '3001';

const children = [];
let shuttingDown = false;

const COLORS = { next: '\x1b[36m', engine: '\x1b[35m', reset: '\x1b[0m', dim: '\x1b[2m' };

function run(name, command, args, env = {}) {
  const child = spawn(command, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });
  children.push({ name, child });

  const prefix = `${COLORS[name] || ''}[${name}]${COLORS.reset} `;
  const pipe = (stream, target) => {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) target.write(`${prefix}${line}\n`);
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);

  child.on('exit', (code) => {
    if (shuttingDown) return;
    console.log(`${prefix}exited with code ${code}`);
    shutdown(code ?? 1);
  });

  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const { child } of children) {
    try {
      child.kill('SIGTERM');
    } catch {
      /* already gone */
    }
  }
  setTimeout(() => process.exit(code), 400);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log(`
  SparkPad dev environment
  ${COLORS.dim}─────────────────────────────────────${COLORS.reset}
  app      →  http://localhost:${ENGINE_PORT}
  next     →  internal :${NEXT_PORT}
  api      →  /api/*        (engine)
  realtime →  /socket.io    (engine)
`);

// A separate dist dir keeps `next dev` from clobbering (or being clobbered by)
// a production `next build`, so you can build and keep developing.
const devDist = process.env.NEXT_DEV_DIST_DIR || '.next-dev';

run('next', 'npx', ['next', 'dev', '-H', '127.0.0.1', '-p', NEXT_PORT], {
  NEXT_DIST_DIR: devDist,
  NEXT_UPSTREAM: `http://127.0.0.1:${NEXT_PORT}`,
});

// Give Next a head start so the very first request doesn't hit a dead upstream.
setTimeout(() => {
  run('engine', 'node', ['server/index.js'], {
    ENGINE_PORT,
    NEXT_UPSTREAM: `http://127.0.0.1:${NEXT_PORT}`,
  });
}, 1200);
