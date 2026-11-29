// ─────────────────────────────────────────────────────────────────────────────
// packages/shared-types/index.mjs — the package barrel.
//
// Exports are explicit (not `export *`) so a rename in one domain module can
// never silently shadow an export from another. If two modules ever collide,
// this file fails loudly instead of producing last-one-wins ambiguity.
// ─────────────────────────────────────────────────────────────────────────────

// ── Operational transformation ───────────────────────────────────────────────
export {
  RETAIN,
  INSERT,
  DELETE,
  Op,
  opLength,
  opDelta,
  pad,
  insertLength,
  chop,
  normalize,
  transform,
  opKey,
  makeSid,
  tagOp,
  compose,
  invert,
  applyOp,
  diffToOp,
  addressedLength,
  transformIndex,
  transformSelection,
  isValidOp,
  describeOp,
} from './ot.mjs';

// ── Language catalogue ───────────────────────────────────────────────────────
export {
  LANGUAGES,
  LANGUAGE_BY_ID,
  EXECUTABLE_LANGUAGES,
  DEFAULT_STARTER_FILES,
  getLanguage,
  languageByExtension,
  boilerplateFor,
  fromMonacoId,
} from './languages.mjs';

// ── Interview problem bank ───────────────────────────────────────────────────
export {
  PROBLEMS,
  PROBLEM_BY_ID,
  DIFFICULTY_ORDER,
  problemBoilerplate,
} from './problems.mjs';

// `sol` (a private comment-prefix helper inside problems.mjs) is deliberately
// NOT re-exported here: it is an implementation detail, and a bare `sol` at the
// barrel would be meaningless. Import it from 'sparkpad-shared/problems' if a
// tool ever genuinely needs it.

export const SHARED_PACKAGE_VERSION = '1.0.0';
