// ─────────────────────────────────────────────────────────────────────────────
// server/rebase.js — the one and only place the engine integrates a client op.
//
// Kept dependency-free and side-effect-free so the whole collaboration protocol
// can be simulated headlessly (scripts/test-collab.mjs).
// ─────────────────────────────────────────────────────────────────────────────
import { applyOp, normalize, pad, transform, isValidOp } from 'sparkpad-shared/ot';

/**
 * Integrate an op authored against `baseRevision` into the canonical log.
 *
 * The client authors its op against the document as of `baseRevision` (its last
 * acknowledged server state). We rebase that op over every op committed since,
 * then apply it. `log[i].op` is the *rebased* op for revision `i + 1`, which
 * lives in the same coordinate space as the document the next op will be
 * rebased against — that is what makes sequential transformation correct here.
 *
 * @param {object} args
 * @param {string} args.content          current canonical document
 * @param {{rev:number, op:any[]}[]} args.log   committed ops (index = rev-1)
 * @param {number} args.baseRevision     revision the client authored against
 * @param {any[]} args.op                client op (full length, addresses base doc)
 * @param {string} args.sid              server-side fallback ordering key
 * @returns {{ok:boolean, content?:string, revision?:number, op?:any[], reason?:string}}
 */
export function integrate({ content, log, baseRevision, op, sid }) {
  if (!isValidOp(op)) return { ok: false, reason: 'invalid-op' };
  if (!Number.isInteger(baseRevision) || baseRevision < 0 || baseRevision > log.length) {
    return { ok: false, reason: 'bad-revision' };
  }

  // Length of the document as it was at `baseRevision`.
  let baseLength = content.length;
  for (let i = baseRevision; i < log.length; i += 1) {
    const delta = log[i].op.reduce(
      (acc, p) => (p.type === 'insert' ? acc + p.text.length : p.type === 'delete' ? acc - p.n : acc),
      0,
    );
    baseLength -= delta;
  }
  if (baseLength < 0) return { ok: false, reason: 'bad-revision' };

  // The author's ordering key must be attached BEFORE any transform happens:
  // `transform` compares it to decide the merge order of concurrent inserts, so
  // attaching it afterwards would let the engine and the browser disagree.
  const authorKey = op.sid || sid;
  let rebased = pad(normalize(op), baseLength);
  rebased.sid = authorKey;
  if (addressedLength(rebased) !== baseLength) {
    return { ok: false, reason: 'length-mismatch' };
  }

  for (let i = baseRevision; i < log.length; i += 1) {
    const [next] = transform(rebased, log[i].op);
    next.sid = authorKey;
    rebased = next;
  }

  return {
    ok: true,
    content: applyOp(content, rebased),
    revision: log.length + 1,
    op: rebased,
  };
}

function addressedLength(op) {
  let total = 0;
  for (const part of op) {
    if (part.type === 'retain' || part.type === 'delete') total += part.n;
  }
  return total;
}

export default { integrate };
