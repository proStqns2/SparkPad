// ─────────────────────────────────────────────────────────────────────────────
// events.mjs — the socket protocol, written down.
//
// Every event the engine accepts has a schema here, and the engine validates
// payloads against it before they reach room state. The browser imports the
// same file to build its emitters, so a typo in an event name or a missing
// field fails in development instead of silently doing nothing in production.
//
// PROTOCOL_VERSION is bumped when an existing event changes shape. The server
// answers a handshake with the version it speaks and the client decides
// whether it can continue.
// ─────────────────────────────────────────────────────────────────────────────
import { v } from './validation.mjs';
import { evaluationPatchSchema } from './rubric.mjs';

export const PROTOCOL_VERSION = 2;
export const MIN_SUPPORTED_PROTOCOL = 1;

const opPart = v.union([
  v.object({ type: v.literal('retain'), n: v.number().int().min(0) }),
  v.object({ type: v.literal('insert'), text: v.string() }),
  v.object({ type: v.literal('delete'), n: v.number().int().min(0) }),
]);

const point = v.tuple([v.number(), v.number()]);

const stroke = v.object({
  id: v.string().max(80).optional(),
  tool: v.enum(['pen', 'erase', 'line', 'rect', 'ellipse', 'arrow', 'text']).default('pen'),
  color: v.string().max(24).default('#00f5d4'),
  width: v.number().min(1).max(48).default(3),
  points: v.array(point).min(1).max(4000),
  text: v.string().max(2_000).optional(),
  layer: v.string().max(40).optional(),
  fileId: v.string().max(80).optional(),
});

