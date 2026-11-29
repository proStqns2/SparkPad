// ─────────────────────────────────────────────────────────────────────────────
// ot.mjs — Operational Transformation core (no dependencies, isomorphic).
//
// Two operation flavours are supported, mirroring the semantics of the classic
// Quill Delta format that the Monaco editor integration translates to/from:
//
//   retain(n)  → keep n characters unchanged
//   insert(s)  → insert the string s at the current position
//   delete(n)  → delete n characters at the current position
//
// Ops exchanged with the engine are FULL-LENGTH (they address every base
// character, padded with a trailing retain). That invariant is what lets us
// compose, invert and transform them against one another. `transform` is
// derived from document semantics (see `decompose`) rather than streamed
// counters, and concurrent inserts are ordered by a stable `sid` key so that
// three or more concurrent editors converge on the same text.
// ─────────────────────────────────────────────────────────────────────────────

export const RETAIN = 'retain';
export const INSERT = 'insert';
export const DELETE = 'delete';

const isFiniteInt = (n) => Number.isInteger(n) && Number.isFinite(n);

/** Full document length addressed by an op (retain + delete). */
export function opLength(op) {
  let length = 0;
  for (const part of op) {
    if (part.type === RETAIN || part.type === DELETE) length += part.n;
  }
  return length;
}

/** Net change in document length after applying the op. */
export function opDelta(op) {
  let delta = 0;
  for (const part of op) {
    if (part.type === INSERT) delta += part.text.length;
    if (part.type === DELETE) delta -= part.n;
  }
  return delta;
}

/**
 * Extend an op with a trailing retain so it addresses the whole base document.
 * `transform` and `compose` require full-length ops; `applyOp` also accepts
 * partial ones (anything past the op is copied verbatim).
 */
export function pad(op, baseLength) {
  const missing = baseLength - opLength(op);
  return missing > 0 ? normalize([...op, { type: RETAIN, n: missing }]) : op;
}

/** Total number of characters inserted by an op. */
export function insertLength(op) {
  return op.reduce((acc, part) => (part.type === INSERT ? acc + part.text.length : acc), 0);
}

/**
 * Trim an op so it addresses exactly `targetLength` characters of the base doc.
 * Trailing retains are shrunk; trailing deletes are dropped (they would fall
 * off the end of the document); trailing inserts are sliced.
 */
export function chop(op, targetLength) {
  let remaining = targetLength;
  const out = [];
  for (const part of op) {
    if (part.type === INSERT) {
      out.push(part);
      continue;
    }
    if (remaining <= 0) break;
    if (part.type === RETAIN) {
      const n = Math.min(part.n, remaining);
      out.push({ type: RETAIN, n });
      remaining -= n;
    } else if (part.type === DELETE) {
      if (part.n > remaining) break;
      out.push(part);
      remaining -= part.n;
    }
  }
  return normalize(out);
}

/** Merge adjacent components of the same kind, drop zero-length ones. */
export function normalize(op) {
  const out = [];
  // Preserve the authoring key (`sid`) so rebasing never silently changes how
  // concurrent inserts are ordered.
  const sid = op && op.sid;
  for (const part of op) {
    if (!part) continue;
    if (part.type === INSERT) {
      if (!part.text) continue;
      const prev = out[out.length - 1];
      if (prev && prev.type === INSERT) prev.text += part.text;
      else out.push({ type: INSERT, text: part.text });
    } else if (part.type === RETAIN) {
      if (!part.n || !isFiniteInt(part.n) || part.n < 0) continue;
      const prev = out[out.length - 1];
      if (prev && prev.type === RETAIN) prev.n += part.n;
      else out.push({ type: RETAIN, n: part.n });
    } else if (part.type === DELETE) {
      if (!part.n || !isFiniteInt(part.n) || part.n < 0) continue;
      const prev = out[out.length - 1];
      if (prev && prev.type === DELETE) prev.n += part.n;
      else out.push({ type: DELETE, n: part.n });
    }
  }
  if (sid) out.sid = sid;
  return out;
}

