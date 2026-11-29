'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/peerCollab.js — collaborative editing with no server in the middle.
//
// The engine topology has an authority: it holds the document and applies OT.
// A Next-only deployment has none, so this module takes the other route — the
// same one CRDTs take, reduced to what an interview actually needs:
//
//   1. The document is a sequence of LINES, and every line carries a Lamport
//      stamp `{ c: counter, a: authorId }`. Two edits of the same line are
//      ordered by that stamp, deterministically, on both sides.
//   2. A local edit is sent as a *patch*: the lines it replaced, the lines it
//      inserted, and their stamps. A patch only applies where the sender's
//      expectation still holds, so a concurrent insert on the other side is
//      never silently dropped.
//   3. A late joiner asks for a snapshot; the peer with the lowest id answers.
//      Snapshots merge line-by-line using the same stamps, so a joiner's own
//      work is never overwritten by the snapshot either.
//
// What this is not: a full CRDT. Two people typing *on the same line* at the
// same instant can lose one keystroke — the loser is visible as a line whose
// stamp is overwritten, and the next patch carries the winner. For an interview
// that is the right trade; for a document with a dozen simultaneous authors it
// would not be. Say so in the UI rather than pretend otherwise.
// ─────────────────────────────────────────────────────────────────────────────

/** A stable, comparable author id. Random per tab, prefixed by role. */
export function makeAuthorId(role) {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${role === 'interviewer' ? 'i' : 'c'}_${rand}`;
}

/** Total order on stamps: counter first, then author id to break ties. */
export function stampAfter(a, b) {
  // "a is newer than b". Anything beats nothing: a hunk with no stamp is a
  // pure deletion, and a deletion must not win against a concurrent edit.
  if (!b) return Boolean(a);
  if (!a) return false;
  if (a.c !== b.c) return a.c > b.c;
  return String(a.a) > String(b.a);
}

/**
 * Split a document into stamped lines.
 *
 * The id is derived from the text and its occurrence count rather than from a
 * position, so the same line keeps the same identity across two snapshots of
 * the same document. That is what makes a three-way merge possible: identity
 * survives a keystroke elsewhere in the file.
 *
 * @param {string} text
 * @param {{c: number, a: string}} stamp used for every line it sees
 */
export function linesFromText(text, stamp) {
  const seen = new Map();
  return String(text ?? '')
    .split('\n')
    .map((textValue) => {
      const occurrence = seen.get(textValue) || 0;
      seen.set(textValue, occurrence + 1);
      return {
        id: `${occurrence}#${textValue}`,
        text: textValue,
        stamp: { ...stamp },
      };
    });
}

export function textFromLines(lines) {
  return lines.map((line) => line.text).join('\n');
}

/**
 * Minimal diff between two line arrays, anchored on a shared prefix/suffix so
 * the patch stays small when someone types in the middle of a file.
 * @returns {{index: number, remove: number, insert: {text: string}[]}}
 */
