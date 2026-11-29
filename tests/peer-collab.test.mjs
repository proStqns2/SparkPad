// Peer-to-peer collaboration, no server in the middle.
//
// The property that matters most is convergence: whatever order the two sides
// apply each other's edits, they must end up with the same document. The other
// property is that nobody's sentence disappears.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PeerCollab, diffLines, linesFromText, mergeLines, stampAfter } from '../apps/web/src/lib/peerCollab.js';

const stamp = (c, a) => ({ c, a });
const textOf = (lines) => lines.map((line) => line.text).join('\n');

test('stampAfter orders by counter, then author', () => {
  assert.equal(stampAfter(stamp(2, 'a'), stamp(1, 'z')), true, 'higher counter wins');
  assert.equal(stampAfter(stamp(1, 'b'), stamp(1, 'a')), true, 'ties break on author');
  assert.equal(stampAfter(stamp(1, 'a'), stamp(1, 'a')), false, 'equal stamps: no winner');
  assert.equal(stampAfter(null, stamp(1, 'a')), false, 'a pure deletion never beats a stamp');
  assert.equal(stampAfter(stamp(1, 'a'), null), true);
});

test('linePatches stay small for a mid-file keystroke', () => {
  const before = linesFromText('a\nb\nc', stamp(1, 'x'));
  const after = linesFromText('a\nb\nX\nc', stamp(2, 'x'));
  const patch = diffLines(before, after);
  assert.equal(patch.length, 1);
  assert.equal(textOf(patch[0].lines), 'X', 'one inserted line, not a rewrite');
});

test('an unrelated edit on each side both survive', () => {
  const base = linesFromText('a\nb\nc', stamp(1, 'x'));
  const mine = linesFromText('a\nMINE\nc', stamp(5, 'x'));
  const theirs = linesFromText('a\nb\nTHEIRS', stamp(6, 'y'));
  const merged = textOf(mergeLines(base, mine, theirs));
  assert.equal(merged, 'a\nMINE\nTHEIRS', 'neither edit is dropped');
});

test('an insert and an edit in different places both survive', () => {
  const base = linesFromText('a\nb\nc', stamp(1, 'x'));
  const mine = linesFromText('a\nNEW\nb\nc', stamp(4, 'x'));
  const theirs = linesFromText('a\nb\nC', stamp(6, 'y'));
  assert.equal(textOf(mergeLines(base, mine, theirs)), 'a\nNEW\nb\nC');
});

test('the same line edited on both sides keeps both sentences', () => {
  const base = linesFromText('a\nb\nc', stamp(1, 'x'));
  const mine = linesFromText('a\nMINE\nc', stamp(5, 'x'));
  const theirs = linesFromText('a\nTHEIRS\nc', stamp(6, 'y'));
  const merged = textOf(mergeLines(base, mine, theirs));
  assert.match(merged, /THEIRS/, 'the newer text wins the line');
  assert.match(merged, /MINE/, 'the older text is appended, never eaten');
});

test('the merge is symmetric: both sides converge', () => {
  const base = linesFromText('one\ntwo\nthree', stamp(1, 'x'));
  const mine = linesFromText('one\nMINE\nthree\nfour', stamp(5, 'x'));
  const theirs = linesFromText('one\ntwo\nTHEIRS', stamp(6, 'y'));

  // A applies their edit onto its own document, B applies ours onto theirs.
  const fromA = textOf(mergeLines(base, mine, theirs));
  const fromB = textOf(mergeLines(base, theirs, mine));
  assert.equal(fromA, fromB, 'no authority needed: both arrive at the same text');
});

test('a deletion does not resurrect a line the other side also deleted', () => {
  const base = linesFromText('a\nb\nc\nd', stamp(1, 'x'));
  const mine = linesFromText('a\nc\nd', stamp(5, 'x'));
  const theirs = linesFromText('a\nb\nc', stamp(6, 'y'));
  const merged = textOf(mergeLines(base, mine, theirs));
  assert.equal(merged, 'a\nc', 'both removals apply, nothing comes back');
});

test('PeerCollab exchanges patches between two instances and converges', () => {
  // A relay that delivers immediately, so the test is deterministic: each side
  // sees the other's burst before applying its own merge.
  let a = null;
  let b = null;
  const queue = [];

  a = new PeerCollab({
    authorId: 'i_aaa',
    role: 'interviewer',
    send: (event, payload) => {
      if (event === 'sparkpad:patch') queue.push(() => b.handlePatch(payload));
    },
    onRemoteDoc: () => {},
  });
  b = new PeerCollab({
    authorId: 'c_bbb',
    role: 'candidate',
    send: (event, payload) => {
      if (event === 'sparkpad:patch') queue.push(() => a.handlePatch(payload));
    },
    onRemoteDoc: () => {},
  });

  // Both start from the same seed, as they do from the sandbox template.
  a.registerFile('f1', 'def solve():\n    pass');
  b.registerFile('f1', 'def solve():\n    pass');
  a.setPeers(['c_bbb']);
  b.setPeers(['i_aaa']);

  return new Promise((resolve) => {
    a.applyLocal('f1', 'def solve():\n    return 42');
    b.applyLocal('f1', 'def solve():\n    # candidate was here\n    pass');

    // Bursts are coalesced on a 120 ms timer; drain after they fire.
    setTimeout(() => {
      while (queue.length) queue.shift()();
      setTimeout(() => {
        assert.equal(a.getText('f1'), b.getText('f1'), 'both documents converge');
        const merged = a.getText('f1');
        assert.match(merged, /return 42/, 'interviewer edit survived');
        assert.match(merged, /candidate was here/, 'candidate edit survived');
        resolve();
      }, 20);
    }, 220);
  });
});

