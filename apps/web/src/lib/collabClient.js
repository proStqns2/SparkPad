// ─────────────────────────────────────────────────────────────────────────────
// src/lib/collabClient.js — client half of the OT protocol.
//
// Pure JavaScript (no React, no DOM) so it can be unit-tested headlessly and
// driven by any editor binding.
//
// Model
//   serverDoc   the last document confirmed by the engine
//   pending[]   local ops not yet acknowledged, in send order
//   doc         serverDoc + pending applied  (what the user sees)
//
// Every method returns the new visible document so the editor binding can
// update Monaco without re-deriving state.
// ─────────────────────────────────────────────────────────────────────────────
import {
  applyOp,
  diffToOp,
  makeSid,
  normalize,
  pad,
  transform,
  transformSelection,
} from 'sparkpad-shared/ot';

export class CollabClient {
  /**
   * @param {object} options
   * @param {string} options.initialDoc
   * @param {number} [options.revision]          server revision of initialDoc
   * @param {(op:any[], baseRevision:number, sid?:string)=>void} options.send   transport hook
   * @param {(doc:string)=>void} [options.onDoc]                   applied-doc hook
   */
  constructor({ initialDoc = '', revision = 0, send, onDoc, clientId }) {
    /** Stable identity used to order our inserts against other people's. */
    this.clientId =
      clientId ||
      `c_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
    this.serverDoc = initialDoc;
    this.doc = initialDoc;
    this.revision = revision;
    this.pending = [];
    this.send = send || (() => {});
    this.onDoc = onDoc || (() => {});
    this.seq = 0;
    /** revision at which the head of `pending` was authored */
    this.pendingBaseRevision = revision;
    /** every unacked op keeps the sid its author used (engine compares these) */
    this.pendingSids = [];
    this.confirmed = []; // sids awaiting ack (diagnostics only)
    this.listeners = new Set();
  }

  get hasPending() {
    return this.pending.length > 0;
  }

  /** Number of local ops awaiting acknowledgement (drives the sync badge). */
  get pendingCount() {
    return this.pending.length;
  }

  /**
   * Apply a local edit. `nextDoc` is the full new document (Monaco gives us
   * that); we diff it against the current visible document to get an op.
   * @returns {{doc:string, op:any[]|null}}
   */
  applyLocal(nextDoc) {
    if (typeof nextDoc !== 'string' || nextDoc === this.doc) {
      return { doc: this.doc, op: null };
    }
    const op = diffToOp(this.doc, nextDoc);
    if (op.length === 0) {
      this.doc = nextDoc;
      return { doc: this.doc, op: null };
    }
    // The author's stable ordering key — the engine preserves it through every
    // rebase so concurrent inserts at the same anchor merge identically in both
    // directions.
    this.seq += 1;
    op.sid = makeSid(this.clientId, this.seq);

    // Send only the head of the queue: everything after it is still being
    // composed against the same base revision.
    const wasEmpty = this.pending.length === 0;
    if (wasEmpty) this.pendingBaseRevision = this.revision;

    this.pending.push(op);
    this.doc = nextDoc;

    this.pendingSids.push(op.sid);
    if (wasEmpty) {
      this.send(op, this.pendingBaseRevision, op.sid);
    }
    this.emit();
    return { doc: this.doc, op };
  }

  /**
   * A remote op arrived from the engine (already rebased by the server for the
   * revision it was applied at).
   */
  receiveRemote(op, revision) {
    if (!Array.isArray(op) || op.length === 0) {
      if (Number.isInteger(revision)) this.revision = Math.max(this.revision, revision);
      return this.doc;
    }
    // Already incorporated (our own ack raced ahead of the broadcast, or a
    // retransmit). Applying it twice would duplicate the text.
    if (Number.isInteger(revision) && revision <= this.revision) {
      return this.doc;
    }

    // 1. Rebase each unacknowledged local op over the incoming one. `cursor`
    //    walks forward as the remote op is transformed against each of them.
    //    Note: this deliberately transforms by iteration rather than using the
    //    associativity of `transform`, because the engine rebases ops one at a
    //    time exactly like this — matching its arithmetic keeps the two halves
    //    bit-for-bit identical even when inserts share an anchor.
    let cursor = op;
    const rebasedPending = [];
    for (const localOp of this.pending) {
      const [cursorNext, localNext] = transform(cursor, localOp);
      // Preserve both authors' ordering keys across the transform, otherwise the
      // next rebase would lose the tie-break and duplicate/relocate inserts.
      cursorNext.sid = cursor.sid;
      localNext.sid = localOp.sid;
      rebasedPending.push(localNext);
      cursor = cursorNext;
    }

    // 2. Advance the confirmed document with the ORIGINAL remote op (it was
    //    authored against exactly that document).
    this.serverDoc = applyOp(this.serverDoc, op);
    this.pending = rebasedPending;

    // Broadcasts can arrive slightly out of order relative to our own ack, so the
    // revision only ever moves forward — it is never reset to a staler value.
    if (Number.isInteger(revision)) this.revision = Math.max(this.revision, revision);
    else this.revision += 1;

    // The pending ops were just rebased onto this new confirmed document, so the
    // revision they are authored against moves forward with it. Without this the
    // engine would rebase them over the same remote op a second time.
    if (this.pending.length > 0) {
      this.pendingBaseRevision = Math.max(this.pendingBaseRevision, this.revision);
    }

    // 3. Re-apply the rebased local edits on top of the new confirmed document.
    this.doc = this.pending.reduce((acc, localOp) => applyOp(acc, localOp), this.serverDoc);
    this.onDoc(this.doc);
    this.emit();
    return this.doc;
  }

  /** The engine acknowledged our head op — promote it into serverDoc. */
  receiveAck({ revision, sid } = {}) {
    const head = this.pending.shift();
    this.pendingSids.shift();
    if (head) {
      this.serverDoc = applyOp(this.serverDoc, head);
      if (sid) this.confirmed.push(sid);
    } else {
      // Defensive: an ack without a pending op means we were out of sync; trust
      // the engine's document on the next code:resync.
      this.serverDoc = this.doc;
    }
    if (Number.isInteger(revision)) this.revision = Math.max(this.revision, revision);
    this.pendingBaseRevision = this.revision;

    // The promoted head is now part of `serverDoc`, so the new head was authored
    // against exactly that document — send it as-is.
    if (this.pending.length > 0) {
      this.send(this.pending[0], this.pendingBaseRevision, this.pending[0].sid);
    }
    this.emit();
    return this.doc;
  }

  /**
   * Hard resync from an authoritative document (connection loss, invalid op,
   * or an interviewer pushing a problem).
   */
  resync(content, revision = this.revision) {
    this.serverDoc = content;
    this.pending = [];
    this.pendingSids = [];
    this.doc = content;
    this.revision = revision;
    this.pendingBaseRevision = revision;
    this.onDoc(this.doc);
    this.emit();
    return this.doc;
  }

  /** Translate a caret/selection through the local pending ops + server doc. */
  /** Exposed for the sync HUD + tests: the head op's ordering key. */
  get headSid() {
    return this.pending[0]?.sid || null;
  }

  transformSelection(selection) {
    let moved = selection;
    for (const op of this.pending) moved = transformSelection(moved, op);
    return moved;
  }

  /** Total characters addressed by the head op (debug HUD). */
  headLength() {
    const head = this.pending[0];
    return head ? pad(head, 0).length : 0;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) {
      try {
        fn({
          doc: this.doc,
          revision: this.revision,
          pending: this.pending.length,
        });
      } catch {
        /* listener errors must never break the pipeline */
      }
    }
  }
}

/**
 * Compose a list of ops into one (helper used by tests and by "paste" flows).
 */
export function composeAll(ops, baseDoc = '') {
  let doc = baseDoc;
  for (const op of ops) doc = applyOp(doc, op);
  return doc;
}

export { normalize };

export default CollabClient;
