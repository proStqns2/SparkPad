#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// packages/database/src/migrate.mjs — the migration runner.
//
//   node packages/database/src/migrate.mjs            # apply pending migrations
//   node packages/database/src/migrate.mjs --dry-run  # list what would run
//   node packages/database/src/migrate.mjs --seed      # also apply seed files
//   node packages/database/src/migrate.mjs --status    # show applied/pending
//
// How it works
//   Supabase exposes Postgres over HTTPS but not a generic SQL endpoint, so this
//   runner uses the `pg` protocol when DATABASE_URL is present (Supabase →
//   Settings → Database → Connection string). Without it, the runner prints the
//   exact files to paste into the SQL editor instead of pretending to apply
//   them.
//
// Ledger
//   Applied files are recorded in `public.schema_migrations` with a content
//   hash. A file whose hash changed after being applied is reported as a
//   *drift* rather than silently re-run, because re-running a migration whose
//   body changed is how a schema ends up in a state no file describes.
// ─────────────────────────────────────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PACKAGE_DIR = path.resolve(HERE, '..');
export const MIGRATIONS_DIR = path.join(PACKAGE_DIR, 'migrations');
export const SEED_DIR = path.join(PACKAGE_DIR, 'seed');

const LEDGER_DDL = `
create table if not exists public.schema_migrations (
  filename    text primary key,
  checksum    text not null,
  applied_at  timestamptz not null default now(),
  duration_ms int
);
comment on table public.schema_migrations is
  'Applied migration ledger written by packages/database/src/migrate.mjs.';
`;

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

/**
 * Ordered list of SQL files in a directory. Sorting by filename is the contract:
 * the numeric prefix decides execution order.
 * @param {string} dir
 * @returns {{name:string, file:string, sql:string, checksum:string}[]}
 */
export function readMigrations(dir = MIGRATIONS_DIR) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, 'en'))
    .map((name) => {
      const file = path.join(dir, name);
      const sql = fs.readFileSync(file, 'utf8');
      return { name, file, sql, checksum: sha256(sql) };
    });
}

/**
 * Split a migration into statements that can be sent one at a time.
 *
 * A naive `split(';')` breaks on the two constructs this schema actually uses:
 *   • dollar-quoted function bodies      $$ … ; … $$
 *   • single-quoted strings containing ; 
 * so this walks the file and tracks both. `begin`/`commit` wrappers are dropped
 * because the driver already runs each file in a transaction.
 *
 * @param {string} sql
 * @returns {string[]}
 */
export function splitStatements(sql) {
  const statements = [];
  let current = '';
  let i = 0;
  let dollarTag = null; // the active $$ or $tag$ delimiter
  let inSingle = false;

  while (i < sql.length) {
    const ch = sql[i];
    const rest = sql.slice(i);

    // Line comment: skip to end of line, keep nothing.
    if (!dollarTag && !inSingle && ch === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? sql.length : end;
      continue;
    }

    // Block comment.
    if (!dollarTag && !inSingle && ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? sql.length : end + 2;
      continue;
    }

    // Dollar quote open/close.
    if (!inSingle && ch === '$') {
      const match = rest.match(/^\$[A-Za-z_]*\$/);
      if (match) {
        const tag = match[0];
        if (dollarTag === null) {
          dollarTag = tag;
        } else if (dollarTag === tag) {
          dollarTag = null;
        }
        current += tag;
        i += tag.length;
        continue;
      }
    }

    // Single-quoted string, with '' as the escape.
    if (!dollarTag && ch === "'") {
      if (inSingle && sql[i + 1] === "'") {
        current += "''";
        i += 2;
        continue;
      }
      inSingle = !inSingle;
      current += ch;
      i += 1;
      continue;
    }

    // Statement boundary.
    if (!dollarTag && !inSingle && ch === ';') {
      const trimmed = current.trim();
      if (trimmed && !/^(begin|commit)$/i.test(trimmed)) statements.push(trimmed);
      current = '';
      i += 1;
      continue;
    }

    current += ch;
    i += 1;
  }

  const tail = current.trim();
  if (tail && !/^(begin|commit)$/i.test(tail)) statements.push(tail);
  return statements;
}

/**
 * Work out what to apply, given what the ledger says is already applied.
 * Pure function: no database, no filesystem beyond the parsed inputs.
 *
 * @param {{name:string, checksum:string}[]} migrations
 * @param {Map<string,string>} applied  filename → checksum
 * @returns {{pending:object[], drift:object[], skipped:object[]}}
 */