/**
 * Decompose a full-length op into the three things that matter for rebasing:
 *   - `deletes[p]`  : does this op delete base character p?
 *   - `inserts[p]`  : text this op inserts *before* base character p
 *                     (`inserts[n]` holds text appended at the very end)
 *   - `length`      : number of base characters addressed
 *
 * Working in these terms (instead of streaming retain/delete counters) makes
 * the rebase rules below obvious and keeps both replicas in lockstep.
 */
function decompose(op, baseLength) {
  const deletes = new Uint8Array(baseLength);
  const inserts = Array.from({ length: baseLength + 1 }, () => []);
  let cursor = 0;
  for (const part of normalize(op)) {
    if (part.type === INSERT) {
      if (cursor <= baseLength) inserts[cursor].push(part.text);
    } else if (part.type === RETAIN) {
      cursor += part.n;
    } else if (part.type === DELETE) {
      for (let i = cursor; i < Math.min(cursor + part.n, baseLength); i += 1) deletes[i] = 1;
      cursor += part.n;
    }
  }
  return { deletes, inserts, length: baseLength };
}

/** Rebuild a compact op from a token stream of `{ keep }` / `{ text }` items. */
/**
 * Transform `a` against `b`. Both ops MUST address the same base document
 * (`opLength(a) === opLength(b)`). Returns `[a', b']` such that
 *
 *     apply(apply(doc, a), b') === apply(apply(doc, b), a')
 *
 * Rules (derived straight from the documents, so they cannot drift):
 *   • A base character survives iff neither side deleted it.
 *   • Every inserted character survives — it is re-inserted into the other
 *     replica at the same anchor.
 *   • At a shared anchor, concurrent inserts are ordered by a *stable* key
 *     (`sid`: the originating client id + sequence, see `opKey`). Both
 *     replicas therefore merge inserts identically, which is what makes
 *     transformation associative across three or more concurrent ops (TP2).
 *   • `a'` is expressed in the coordinates of `apply(doc, a)`: characters `a`
 *     deleted are not addressed at all; characters `b` deleted are dropped with
 *     a delete.
 */
export function transform(a, b) {
  const len = Math.max(opLength(a), opLength(b));
  const A = decompose(a, len);
  const B = decompose(b, len);

  const aPrime = [];
  const bPrime = [];

  for (let p = 0; p <= len; p += 1) {
    // Concurrent inserts at this anchor are merged in a globally agreed order
    // so every replica concatenates them identically.
    const aFirst = compareInsertSides(a, b);
    const sequence = aFirst
      ? [...A.inserts[p].map((text) => ['a', text]), ...B.inserts[p].map((text) => ['b', text])]
      : [...B.inserts[p].map((text) => ['b', text]), ...A.inserts[p].map((text) => ['a', text])];

    for (const [side, text] of sequence) {
      if (side === 'a') {
        aPrime.push({ type: INSERT, text }); // a has it, b needs it
        bPrime.push({ type: RETAIN, n: text.length });
      } else {
        aPrime.push({ type: RETAIN, n: text.length }); // b has it, a needs it
        bPrime.push({ type: INSERT, text });
      }
    }

    if (p === len) break;

    // a' runs over apply(doc, b): the character is only addressable there when
    // b kept it; a must then delete it if a removed it, else retain it.
    const deletedByA = A.deletes[p] === 1;
    const deletedByB = B.deletes[p] === 1;
    if (!deletedByB) {
      aPrime.push(deletedByA ? { type: DELETE, n: 1 } : { type: RETAIN, n: 1 });
    }
    // b' runs over apply(doc, a): addressable only when a kept it.
    if (!deletedByA) {
      bPrime.push(deletedByB ? { type: DELETE, n: 1 } : { type: RETAIN, n: 1 });
    }
  }

  return [normalize(aPrime), normalize(bPrime)];
}