/** Client → server events and their payload schemas. */
export const CLIENT_EVENTS = {
  // ── Code ──────────────────────────────────────────────────────────────────
  'code:op': {
    description: 'An operational-transform op against a file revision.',
    schema: v.object({
      fileId: v.string().min(1),
      op: v.array(opPart).max(20_000),
      baseRevision: v.number().int().min(0),
      sid: v.string().min(1).max(160).optional(),
    }),
  },
  'code:replace': {
    description: 'Replace a whole file (paste overwrite, import).',
    schema: v.object({ fileId: v.string().min(1), content: v.string().max(2_000_000) }),
  },
  'cursor:update': {
    description: 'Cursor and selection position in a file.',
    schema: v.object({
      fileId: v.string().optional(),
      cursor: v.object({ lineNumber: v.number().int().min(1), column: v.number().int().min(1) }).nullish(),
      selection: v
        .object({
          start: v.object({ lineNumber: v.number().int().min(1), column: v.number().int().min(1) }),
          end: v.object({ lineNumber: v.number().int().min(1), column: v.number().int().min(1) }),
        })
        .nullish(),
      offset: v.number().int().min(0).optional(),
    }),
  },

  // ── Presence ──────────────────────────────────────────────────────────────
  'presence:media': {
    description: 'Mic / camera / screen-share state changed.',
    schema: v.object({ micOn: v.boolean().default(false), cameraOn: v.boolean().default(false), sharing: v.boolean().default(false) }),
  },
  // ── Files ─────────────────────────────────────────────────────────────────
  'file:create': {
    description: 'Create a file.',
    schema: v.object({ name: v.string().min(1).max(80), language: v.string().max(30).optional(), content: v.string().max(2_000_000).optional() }),
  },
  'file:rename': {
    description: 'Rename a file; the language is re-detected from the extension.',
    schema: v.object({ fileId: v.string().min(1), name: v.string().min(1).max(80) }),
  },
  'file:delete': { description: 'Delete a file.', schema: v.object({ fileId: v.string().min(1) }) },
  'file:activate': { description: 'Set the active file for the room.', schema: v.object({ fileId: v.string().min(1) }) },
  'file:move': {
    description: 'Reorder a file in the explorer.',
    schema: v.object({ fileId: v.string().min(1), position: v.number().int().min(0) }),
  },

  // ── Chat ──────────────────────────────────────────────────────────────────
  'chat:send': {
    description: 'Send a chat message.',
    schema: v.object({ body: v.string().min(1).max(4_000) }),
  },
  'chat:typing': { description: 'Typing indicator.', schema: v.object({ typing: v.boolean().default(true) }) },
  // ── Whiteboard ────────────────────────────────────────────────────────────
  'whiteboard:stroke': { description: 'Add a stroke or shape.', schema: v.object({ stroke }) },
  'whiteboard:clear': { description: 'Clear the board.', schema: v.object({}) },
  'whiteboard:undo': { description: 'Undo the caller\'s last stroke (any stroke for interviewers).', schema: v.object({}) },
  // ── Interview mechanics ───────────────────────────────────────────────────
  'timer:control': {
    description: 'Start, pause or reset the shared timer (interviewer only).',
    schema: v.object({ action: v.enum(['start', 'pause', 'reset']), seconds: v.number().int().min(0).max(14_400).optional() }),
  },
  'timer:request': { description: 'Ask for the current timer state.', schema: v.object({}) },
  'problem:push': {
    description: 'Push a problem into the candidate workspace (interviewer only).',
    schema: v.object({ problemId: v.string().min(1), language: v.string().max(30).optional() }),
  },
  'stage:set': {
    description: 'Move the interview to a template section (interviewer only).',
    schema: v.object({ sectionId: v.string().max(60) }),
  },
  'scratchpad:update': { description: 'Private interviewer scratchpad.', schema: v.object({ content: v.string().max(200_000) }) },
  'evaluation:update': {
    description: 'Patch the private evaluation (interviewer only).',
    schema: evaluationPatchSchema,
  },
  'hint:send': {
    description: 'Reveal a problem hint to the candidate (interviewer only).',
    schema: v.object({ problemId: v.string().min(1), index: v.number().int().min(0).max(20) }),
  },
  'permission:set': {
    description: 'Toggle whether the candidate may edit (interviewer only).',
    schema: v.object({ candidateCanEdit: v.boolean() }),
  },

  // ── WebRTC signalling ─────────────────────────────────────────────────────
  'webrtc:offer': { description: 'SDP offer for a peer.', schema: v.object({ to: v.string().optional(), sdp: v.any() }) },
  'webrtc:answer': { description: 'SDP answer for a peer.', schema: v.object({ to: v.string().optional(), sdp: v.any() }) },
  'webrtc:ice': { description: 'ICE candidate for a peer.', schema: v.object({ to: v.string().optional(), candidate: v.any() }) },
  'webrtc:renegotiate': { description: 'Ask a peer to renegotiate (track added or removed).', schema: v.object({ to: v.string().optional() }) },
  'webrtc:hangup': { description: 'End the call with a peer.', schema: v.object({ to: v.string().optional() }) },
  'webrtc:state': { description: 'Call state changed (muted, sharing, …).', schema: v.object({ to: v.string().optional(), state: v.record(v.any()) }) },
  'webrtc:latency': { description: 'Latency probe; the server echoes it with a timestamp.', schema: v.object({ id: v.union([v.string().max(40), v.number().int().min(0)]) }) },

};

export const CLIENT_EVENT_NAMES = Object.keys(CLIENT_EVENTS);

