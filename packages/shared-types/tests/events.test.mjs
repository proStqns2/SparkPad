// Socket protocol is shared by the engine and browser. Every accepted event
// must have a described schema, versioning behaviour and server-side role flag.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTOCOL_VERSION,
  MIN_SUPPORTED_PROTOCOL,
  CLIENT_EVENTS,
  CLIENT_EVENT_NAMES,
  SERVER_EVENTS,
  SERVER_EVENT_NAMES,
  INTERVIEWER_ONLY_EVENTS,
  isClientEvent,
  isInterviewerOnly,
  validateEvent,
  negotiateProtocol,
  describeProtocol,
} from '../events.mjs';

test('client and server event registries are internally consistent', () => {
  assert.equal(CLIENT_EVENT_NAMES.length, Object.keys(CLIENT_EVENTS).length);
  assert.equal(SERVER_EVENT_NAMES.length, Object.keys(SERVER_EVENTS).length);
  assert.equal(new Set(CLIENT_EVENT_NAMES).size, CLIENT_EVENT_NAMES.length);
  for (const name of CLIENT_EVENT_NAMES) {
    assert.ok(CLIENT_EVENTS[name].description);
    assert.equal(typeof CLIENT_EVENTS[name].schema.safeParse, 'function');
    assert.equal(isClientEvent(name), true);
  }
  for (const name of SERVER_EVENT_NAMES) assert.ok(SERVER_EVENTS[name]);
  assert.equal(isClientEvent('room:state'), false);
  assert.equal(isClientEvent('unknown:event'), false);
});

test('event validation applies defaults and rejects unknown or malformed payloads', () => {
  const chat = validateEvent('chat:send', { body: 'Hello' });
  assert.equal(chat.ok, true);
  assert.equal(chat.value.body, 'Hello');
  assert.equal(validateEvent('chat:send', { body: '' }).ok, false);
  assert.equal(validateEvent('does:not-exist', {}).unknown, true);

  const file = validateEvent('file:create', { name: 'main.py', surprise: true });
  assert.equal(file.ok, true);
  assert.equal(file.value.surprise, undefined, 'object schemas strip unrecognised fields');

  const patch = validateEvent('evaluation:update', { technicalScore: 8 });
  assert.equal(patch.ok, true);
  assert.equal(validateEvent('evaluation:update', { technicalScore: 90 }).ok, false);
});

test('nested socket payloads validate at the same trust boundary', () => {
  const stroke = validateEvent('whiteboard:stroke', {
    stroke: { points: [[0.1, 0.2], [0.3, 0.4]] },
  });
  assert.equal(stroke.ok, true);
  assert.equal(stroke.value.stroke.tool, 'pen');
  assert.equal(stroke.value.stroke.width, 3);
  assert.equal(stroke.value.stroke.points.length, 2);

  const codeOp = validateEvent('code:op', {
    fileId: 'file-1',
    baseRevision: 0,
    sid: 'client-a:1',
    op: [{ type: 'retain', n: 2 }, { type: 'insert', text: 'x' }],
  });
  assert.equal(codeOp.ok, true);
  assert.equal(codeOp.value.sid, 'client-a:1');
  assert.equal(validateEvent('code:op', {
    fileId: 'file-1', baseRevision: -1, op: [{ type: 'delete', n: 1 }],
  }).ok, false);
  assert.equal(validateEvent('poll:create', {}).unknown, true, 'unimplemented extensions are not advertised as accepted events');
  assert.equal(validateEvent('webrtc:latency', { id: Date.now() }).ok, true);
  assert.equal(validateEvent('cursor:update', {
    cursor: { lineNumber: 4, column: 2 },
    selection: { start: { lineNumber: 4, column: 2 }, end: { lineNumber: 4, column: 7 } },
    offset: 42,
  }).ok, true);
});

test('interviewer-only policy and protocol negotiation are explicit', () => {
  assert.equal(isInterviewerOnly('problem:push'), true);
  assert.equal(isInterviewerOnly('hint:send'), true);
  assert.equal(isInterviewerOnly('permission:set'), true);
  assert.equal(isInterviewerOnly('chat:send'), false);
  assert.equal(isClientEvent('hint:send'), true);
  assert.ok(INTERVIEWER_ONLY_EVENTS.has('evaluation:update'));
  assert.equal(negotiateProtocol(PROTOCOL_VERSION), PROTOCOL_VERSION);
  assert.equal(negotiateProtocol(MIN_SUPPORTED_PROTOCOL), MIN_SUPPORTED_PROTOCOL);
  assert.equal(negotiateProtocol(PROTOCOL_VERSION + 1), null);
  assert.equal(negotiateProtocol('not-a-number'), null);
});

test('protocol documentation is generated from the runtime schemas', () => {
  const docs = describeProtocol();
  assert.equal(docs.version, PROTOCOL_VERSION);
  assert.equal(docs.clientEvents.length, CLIENT_EVENT_NAMES.length);
  assert.equal(docs.serverEvents.length, SERVER_EVENT_NAMES.length);
  const codeOp = docs.clientEvents.find((entry) => entry.name === 'code:op');
  assert.equal(codeOp.schema.type, 'object');
  assert.equal(codeOp.interviewerOnly, false);
  assert.equal(docs.clientEvents.find((entry) => entry.name === 'timer:control').interviewerOnly, true);
});