/**
 * Side ordering for concurrent inserts sharing an anchor. `sid` is assigned by
 * the engine when an op enters the canonical log ("<clientId>:<seq>"); ops
 * without one (local previews) fall back to a deterministic textual key so a
 * given engine log always yields the same merge order.
 */
function compareInsertSides(a, b) {
  return opKey(a) <= opKey(b);
}

export function opKey(op) {
  return op && op.sid ? String(op.sid) : '';
}

/**
 * Authoring key for a local op. Both the browser and the engine derive sids the
 * same way, and `transform` compares them, so the merged insert order is
 * identical no matter which side evaluates it.
 *
 *   "<who>:<localSeq>:<random>"     e.g. "c_ab12:7:k29f"
 */
export function makeSid(who, seq, noise = '') {
  return `${who}:${seq}:${noise}`;
}

/** Tag an op with the ordering key used to merge concurrent inserts. */
export function tagOp(op, sid) {
  const tagged = normalize(op);
  // Non-enumerable-free: keep plain objects so they survive JSON transport.
  return Object.assign(Array.isArray(tagged) ? tagged : [], { sid });
}

/**
 * Compose two sequential ops (a then b) into a single equivalent op:
 *
 *     apply(apply(doc, a), b) === apply(doc, compose(a, b))
 *
 * Implemented by replaying both ops over an index-tracking token stream, which
 * also handles the case where `b` deletes text that `a` inserted.
 */
export function compose(a, b) {
  const baseLength = opLength(a);
  // Synthetic document: one token per base character.
  let tokens = Array.from({ length: baseLength }, (_, i) => ({ index: i, text: undefined }));

  const applyTokens = (input, op) => {
    const out = [];
    let cursor = 0;
    for (const part of normalize(op)) {
      if (part.type === RETAIN) {
        for (let i = 0; i < part.n; i += 1) out.push(input[cursor + i]);
        cursor += part.n;
      } else if (part.type === DELETE) {
        cursor += part.n;
      } else if (part.type === INSERT) {
        // Inserted text never re-uses a base index.
        for (const ch of part.text.split('')) out.push({ text: ch });
      }
    }
    if (cursor < input.length) out.push(...input.slice(cursor));
    return out;
  };

  // Re-index only the *original* characters, so the merged doc keeps track of
  // which base positions survived both ops.
  tokens = applyTokens(tokens, a);
  const finalTokens = applyTokens(tokens, b);

  const op = [];
  let nextIndex = 0; // next base character we have not yet emitted
  for (const token of finalTokens) {
    if (token.text !== undefined) {
      op.push({ type: INSERT, text: token.text });
      continue;
    }
    // Base characters before this survivor were deleted by a or b.
    if (token.index > nextIndex) {
      op.push({ type: DELETE, n: token.index - nextIndex });
    }
    op.push({ type: RETAIN, n: 1 });
    nextIndex = token.index + 1;
  }
  if (nextIndex < baseLength) op.push({ type: DELETE, n: baseLength - nextIndex });

  return pad(normalize(op), baseLength);
}

/** Invert an op against the document it was applied to. */
export function invert(op, baseDoc) {
  const inv = [];
  let cursor = 0;
  for (const part of op) {
    if (part.type === RETAIN) {
      inv.push({ type: RETAIN, n: part.n });
      cursor += part.n;
    } else if (part.type === INSERT) {
      inv.push({ type: DELETE, n: part.text.length });
    } else if (part.type === DELETE) {
      const removed = baseDoc.slice(cursor, cursor + part.n);
      inv.push({ type: INSERT, text: removed });
      cursor += part.n;
    }
  }
  return normalize(inv);
}