test('a late joiner receives a snapshot from the lowest id', () => {
  const sent = [];
  const late = new PeerCollab({
    authorId: 'c_late',
    role: 'candidate',
    send: (event, payload) => sent.push({ event, payload }),
    onRemoteDoc: () => {},
  });
  late.registerFile('f1', 'hello');
  late.setPeers(['i_aaa', 'c_late']);
  late.requestSnapshot('f1');
  assert.equal(sent[0]?.event, 'sparkpad:snapshot');
  assert.equal(sent[0]?.payload.request, true);
});

test('only the lowest author id answers a snapshot request', () => {
  const quiet = [];
  const loud = [];
  const make = (authorId, sink) =>
    new PeerCollab({
      authorId,
      role: 'candidate',
      send: (event, payload) => sink.push({ event, payload }),
      onRemoteDoc: () => {},
    });

  const low = make('a_1', loud);
  const high = make('z_9', quiet);
  for (const peer of [low, high]) {
    peer.registerFile('f1', 'shared');
    peer.setPeers(['a_1', 'z_9']);
  }
  low.handleSnapshotRequest({ fileId: 'f1' });
  high.handleSnapshotRequest({ fileId: 'f1' });

  assert.equal(loud.length, 1, 'the lowest id answers once');
  assert.equal(quiet.length, 0, 'the other stays quiet, no duplicate snapshot');
  assert.equal(loud[0].payload.files[0].fileId, 'f1');
});

test('a snapshot is adopted when the local copy was never touched', () => {
  const joiner = new PeerCollab({
    authorId: 'c_join',
    role: 'candidate',
    send: () => {},
    onRemoteDoc: () => {},
  });
  joiner.registerFile('f1', 'placeholder');
  joiner.handleSnapshot({
    files: [
      { fileId: 'f1', name: 'solution.py', language: 'python', lines: linesFromText('existing work', stamp(3, 'i_aaa')), rev: 4 },
    ],
    stamp: stamp(4, 'i_aaa'),
  });
  assert.equal(joiner.getText('f1'), 'existing work', 'the room document replaces the blank template');
});

test('a snapshot merges into local work instead of overwriting it', () => {
  const joiner = new PeerCollab({
    authorId: 'c_join',
    role: 'candidate',
    send: () => {},
    onRemoteDoc: () => {},
  });
  joiner.registerFile('f1', 'line typed by the joiner');
  // The joiner typed something before the snapshot arrived.
  joiner.applyLocal('f1', 'line typed by the joiner\nand this');
  joiner.handleSnapshot({
    files: [
      {
        fileId: 'f1',
        name: 'solution.py',
        language: 'python',
        lines: linesFromText('existing work', stamp(3, 'i_aaa')),
        rev: 4,
      },
    ],
    stamp: stamp(4, 'i_aaa'),
  });
  const text = joiner.getText('f1');
  assert.match(text, /existing work/, 'the room document lands');
  assert.match(text, /and this/, 'what the joiner added is kept');
  // The untouched placeholder line is the template, not the joiner's work, so
  // it is replaced by the room document rather than duplicated.
  assert.equal(text, 'existing work\nand this');
});

test('editing before a file is known still registers it from the peer', () => {
  const collab = new PeerCollab({
    authorId: 'c_new',
    role: 'candidate',
    send: () => {},
    onRemoteDoc: () => {},
  });
  collab.handlePatch({
    fileId: 'f2',
    lines: linesFromText('from the other side', stamp(2, 'i_aaa')),
    rev: 1,
    file: { name: 'notes.md', language: 'markdown' },
  });
  assert.equal(collab.getText('f2'), 'from the other side');
  assert.equal(collab.files.get('f2').name, 'notes.md');
});

test('the receiving side is handed a doc even before it has selected a file', async () => {
  // The editor drops an incoming doc when it belongs to a *different* file, but
  // it used to also drop it when no file was selected yet — which is exactly
  // the state the room is in while the first patch arrives. The peer's typing
  // then never appeared, and the editor looked dead from the other side.
  // This test pins the library half of that contract: a patch is delivered with
  // its fileId attached, so the consumer can decide with both facts in hand.
  const delivered = [];
  const a = new PeerCollab({
    authorId: 'i_1',
    role: 'interviewer',
    send: (event, payload) => {
      if (event === 'sparkpad:patch') setTimeout(() => b.handlePatch(payload), 0);
    },
    onRemoteDoc: () => {},
  });
  const b = new PeerCollab({
    authorId: 'c_2',
    role: 'candidate',
    send: () => {},
    onRemoteDoc: (doc, fileId) => delivered.push({ fileId, doc }),
  });
  b.registerFile('f1', 'x = 1');
  a.registerFile('f1', 'x = 1');
  a.setPeers(['c_2']);
  b.setPeers(['i_1']);

  a.applyLocal('f1', 'x = 1\ny = 2');
  await new Promise((resolve) => setTimeout(resolve, 260));

  assert.ok(delivered.length > 0, 'the receiver is told about the change');
  assert.equal(delivered.at(-1).fileId, 'f1', 'the file id travels with the doc');
  assert.match(delivered.at(-1).doc, /y = 2/, 'the peer text arrives');
  a.destroy();
  b.destroy();
});
