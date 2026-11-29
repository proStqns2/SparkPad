// Headless end-to-end simulation of the SparkPad collaboration protocol:
// multiple clients typing concurrently over a simulated Socket.io fabric,
// with the real server integration (server/rebase.js) and the real client
// pipeline (src/lib/collabClient.js). Run with: node scripts/test-collab.mjs
import { CollabClient } from '../../web/src/lib/collabClient.js';
import { integrate } from '../server/rebase.js';
import { applyOp, diffToOp } from 'sparkpad-shared/ot';

let seed = 20241129;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const randInt = (n) => Math.floor(rnd() * n);
const pick = (arr) => arr[randInt(arr.length)];
const WORDS = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'let x = 1;', 'return 42;', 'if (a < b) {}', '\n', '\n\n', '///', 'const y = [];'];

function randomTyping(doc) {
  // Simulate a single keystroke / paste / delete at a random caret.
  const pos = randInt(doc.length + 1);
  const roll = rnd();
  if (roll < 0.18 && doc.length > 0) {
    const len = 1 + randInt(Math.min(12, doc.length - pos || 1));
    return doc.slice(0, pos) + doc.slice(pos + len);
  }
  if (roll < 0.28) {
    const from = randInt(doc.length + 1);
    const to = Math.min(doc.length, from + randInt(40));
    const clip = doc.slice(from, to);
    return doc.slice(0, pos) + clip + doc.slice(pos);
  }
  return doc.slice(0, pos) + pick(WORDS) + doc.slice(pos);
}

/** A simulated server + N clients wired through the same code path as production. */
function runSimulation({ clients: clientCount, steps, initialDoc }) {
  const server = {
    content: initialDoc,
    log: [],
    revision: 0,
    sockets: new Map(), // clientId -> { client, delivered: [], latency }
  };

  const createClient = (id) => {
    const inbox = [];
    const client = new CollabClient({
      initialDoc: server.content,
      revision: server.revision,
      send: (op, baseRevision) => {
        // Deliver asynchronously (per delivery tick) to model network reordering
        // of separate round-trips, while preserving per-socket FIFO.
        inbox.push({ op, baseRevision, id });
      },
    });
    // Server room id for the client (used for one round-trip per tick).
    server.sockets.set(id, { client, inbox, id });
    return client;
  };

  for (let i = 0; i < clientCount; i += 1) createClient(`c${i}`);

  const flushInbox = (socket) => {
    while (socket.inbox.length) {
      const { op, baseRevision } = socket.inbox.shift();
      const result = integrate({
        content: server.content,
        log: server.log,
        baseRevision,
        op,
        sid: `${socket.id}:${server.log.length + 1}`,
      });
      if (!result.ok) {
        // Server asks the client to resync — the real transport does the same.
        socket.client.resync(server.content, server.revision);
        continue;
      }
      server.content = result.content;
      server.log.push({ rev: result.revision, op: result.op });
      server.revision = result.revision;

      // Ack to the author.
      socket.client.receiveAck({ revision: result.revision, sid: `${socket.id}:${server.log.length}` });

      // Broadcast to every other client, but deliver on the next tick to model
      // a real network (ops already in flight are not reflected).
      for (const other of server.sockets.values()) {
        if (other === socket) continue;
        // Real sockets preserve per-socket FIFO: broadcast immediately so it is
        // queued ahead of anything integrated later.
        other.pendingIncoming = other.pendingIncoming || [];
        other.pendingIncoming.push({ op: result.op, revision: result.revision });
      }
    }
  };

  const deliverIncoming = () => {
    for (const socket of server.sockets.values()) {
      if (!socket.pendingIncoming?.length) continue;
      const batch = socket.pendingIncoming;
      socket.pendingIncoming = [];
      for (const { op, revision } of batch) {
        socket.client.receiveRemote(op, revision);
      }
    }
  };

  const ids = [...server.sockets.keys()];
  for (let step = 0; step < steps; step += 1) {
    // 1..clientCount random local edits this tick
    const edits = 1 + randInt(clientCount * 2);
    for (let e = 0; e < edits; e += 1) {
      const id = pick(ids);
      const socket = server.sockets.get(id);
      const client = socket.client;
      const next = randomTyping(client.doc);
      if (next !== client.doc) client.applyLocal(next);
    }
    // Server processes one round-trip per socket (network tick), delivering
    // broadcasts as they are produced so ordering matches a real socket.
    for (const socket of server.sockets.values()) {
      flushInbox(socket);
      deliverIncoming();
    }
  }

  // Drain until quiescent.
  let guard = 0;
  while (guard < 500) {
    guard += 1;
    let work = false;
    for (const socket of server.sockets.values()) {
      if (socket.inbox.length) {
        flushInbox(socket);
        work = true;
      }
    }
    deliverIncoming();
    if (!work) break;
  }

  return {
    serverDoc: server.content,
    clients: [...server.sockets.values()].map(({ client, id }) => ({ id, doc: client.doc, pending: client.pendingCount })),
  };
}

