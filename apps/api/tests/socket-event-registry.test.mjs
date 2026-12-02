import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLIENT_EVENT_NAMES } from 'sparkpad-shared/events';

const serverSource = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
const socketListeners = new Set(
  [...serverSource.matchAll(/socket\.on\(\s*['"]([^'"]+)['"]/g)].map((match) => match[1]),
);
socketListeners.delete('disconnect');

test('every advertised client event has a Socket.IO listener and no untyped listener is registered', () => {
  assert.deepEqual([...socketListeners].sort(), [...CLIENT_EVENT_NAMES].sort());
  assert.ok(socketListeners.has('hint:send'));
  assert.ok(socketListeners.has('permission:set'));
});

test('the live Socket.IO connection validates client payloads before handlers run', () => {
  assert.match(serverSource, /socket\.use\(\(packet, next\) =>/);
  assert.match(serverSource, /validateEvent\(event, payload\)/);
  assert.match(serverSource, /isInterviewerOnly\(event\)/);
  assert.match(serverSource, /negotiateProtocol\(requestedProtocol\)/);
});