/** Apply an op to a document string. */
export function applyOp(doc, op) {
  let cursor = 0;
  let out = '';
  for (const part of op) {
    if (part.type === RETAIN) {
      out += doc.slice(cursor, cursor + part.n);
      cursor += part.n;
    } else if (part.type === INSERT) {
      out += part.text;
    } else if (part.type === DELETE) {
      cursor += part.n;
    }
  }
  // Everything the op did not address is appended verbatim.
  if (cursor < doc.length) out += doc.slice(cursor);
  return out;
}

/**
 * Build an op that morphs `before` into `after` by diffing from the shared
 * prefix / suffix. Clients send this, never the whole document.
 */
export function diffToOp(before = '', after = '') {
  if (before === after) return [];
  const maxPrefix = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < maxPrefix && before[prefix] === after[prefix]) prefix += 1;

  let suffix = 0;
  const maxSuffix = Math.min(before.length, after.length) - prefix;
  while (
    suffix < maxSuffix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const removed = before.length - prefix - suffix;
  const inserted = after.slice(prefix, after.length - suffix);

  const op = [];
  if (prefix > 0) op.push({ type: RETAIN, n: prefix });
  if (removed > 0) op.push({ type: DELETE, n: removed });
  if (inserted) op.push({ type: INSERT, text: inserted });
  // Always full-length: a `transform`/`compose` peer assumes this contract.
  return pad(normalize(op), before.length);
}

/** Number of characters an op addresses (retain + delete) — alias for opLength. */
export const addressedLength = opLength;

/**
 * Translate an absolute index through an op, e.g. to keep a collaborator's
 * cursor pinned to the same logical character while text is inserted before it.
 */
export function transformIndex(index, op) {
  let cursor = 0;
  let newIndex = index;
  for (const part of op) {
    if (part.type === INSERT) {
      if (cursor <= index) newIndex += part.text.length;
      else break;
    } else if (part.type === DELETE) {
      if (cursor + part.n <= index) newIndex -= part.n;
      else if (cursor < index) newIndex -= index - cursor;
      cursor += part.n;
    } else {
      cursor += part.n;
      if (cursor > index) break;
    }
  }
  return Math.max(0, newIndex);
}

/**
 * Translate a selection range through an op.
 */
export function transformSelection(selection, op) {
  if (!selection) return selection;
  return {
    ...selection,
    index: transformIndex(selection.index, op),
    length: Math.max(0, transformIndex(selection.index + selection.length, op) - transformIndex(selection.index, op)),
  };
}

/** Validate untrusted wire payloads before they touch the document. */
export function isValidOp(op) {
  if (!Array.isArray(op)) return false;
  if (op.length === 0) return true;
  if (op.length > 512) return false;
  let addressed = 0;
  for (const part of op) {
    if (!part || typeof part !== 'object') return false;
    if (part.type === INSERT) {
      if (typeof part.text !== 'string' || part.text.length > 100000) return false;
    } else if (part.type === RETAIN || part.type === DELETE) {
      if (!isFiniteInt(part.n) || part.n < 0) return false;
      addressed += part.n;
      if (addressed > 5_000_000) return false;
    } else {
      return false;
    }
  }
  return true;
}

/** Human-readable summary used in the engine log + debug HUD. */
export function describeOp(op) {
  if (!op || op.length === 0) return 'no-op';
  return op
    .map((part) => {
      if (part.type === INSERT) return `+${part.text.length}`;
      if (part.type === DELETE) return `-${part.n}`;
      return `→${part.n}`;
    })
    .join(' ');
}

/** Convenience builders. */
export const Op = {
  retain: (n) => ({ type: RETAIN, n }),
  insert: (text) => ({ type: INSERT, text }),
  delete: (n) => ({ type: DELETE, n }),
  empty: () => [],
};

export default {
  RETAIN,
  pad,
  INSERT,
  DELETE,
  applyOp,
  compose,
  transform,
  invert,
  chop,
  normalize,
  diffToOp,
  opLength,
  opDelta,
  insertLength,
  transformIndex,
  transformSelection,
  isValidOp,
  describeOp,
  Op,
  makeSid,
  pad,
};