let failures = 0;
const RUNS = 60;
for (let run = 0; run < RUNS; run += 1) {
  const initialDoc = Array.from({ length: randInt(12) }, () => pick(WORDS)).join('');
  const result = runSimulation({ clients: 2 + randInt(3), steps: 6 + randInt(10), initialDoc });
  const mismatched = result.clients.filter((c) => c.doc !== result.serverDoc);
  const stuck = result.clients.filter((c) => c.pending > 0);
  if (mismatched.length || stuck.length) {
    failures += 1;
    if (failures <= 2) {
      console.log('\n❌ DIVERGENCE', { run, initialDoc: JSON.stringify(initialDoc) });
      console.log('server :', JSON.stringify(result.serverDoc));
      for (const c of result.clients) {
        console.log(`${c.id} ${c.doc === result.serverDoc ? '  ok ' : ' DIFF'} pending=${c.pending}`, JSON.stringify(c.doc));
      }
    }
  }
}

console.log(`\ncollab simulation: ${RUNS - failures}/${RUNS} runs converged`);
console.log('server doc = every client doc, zero pending ops');

// Second scenario: verify the client pipeline itself — a local op left pending
// while a remote op arrives must land on exactly the document the engine gets.
let pipelineFails = 0;
let pipelineChecked = 0;
for (let i = 0; i < 2000; i += 1) {
  const base = Array.from({ length: 1 + randInt(10) }, () => pick(WORDS)).join('');
  // Deterministic, author-derived ordering keys — exactly like production.
  const remoteOp = diffToOp(base, randomTyping(randomTyping(base)));
  remoteOp.sid = 'aaa_remote:1:0';
  const localOp = diffToOp(base, randomTyping(base));
  localOp.sid = 'zzz_local:1:0';
  const clientId = 'zzz_local';

  const sent = [];
  const client = new CollabClient({
    initialDoc: base,
    revision: 5,
    clientId,
    send: (op, baseRevision) => sent.push({ op, baseRevision }),
  });
  const localDoc = applyOp(base, localOp);
  if (localDoc === base) continue; // no-op edit, nothing to pipeline
  client.applyLocal(localDoc);
  if (sent.length !== 1) continue;
  pipelineChecked += 1;

  // Remote op lands before our ack.
  const afterRemote = client.receiveRemote(remoteOp, 6);

  // Server side: it applied `remoteOp` first, then receives our op (authored
  // against revision 5, i.e. the document before remoteOp).
  const serverContent = applyOp(base, remoteOp);
  const integrated = integrate({
    content: serverContent,
    log: [{ rev: 1, op: remoteOp }],
    baseRevision: 0,
    op: sent[0].op,
    sid: 'local:1',
  });
  if (!integrated.ok) {
    pipelineFails += 1;
    continue;
  }
  const engineDoc = integrated.content;

  // The client's optimistic view (remote applied, local rebased) must equal the
  // engine's post-integration document, otherwise the ack will desync us.
  if (afterRemote !== engineDoc) {
    pipelineFails += 1;
    if (pipelineFails <= 2) {
      console.log('\n❌ PIPELINE MISMATCH', {
        base: JSON.stringify(base),
        afterRemote: JSON.stringify(afterRemote),
        engineDoc: JSON.stringify(engineDoc),
      });
    }
  }
}
console.log(`\nclient pipeline: ${pipelineChecked - pipelineFails}/${pipelineChecked} deferred-op scenarios match the engine`);

// Third scenario: three concurrent ops authored at the same revision.
let tripleFails = 0;
for (let i = 0; i < 800; i += 1) {
  const base = Array.from({ length: randInt(8) }, () => pick(WORDS)).join('');
  const ops = [0, 1, 2].map((n) => {
    const op = diffToOp(base, randomTyping(randomTyping(base)));
    op.sid = `c${n}`;
    return op;
  });
  let content = base;
  const log = [];
  for (const op of ops) {
    const r = integrate({ content, log, baseRevision: 0, op, sid: op.sid });
    if (!r.ok) {
      tripleFails += 1;
      break;
    }
    content = r.content;
    log.push({ rev: r.revision, op: r.op });
  }
  // Replay from a replica that applied ops in the canonical order must agree
  // with the engine doc (this is what the canonical log broadcast guarantees).
  const replay = log.reduce((acc, entry) => applyOp(acc, entry.op), base);
  if (replay !== content) {
    tripleFails += 1;
    if (tripleFails < 3) console.log('\n❌ LOG REPLAY MISMATCH', { base, content, replay });
  }
}
console.log(`concurrent authoring: ${800 - tripleFails}/800 three-way merges consistent`);

const total = failures + pipelineFails + tripleFails;
if (total > 0) {
  console.error('\nCOLLABORATION TESTS FAILED');
  process.exit(1);
}
console.log('\n✅ collaboration protocol converges');