/** Server → client events, documented (no validation: the client trusts the server). */
export const SERVER_EVENTS = {
  'room:state': 'Full room state for the joining participant.',
  'room:missing': 'The room in the token no longer exists.',
  'room:ended': 'The interviewer ended the interview.',
  'room:locked': 'The room lock changed.',
  'room:protocol': 'Protocol negotiation result.',
  'code:op': 'A remote op to apply.',
  'code:ack': 'Your op was integrated at this revision.',
  'code:resync': 'Your op was rejected; resynchronise the file.',
  'presence:joined': 'A participant joined.',
  'presence:left': 'A participant left.',
  'presence:media': 'A participant toggled mic / camera / share.',
  'cursor:update': 'A remote cursor moved.',
  'file:created': 'A file was created.',
  'file:renamed': 'A file was renamed.',
  'file:deleted': 'A file was deleted.',
  'file:activated': 'The active file changed.',
  'file:moved': 'The file order changed.',
  'chat:message': 'A chat message.',
  'chat:typing': 'Someone is typing.',
  'whiteboard:stroke': 'A stroke was added.',
  'whiteboard:removed': 'A stroke was removed.',
  'whiteboard:clear': 'The board was cleared.',
  'timer:state': 'Authoritative timer state.',
  'problem:pushed': 'A problem was pushed into the workspace.',
  'stage:changed': 'The interview moved to another template section.',
  'scratchpad:update': 'Private scratchpad changed (interviewers only).',
  'evaluation:ack': 'The evaluation was saved.',
  'hint:revealed': 'The interviewer revealed a hint.',
  'permission:changed': 'Candidate edit permission changed.',
  'execute:result': 'A code run finished.',
  'webrtc:offer': 'Relayed SDP offer.',
  'webrtc:answer': 'Relayed SDP answer.',
  'webrtc:ice': 'Relayed ICE candidate.',
  'webrtc:renegotiate': 'Relayed renegotiation request.',
  'webrtc:hangup': 'A peer hung up.',
  'webrtc:state': 'A peer changed call state.',
  'webrtc:latency:ack': 'Latency probe echo.',
  'error:action': 'The last action failed; the message is safe to show.',
};

export const SERVER_EVENT_NAMES = Object.keys(SERVER_EVENTS);

/** Events that only an interviewer may emit. */
export const INTERVIEWER_ONLY_EVENTS = new Set([
  'scratchpad:update',
  'evaluation:update',
  'problem:push',
  'timer:control',
  'stage:set',
  'hint:send',
  'permission:set',
]);

export function isClientEvent(name) {
  return Object.prototype.hasOwnProperty.call(CLIENT_EVENTS, name);
}

export function isInterviewerOnly(name) {
  return INTERVIEWER_ONLY_EVENTS.has(name);
}

/**
 * Validate a payload for an event.
 * Unknown events fail rather than pass through: an unrecognised event is
 * either a version mismatch or a bug, and both should be visible.
 */
export function validateEvent(name, payload) {
  const entry = CLIENT_EVENTS[name];
  if (!entry) return { ok: false, unknown: true, issues: [{ path: '', message: `Unknown event "${name}"`, code: 'unknown_event' }] };
  const result = entry.schema.safeParse(payload ?? {});
  if (result.ok) return { ok: true, value: result.value };
  return { ok: false, unknown: false, issues: result.issues };
}

/**
 * Negotiate a protocol version. The client sends what it speaks; the server
 * answers with the highest version both understand, or `null` when they cannot
 * talk to each other.
 */
export function negotiateProtocol(clientVersion) {
  const version = Number(clientVersion);
  if (!Number.isInteger(version)) return null;
  if (version < MIN_SUPPORTED_PROTOCOL || version > PROTOCOL_VERSION) return null;
  return Math.min(version, PROTOCOL_VERSION);
}

/** Quick lookup used by the dev tools and the docs page. */
export function describeProtocol() {
  return {
    version: PROTOCOL_VERSION,
    minSupported: MIN_SUPPORTED_PROTOCOL,
    clientEvents: CLIENT_EVENT_NAMES.map((name) => ({
      name,
      description: CLIENT_EVENTS[name].description,
      interviewerOnly: INTERVIEWER_ONLY_EVENTS.has(name),
      schema: CLIENT_EVENTS[name].schema.toJSONSchema(),
    })),
    serverEvents: SERVER_EVENT_NAMES.map((name) => ({ name, description: SERVER_EVENTS[name] })),
  };
}

export default CLIENT_EVENTS;
