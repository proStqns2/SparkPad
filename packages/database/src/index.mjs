// ─────────────────────────────────────────────────────────────────────────────
// packages/database/src/index.mjs — the package barrel.
//
// Note the split: this barrel is safe to import from anywhere (it has no driver
// dependency). The admin client is exported from here too, but constructing it
// in a browser throws by design (see client.mjs).
// ─────────────────────────────────────────────────────────────────────────────
export {
  TABLES,
  VIEWS,
  FUNCTIONS,
  ENUMS,
  ROOM_CODE_PATTERN,
  RUBRIC_DIMENSIONS,
  ROOM_SNAPSHOT_TTL_MS,
  selectColumns,
  inList,
} from './sql.js';

export {
  createServerClient,
  createAdminClient,
  healthCheck,
  resetClients,
} from './client.mjs';

export const DATABASE_PACKAGE_VERSION = '1.0.0';