export function planMigrations(migrations, applied) {
  const pending = [];
  const drift = [];
  const skipped = [];

  for (const migration of migrations) {
    const previous = applied.get(migration.name);
    if (previous === undefined) {
      pending.push(migration);
    } else if (previous !== migration.checksum) {
      drift.push({ ...migration, appliedChecksum: previous });
    } else {
      skipped.push(migration);
    }
  }
  return { pending, drift, skipped };
}

/* c8 ignore start — the CLI shell below needs a live Postgres; the pure parts
   above are what the test suite exercises. */

async function loadPg() {
  try {
    const { default: pg } = await import('pg');
    return pg;
  } catch {
    return null;
  }
}

async function connect(databaseUrl) {
  const pg = await loadPg();
  if (!pg) {
    return { client: null, reason: 'the `pg` package is not installed' };
  }
  const client = new pg.Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  return { client, reason: null };
}

async function appliedLedger(client) {
  const ledger = new Map();
  try {
    const { rows } = await client.query('select filename, checksum from public.schema_migrations');
    for (const row of rows) ledger.set(row.filename, row.checksum);
  } catch {
    // Ledger does not exist yet: nothing is applied.
  }
  return ledger;
}

async function main(argv) {
  const dryRun = argv.includes('--dry-run');
  const withSeed = argv.includes('--seed');
  const statusOnly = argv.includes('--status');
  const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '';

  const migrations = readMigrations();
  const seeds = withSeed ? readMigrations(SEED_DIR) : [];

  if (migrations.length === 0) {
    console.error('No migrations found in', MIGRATIONS_DIR);
    process.exitCode = 1;
    return;
  }

  if (!databaseUrl) {
    console.log('\nDATABASE_URL is not set — printing the plan instead of applying it.\n');
    console.log('  Set DATABASE_URL to the Supabase connection string to apply these automatically:');
    console.log('  Supabase → Project Settings → Database → Connection string → URI\n');
    for (const migration of migrations) {
      console.log(`  • ${migration.name}  (${splitStatements(migration.sql).length} statements)`);
    }
    if (withSeed) {
      for (const seed of seeds) console.log(`  • seed/${seed.name}`);
    }
    console.log('\n  Or paste each file, in order, into the Supabase SQL Editor.\n');
    return;
  }

  const { client, reason } = await connect(databaseUrl);
  if (!client) {
    console.error(`Cannot connect: ${reason}. Install it with \`npm i -D pg\`.`);
    process.exitCode = 1;
    return;
  }

  try {
    await client.query(LEDGER_DDL);
    const applied = await appliedLedger(client);
    const { pending, drift, skipped } = planMigrations(migrations, applied);

    if (drift.length) {
      console.error('\nDrift detected — these files changed after they were applied:');
      for (const file of drift) {
        console.error(`  ! ${file.name}\n      ledger: ${file.appliedChecksum.slice(0, 12)}…\n      disk:   ${file.checksum.slice(0, 12)}…`);
      }
      console.error('\nRefusing to continue. Add a new migration instead of editing an applied one.\n');
      process.exitCode = 1;
      return;
    }

    if (statusOnly) {
      for (const migration of migrations) {
        const state = applied.has(migration.name) ? 'applied' : 'pending';
        console.log(`  ${state === 'applied' ? '✓' : '·'} ${migration.name}  [${state}]`);
      }
      console.log(`\n  ${skipped.length} applied, ${pending.length} pending, ${drift.length} drifted.`);
      return;
    }

    if (pending.length === 0) {
      console.log('Schema is up to date.');
    }

    for (const migration of pending) {
      const statements = splitStatements(migration.sql);
      console.log(`→ ${migration.name} (${statements.length} statements)`);
      if (dryRun) continue;

      const started = Date.now();
      await client.query('begin');
      try {
        for (const statement of statements) await client.query(statement);
        await client.query(
          'insert into public.schema_migrations (filename, checksum, duration_ms) values ($1, $2, $3)',
          [migration.name, migration.checksum, Date.now() - started],
        );
        await client.query('commit');
        console.log(`  ✓ applied in ${Date.now() - started}ms`);
      } catch (error) {
        await client.query('rollback');
        console.error(`  ✗ failed: ${error.message}`);
        if (error.position) {
          const pos = Number(error.position);
          console.error(`    at character ${pos}: ${migration.sql.slice(Math.max(0, pos - 80), pos + 80)}`);
        }
        throw error;
      }
    }

    for (const seed of seeds) {
      console.log(`→ seed/${seed.name}`);
      if (dryRun) continue;
      await client.query('begin');
      try {
        for (const statement of splitStatements(seed.sql)) await client.query(statement);
        await client.query('commit');
        console.log('  ✓ applied');
      } catch (error) {
        await client.query('rollback');
        console.error(`  ✗ failed: ${error.message}`);
        throw error;
      }
    }

    console.log('\nDone.');
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

/* c8 ignore stop */
