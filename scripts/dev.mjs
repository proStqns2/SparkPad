#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// scripts/dev.mjs — one-command development environment for the monorepo.
//
//   npm run dev
//
// Starts the two applications that make up a dev stack:
//
//   apps/web  (@sparkpad/web)  Next.js on an internal port (default 3001)
//   apps/api  (@sparkpad/api)  the Express + Socket.io engine on 3000
//
// The engine proxies everything that is not `/api/*` or `/socket.io` to Next,
// so the whole app lives on a single origin: no CORS, no cookie/host mismatch,
// and the Arena preview proxy works unchanged.
//
// Either process dying takes the whole stack down — a half-running dev stack
// produces confusing "Failed to fetch" errors that look like app bugs.
// ─────────────────────────────────────────────────────────────────────────────
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB_DIR = path.join(ROOT, 'apps', 'web');
const API_DIR = path.join(ROOT, 'apps', 'api');
const ENGINE_PORT = process.env.ENGINE_PORT || process.env.PORT || '3000';
const NEXT_PORT = process.env.NEXT_PORT || '3001';

// A separate dist dir keeps `next dev` from clobbering (or being clobbered by)
// a production `next build`, so you can build and keep developing.
const DEV_DIST = process.env.NEXT_DEV_DIST_DIR || '.next-dev';

const children = [];
let shuttingDown = false;

const COLORS = { web: '\x1b[36m', api: '\x1b[35m', reset: '\x1b[0m', dim: '\x1b[2m' };

function run(name, cwd, command, args, env = {}) {
  const child = spawn(command, args, {
    cwd,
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
  child.on('error', (error) => {
    if (shuttingDown) return;
    console.error(`${prefix}failed to start: ${error.message}`);
    shutdown(1);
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
  SparkForge dev environment
  ${COLORS.dim}─────────────────────────────────────${COLORS.reset}
  app      →  http://localhost:${ENGINE_PORT}
  web      →  apps/web          internal :${NEXT_PORT}
  api      →  apps/api          /api/*  +  /socket.io
`);

run('web', WEB_DIR, 'npx', ['next', 'dev', '-H', '127.0.0.1', '-p', NEXT_PORT], {
  NEXT_DIST_DIR: DEV_DIST,
  NEXT_UPSTREAM: `http://127.0.0.1:${NEXT_PORT}`,
});

// Give Next a head start so the very first proxied request doesn't hit a dead
// upstream and return a 502 that looks like an engine bug.
setTimeout(() => {
  run('api', API_DIR, 'node', ['server/index.js'], {
    ENGINE_PORT,
    NEXT_UPSTREAM: `http://127.0.0.1:${NEXT_PORT}`,
  });
}, 1500);