export function linePatch(before, after) {
  const beforeText = before.map((l) => l.text);
  const afterText = after.map((l) => l.text);

  let start = 0;
  while (start < beforeText.length && start < afterText.length && beforeText[start] === afterText[start]) {
    start += 1;
  }
  let endBefore = beforeText.length;
  let endAfter = afterText.length;
  while (endBefore > start && endAfter > start && beforeText[endBefore - 1] === afterText[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return {
    index: start,
    remove: endBefore - start,
    insert: afterText.slice(start, endAfter).map((text) => ({ text })),
  };
}

export class PeerCollab {
  /**
   * @param {object} options
   * @param {string} options.authorId
   * @param {string} options.role
   * @param {(event: string, payload: object) => void} options.send
   * @param {(content: string) => void} options.onRemoteDoc   full text for the editor
   * @param {(kind: string, detail?: object) => void} [options.onNotice]
   */
  constructor({ authorId, role, send, onRemoteDoc, onNotice }) {
    this.authorId = authorId;
    this.role = role;
    this.send = send;
    this.onRemoteDoc = onRemoteDoc;
    this.onNotice = onNotice || (() => {});

    this.counter = 0;
    /** @type {Map<string, {id: string, lines: object[], rev: number}>} */
    this.files = new Map();
    /** @type {Set<string>} */
    this.peers = new Set();
    this.snapshotRequested = false;

    this._patchTimer = null;
    this._pending = null;
    this._lastSentText = new Map();
  }

  // ── stamps ────────────────────────────────────────────────────────────────
  tick(seen) {
    // Lamport: always move past anything we have observed.
    this.counter = Math.max(this.counter + 1, (seen?.c ?? 0) + 1);
    return { c: this.counter, a: this.authorId };
  }

  observe(stamp) {
    if (stamp && Number.isFinite(stamp.c) && stamp.c > this.counter) this.counter = stamp.c;
  }

  // ── document state ────────────────────────────────────────────────────────
  registerFile(fileId, content, { language, name } = {}) {
    if (this.files.has(fileId)) return this.files.get(fileId);
    const stamp = this.tick();
    const entry = {
      id: fileId,
      name: name || fileId,
      language: language || 'python',
      lines: linesFromText(content, stamp),
      rev: 0,
      // Set on the first local edit; lets a snapshot know whether it would
      // overwrite someone's work.
      touched: false,
    };
    this.files.set(fileId, entry);
    this._lastSentText.set(fileId, content);
    return entry;
  }

  getText(fileId) {
    const entry = this.files.get(fileId);
    return entry ? textFromLines(entry.lines) : '';
  }

  /**
   * Local edit. Returns true when the document actually changed. Sends a patch
   * on the next tick of the microtask queue (Monaco fires per keystroke).
   */
  applyLocal(fileId, text) {
    const entry = this.files.get(fileId);
    if (!entry) return false;
    if (!entry.ancestor) entry.ancestor = entry.lines;
    const before = entry.lines;
    const stamp = this.tick();
    const after = linesFromText(text, stamp);
    const patch = linePatch(before, after);
    if (patch.remove === 0 && patch.insert.length === 0) return false;

    entry.lines = after;
    entry.rev += 1;
    entry.touched = true;
    this._queuePatch(fileId, patch);
    return true;
  }

  _queuePatch(fileId, patch) {
    const queued = this._pending || { fileId, patches: [] };
    queued.patches.push(patch);
    this._pending = queued;
    if (this._patchTimer) return;
    // One message per burst of typing, not one per keystroke.
    this._patchTimer = setTimeout(() => {
      this._patchTimer = null;
      const batch = this._pending;
      this._pending = null;
      if (!batch || !batch.patches.length) return;
      const entry = this.files.get(batch.fileId);
      if (!entry) return;
      const text = textFromLines(entry.lines);
      this._lastSentText.set(batch.fileId, text);
      this.send('sparkpad:patch', {
        fileId: batch.fileId,
        // The common ancestor the receiver should merge against. Without it
        // each side merges from a different base and the two documents
        // diverge — the classic mistake this whole module exists to avoid.
        ancestor: entry.ancestor,
        // Coalesced: the sender's full line list is cheap (a document is small
        // compared to the SDP bodies already on this channel) and removes the
        // class of bugs where two nearby edits cancel each other's patch.
        lines: entry.lines,
        rev: entry.rev,
        stamp: { c: this.counter, a: this.authorId },
        file: { name: entry.name, language: entry.language },
      });
    }, 120);
  }

  // ── remote events ─────────────────────────────────────────────────────────
  /** @param {object} payload */
  handlePatch(payload) {
    const { fileId, lines, rev, stamp, file, ancestor } = payload || {};
    if (!fileId || !Array.isArray(lines)) return;
    this.observe(stamp);

    let entry = this.files.get(fileId);
    if (!entry) {
      // First we hear of this file: accept the peer's version wholesale, but
      // keep our author id so later local edits are attributable.
      entry = {
        id: fileId,
        name: file?.name || fileId,
        language: file?.language || 'python',
        lines: lines.map((line) => ({ ...line })),
        rev: rev || 0,
      };
      this.files.set(fileId, entry);
      this._emitDoc(fileId, entry);
      return;
    }

    // Merge from the ancestor *the sender used*, not from our own copy: the
    // base has to be identical on both machines or the two documents diverge.
    const base = Array.isArray(ancestor) ? ancestor : entry.lines;
    const merged = mergeLines(base, entry.lines, lines);
    // What both sides now agree on is the receiver's view before the merge.
    entry.ancestor = entry.lines;
    const changed = textFromLines(merged) !== textFromLines(entry.lines);
    entry.lines = merged;
    entry.rev = Math.max(entry.rev, rev || 0);
    if (file?.name && file.name !== entry.name) entry.name = file.name;
    if (file?.language && file.language !== entry.language) entry.language = file.language;
    if (changed) this._emitDoc(fileId, entry);
  }

  /** Ask a peer for the current document (used right after joining). */
  requestSnapshot(fileId = null) {
    this.send('sparkpad:snapshot', { request: true, fileId });
  }

  /** Answer a snapshot request — only the lowest author id speaks. */
  handleSnapshotRequest({ fileId } = {}) {
    const lowest = [...this.peers].sort()[0];
    if (lowest !== this.authorId) return;
    const files = fileId
      ? [this.files.get(fileId)].filter(Boolean)
      : [...this.files.values()];
    if (!files.length) return;
    this.send('sparkpad:snapshot', {
      files: files.map((entry) => ({
        fileId: entry.id,
        name: entry.name,
        language: entry.language,
        lines: entry.lines,
        rev: entry.rev,
      })),
      stamp: { c: this.counter, a: this.authorId },
    });
  }

  handleSnapshot({ files = [], stamp } = {}) {
    this.observe(stamp);
    for (const snapshot of files) {
      if (!snapshot?.fileId || !Array.isArray(snapshot.lines)) continue;
      let entry = this.files.get(snapshot.fileId);
      if (!entry) {
        entry = {
          id: snapshot.fileId,
          name: snapshot.name || snapshot.fileId,
          language: snapshot.language || 'python',
          lines: snapshot.lines.map((line) => ({ ...line })),
          rev: snapshot.rev || 0,
        };
        this.files.set(snapshot.fileId, entry);
        this._emitDoc(snapshot.fileId, entry);
        continue;
      }
      // We already have this file, and a snapshot is an authoritative read: if
      // our copy was never touched we simply adopt it. If we did type, layer
      // our extra lines on top of the room document — the joiner's own words
      // are what must not be lost, and "existing work" is already in theirs.
      const localOnly = entry.touched
        ? entry.lines.filter((line) => {
            const inBase = (entry.ancestor || []).some((base) => base.id === line.id);
            // A line we rewrote is also ours to keep: same position in the base,
            // different text. Without this, "b" -> "B" would be swallowed by the
            // snapshot.
            if (inBase) return false;
            const index = entry.lines.indexOf(line);
            const baseAt = (entry.ancestor || [])[index];
            return !baseAt || baseAt.text !== line.text;
          })
        : [];
      const merged = [
        ...snapshot.lines.map((line) => ({ ...line })),
        ...localOnly.filter((line) => !snapshot.lines.some((line2) => line2.id === line.id)).map((line) => ({ ...line })),
      ];
      const changed = textFromLines(merged) !== textFromLines(entry.lines);
      entry.lines = merged;
      if (changed) this._emitDoc(snapshot.fileId, entry);
    }
  }

  /** Track who can receive patches. */
  setPeers(ids) {
    // Our own id stays in the set: `lowest` compares it against the others, and
    // removing it made the comparison undefined.
    this.peers = new Set([this.authorId, ...(ids || []).filter(Boolean)]);
    if (this.peers.size <= 1) this.snapshotRequested = false;
  }

  _emitDoc(fileId, entry) {
    this._lastSentText.set(fileId, textFromLines(entry.lines));
    this.onRemoteDoc(textFromLines(entry.lines), fileId);
  }

  destroy() {
    if (this._patchTimer) clearTimeout(this._patchTimer);
    this._patchTimer = null;
    this._pending = null;
  }
}

/** Longest common subsequence of two id arrays, as matched index pairs. */
function lcsPairs(a, b) {
  const n = a.length;
  const m = b.length;
  // DP table. Documents here are interview-sized; O(n·m) is a few ms.
  const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j]
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const pairs = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}

/**
 * Edits that turn `base` into `side`, as `{ start, end, lines }` hunks over base.
 * `stamp` is the highest stamp in the hunk, used to break conflicts later.
 */
export function diffLines(base, side) {
  const baseIds = base.map((line) => line.id);
  const sideIds = side.map((line) => line.id);
  const pairs = lcsPairs(baseIds, sideIds);

  const edits = [];
  let baseIndex = 0;
  let sideIndex = 0;
  const flush = (endBase, endSide) => {
    if (endBase === baseIndex && endSide === sideIndex) return;
    const lines = side.slice(sideIndex, endSide);
    edits.push({
      start: baseIndex,
      end: endBase,
      lines,
      stamp: lines.reduce((best, line) => (stampAfter(line.stamp, best) ? line.stamp : best), null),
    });
  };

  for (const [bi, si] of pairs) {
    flush(bi, si);
    baseIndex = bi + 1;
    sideIndex = si + 1;
  }
  flush(baseIds.length, sideIds.length);
  return edits;
}

/**
 * Three-way line merge with no authority.
 *
 * `base` is the last version both sides agreed on. Both sides are diffed
 * against it, and the two edit lists are replayed onto it. Independent edits
 * both survive — one side inserts, the other edits a different line, both
 * land. When the two sides touch the same region, the hunk with the higher
 * stamp wins: the counter is Lamport, so both machines compute the same
 * winner and converge without talking to each other.
 *
 * @param {object[]} base
 * @param {object[]} mine
 * @param {object[]} theirs
 * @returns {object[]}
 */
export function mergeLines(base, mine, theirs) {
  const mineEdits = diffLines(base, mine);
  const theirsEdits = diffLines(base, theirs);


  const overlaps = (a, b) => {
    // An insertion at the same point is a conflict too, otherwise both sides
    // would splice at an undefined order.
    if (a.start === b.start && a.end === b.end) return true;
    return a.start < b.end && b.start < a.end;
  };

  const chosen = [];
  // Sort for determinism when three edits touch the same neighbourhood.
  const all = [...mineEdits, ...theirsEdits].sort(
    (a, b) => a.start - b.start || b.end - a.end || String(a.stamp?.a).localeCompare(String(b.stamp?.a)),
  );

  for (const edit of all) {
    const clash = chosen.find((kept) => overlaps(kept, edit));
    if (!clash) {
      chosen.push(edit);
      continue;
    }

    // Highest stamp wins; ties break on author id so both sides agree.
    const editWins = stampAfter(edit.stamp, clash.stamp);
    const winner = editWins ? edit : clash;
    const loser = editWins ? clash : edit;
    if (editWins) chosen.splice(chosen.indexOf(clash), 1, edit);

    // Both sides rewrote the same existing line. Keep the winner, and keep the
    // loser's text as one extra line: silently dropping a sentence someone
    // typed is worse than a duplicate they can delete in a keystroke.
    const bothRewrite = clash.end > clash.start && edit.end > edit.start;
    const winnerLine = winner.lines[0];
    const loserLine = loser.lines[0];
    if (
      bothRewrite &&
      loserLine?.text.trim() &&
      winnerLine &&
      winnerLine.text !== loserLine.text &&
      !winner.lines.some((line) => line.text === loserLine.text)
    ) {
      winner.lines = [...winner.lines, { ...loserLine, id: `${loserLine.id}:alt` }];
    }
  }

  // Replay the surviving edits onto the base.
  const sorted = [...chosen].sort((a, b) => a.start - b.start);
  const out = [];
  let cursor = 0;
  for (const edit of sorted) {
    out.push(...base.slice(cursor, edit.start));
    out.push(...edit.lines.map((line) => ({ ...line })));
    cursor = edit.end;
  }
  out.push(...base.slice(cursor));

  // An empty document needs one line so the editor is not collapsed.
  return out.length ? out : [{ id: '0#', text: '', stamp: { c: 0, a: 'seed' } }];
}

export default PeerCollab;
