#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// scripts/check-env.mjs — preflight check for `.env.local`.
// Run with: npm run setup
// ─────────────────────────────────────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB_DIR = path.join(ROOT, 'apps', 'web');
const envPath = path.join(ROOT, '.env.local');

const green = (s) => `\x1b[32m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;

if (!fs.existsSync(envPath)) {
  console.log(yellow('\nNo .env.local found — copying .env.example.\n'));
  fs.copyFileSync(path.join(ROOT, '.env.example'), envPath);
}

dotenv.config({ path: envPath });
const env = process.env;

const checks = [
  {
    key: 'NEXT_PUBLIC_SUPABASE_URL',
    required: true,
    hint: 'Supabase → Project Settings → API → Project URL',
    test: (v) => /^https:\/\/.+\.supabase\.co$/.test(v),
  },
  {
    key: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    required: true,
    hint: 'Supabase → Project Settings → API → anon public key',
    test: (v) => v.length > 40,
  },
  {
    key: 'SUPABASE_SERVICE_ROLE_KEY',
    required: false,
    hint: 'Enables durable room snapshots + execution history. Server-only — never expose it.',
    test: (v) => v.length > 40,
  },
  { key: 'ENGINE_SECRET', required: true, hint: 'Any long random string; signs room tokens.', test: (v) => v.length >= 16 && v !== 'change-me-to-a-long-random-string' },
  { key: 'JUDGE0_KEY', required: false, hint: 'Optional. Without it the engine falls back to Piston / the local runner.' },
  { key: 'PISTON_URL', required: false, hint: 'Optional public execution API (defaults to emkc.org).' },
  { key: 'NEXT_PUBLIC_TURN_URL', required: false, hint: 'Optional TURN relay — needed for ~10-15% of NATs.' },
];

console.log('\n  SparkPad environment check\n  ─────────────────────────────');
let problems = 0;

for (const check of checks) {
  const value = env[check.key] || '';
  const present = Boolean(value) && !value.includes('your-') && !value.includes('change-me');
  const valid = present && (!check.test || check.test(value));

  if (valid) {
    console.log(`  ${green('✓')} ${check.key}`);
  } else if (check.required) {
    problems += 1;
    console.log(`  ${red('✗')} ${check.key}  ${dim(`— ${check.hint}`)}`);
  } else {
    console.log(`  ${yellow('○')} ${check.key} ${dim('(optional)')}  ${dim(check.hint || '')}`);
  }
}

// Toolchain probe for the local execution runner.
const toolchains = [
  ['python3', 'Python'],
  ['node', 'Node.js'],
  ['bash', 'Bash'],
  ['gcc', 'C'],
  ['g++', 'C++'],
  ['javac', 'Java'],
  ['go', 'Go'],
  ['rustc', 'Rust'],
];

const { execFileSync } = await import('node:child_process');
const available = [];
for (const [bin, label] of toolchains) {
  try {
    execFileSync('which', [bin], { stdio: 'ignore' });
    available.push(label);
  } catch {
    /* not installed */
  }
}

console.log(`\n  Local execution toolchains: ${available.length ? green(available.join(', ')) : red('none')}`);
console.log(dim('  (Judge0 or Piston cover languages missing locally. Configuring JUDGE0_KEY is recommended.)'));

console.log('\n  ─────────────────────────────');
if (problems === 0) {
  console.log(`  ${green('Ready.')} Run ${dim('npm run dev')} and open http://localhost:3000\n`);
} else {
  console.log(`  ${yellow(`${problems} required value${problems === 1 ? '' : 's'} missing.`)} The app still boots in demo mode,\n  but auth/history need Supabase. Edit ${dim('.env.local')} then re-run npm run setup.\n`);
}
