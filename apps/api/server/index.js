// ─────────────────────────────────────────────────────────────────────────────
// server/index.js — SparkPad realtime engine
//
// One Node process serves three things:
//   1. `/api/*`      REST: room lifecycle, code execution, health
//   2. `/socket.io`  Realtime: OT code sync, presence, chat, whiteboard, WebRTC
//                     signalling (offer / answer / ice-candidate)
//   3. everything else  → proxied to Next.js, so `npm run dev` is one origin
//                        (no CORS, no cookie/host mismatch behind proxies)
// ─────────────────────────────────────────────────────────────────────────────
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server as SocketServer } from 'socket.io';
import config, { iceServersAsync, aiModule } from './config.js';

import { execute, activeEngine } from './executor.js';
import {
  registry,
  persistenceEnabled,
  persistExecution,
  loadPersistedRoom,
  issueToken,
} from './roomStore.js';
import { LANGUAGE_BY_ID, LANGUAGES } from 'sparkpad-shared/languages';
import { PROBLEMS, PROBLEM_BY_ID } from 'sparkpad-shared/problems';
import { isValidOp, opLength, transformSelection } from 'sparkpad-shared/ot';


const here = path.dirname(fileURLToPath(import.meta.url));
// This file is apps/api/server/index.js; the engine's static assets live in the
// web app, so anchor on the web workspace instead of walking up from here.
const ROOT = path.resolve(here, '..', '..');
const WEB_DIR = path.join(ROOT, 'web');
const isDev = config.env !== 'production';

const app = express();
app.set('trust proxy', config.trustProxy);
app.disable('x-powered-by');

app.use(
  cors({
    origin: config.allowAnyOrigin ? true : config.origins.length ? config.origins : true,
    credentials: true,
  }),
);
app.use(express.json({ limit: '2mb' }));

// ── Tiny in-process rate limiter (no external deps) ─────────────────────────
const buckets = new Map();
function rateLimit({ key, limit, windowMs = 60_000 }) {
  return (req, res, next) => {
    const id = `${key}:${req.ip}`;
    const now = Date.now();
    const bucket = buckets.get(id) || { count: 0, resetAt: now + windowMs };
    if (now > bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = now + windowMs;
    }
    bucket.count += 1;
    buckets.set(id, bucket);
    const remaining = Math.max(0, limit - bucket.count);
    res.setHeader('x-ratelimit-remaining', String(remaining));
    if (bucket.count > limit) {
      return res.status(429).json({ error: 'rate_limited', message: 'Too many requests — slow down.' });
    }
    return next();
  };
}
// Periodically drop stale buckets.
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) if (now > bucket.resetAt) buckets.delete(key);
}, 60_000);
sweep.unref();

// ── Logging ─────────────────────────────────────────────────────────────────
app.use((req, res, next) => {
  if (req.path.startsWith('/_next') || req.path === '/favicon.ico') return next();
  const started = Date.now();
  res.on('finish', () => {
    if (req.originalUrl.startsWith('/api')) {
      console.log(
        `[api] ${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - started}ms)`,
      );
    }
  });
  return next();
});

const api = express.Router();

// @sparkpad/ai is imported dynamically, after config.js has loaded .env.local:
// its own config module reads process.env at load time and must see the key.
const { aiRouter } = await aiModule('http');
const { aiStatus } = await aiModule('provider');
const { requireToken, verifyToken, ownsParticipant } = await aiModule('tokens');
const { iceCapabilities } = await aiModule('rooms');

// ── Health / capability discovery ───────────────────────────────────────────
api.get('/capabilities', (req, res) => {
  // Same shape as the Next route handler, so the dashboard can treat every
  // deployment identically. This tier has the socket server, so realtime is on.
  res.json({
    server: 'engine',
    rooms: true,
    realtime: true,
    collaboration: true,
    execution: true,
    history: persistenceEnabled,
    persistence: persistenceEnabled,
    ai: Boolean(process.env.OPENROUTER_API_KEY),
    aiOffline: !process.env.OPENROUTER_API_KEY,
  });
});

// ── ICE configuration ─────────────────────────────────────────────────────
// Browsers need this before they can negotiate anything. Serving it instead of
// inlining it in the bundle means TURN credentials can be rotated on the
// server without a rebuild, and it lets the client report honestly whether a
// relay exists at all (a call between two mobile carriers fails without one).
api.get('/ice-servers', async (req, res) => {
  // One source of truth for the list itself (env parsing lives in the package),
  // plus the derived relay flag, so both tiers answer identically.
  const servers = await iceServersAsync();
  // Same derivation the Next route uses, so the two tiers cannot disagree about
  // whether this deployment can relay media.
  const { relay, stunCount, turnCount } = iceCapabilities(servers);
  res.set('cache-control', 'public, max-age=300');
  res.json({
    iceServers: servers,
    relay,
    stunCount,
    turnCount,
    // A call needs no relay when both peers share a network; it needs one
    // across carriers. Say which situation the deployment is configured for.
    note: relay
      ? 'STUN plus a TURN relay: calls work across different networks.'
      : 'STUN only: calls connect only when both peers can reach each other directly.',
  });
});

// The relay flag on its own, so a browser can say "no relay configured" before
// it has even asked for camera permission. Cheap enough to poll on a debug
// panel; the full list above is what a peer connection actually consumes.
api.get('/health/ice', async (req, res) => {
  const { relay, stunCount, turnCount } = iceCapabilities(await iceServersAsync());
  res.set('cache-control', 'no-store');
  res.json({ ok: true, relay, stunCount, turnCount, checkedAt: Date.now() });
});

api.get('/health', async (req, res) => {
  res.json({
    ok: true,
    service: 'sparkpad-engine',
    env: config.env,
    uptimeSeconds: Math.round(process.uptime()),
    executionEngine: activeEngine(),
    realtime: registry.stats(),
    persistence: persistenceEnabled,
    ai: {
      configured: aiStatus().configured,
      agents: aiStatus().agents,
      chatModel: aiStatus().chatModel,
      speech: aiStatus().speech.supported,
    },
    languages: LANGUAGES.length,
    problems: PROBLEMS.length,
    iceServers: await iceServersAsync(),
    serverTime: Date.now(),
  });
});

api.get('/languages', (req, res) => {
  res.json(
    LANGUAGES.map(({ id, label, short, monaco, extension, editable, tint, judge0Id }) => ({
      id,
      label,
      short,
      monaco,
      extension,
      editable,
      tint,
      executable: Boolean(judge0Id),
    })),
  );
});

api.get('/problems', (req, res) => {
  res.json(
    PROBLEMS.map(({ id, title, difficulty, tags, estimatedMinutes, statement, hints, starterLanguage, referenceComplexity }) => ({
      id,
      title,
      difficulty,
      tags,
      estimatedMinutes,
      statement,
      hints,
      starterLanguage,
      referenceComplexity,
    })),
  );
});

api.get('/problems/:id', (req, res) => {
  const problem = PROBLEM_BY_ID[req.params.id];
  if (!problem) return res.status(404).json({ error: 'not_found' });
  return res.json(problem);
});

// ── Room lifecycle ──────────────────────────────────────────────────────────

/**
 * Create a room. Anonymous hosts are allowed (the visitor becomes the de-facto
 * interviewer and receives a host-scoped token).
 */
api.post('/rooms', rateLimit({ key: 'create-room', limit: 12 }), async (req, res) => {
  const { title, language = 'python', problemId = null, userId = null, name = 'Interviewer' } = req.body || {};
  if (!LANGUAGE_BY_ID[language]) {
    return res.status(400).json({ error: 'invalid_language', message: 'Unknown language id.' });
  }
  const problem = problemId ? PROBLEM_BY_ID[problemId] || null : null;
  const room = registry.create({ title, language, hostId: userId, hostName: name, problem });
  const token = issueToken(room, { role: 'interviewer', userId, name, owner: true });
  return res.status(201).json({
    room: room.summary(),
    roomCode: room.code,
    roomId: room.supabaseRoomId,
    token,
    inviteUrl: `/room/${room.code}?role=candidate`,
    iceServers: await iceServersAsync(),
  });
});

/**
 * Resolve a room by code. Returns a candidate-scoped token unless the caller is
 * signed in as the room's host (then they get interviewer scope).
 */
api.post('/rooms/:roomCode/join', rateLimit({ key: 'join-room', limit: 60 }), async (req, res) => {
  const code = String(req.params.roomCode || '').toUpperCase();
  const { role = 'candidate', userId = null, name = 'Guest' } = req.body || {};
  let room = registry.get(code);

  if (!room) {
    const persisted = await loadPersistedRoom(code);
    if (persisted) {
      room = registry.create({
        code: persisted.room_code,
        title: persisted.title,
        language: persisted.language,
        hostId: persisted.created_by,
        hostName: 'Interviewer',
        problem: persisted.problem_id ? PROBLEM_BY_ID[persisted.problem_id] : null,
      });
      room.supabaseRoomId = persisted.id;
      if (Array.isArray(persisted.room_files) && persisted.room_files.length) {
        room.files.clear();
        for (const file of persisted.room_files) {
          const created = room.addFile({
            name: file.name,
            language: file.language,
            content: file.content,
          });
          created.id = file.id;
        }
        room.files = new Map(room.listFiles().map((f) => [f.id, room.getFile(f.id)]));
        room.activeFileId = room.listFiles()[0]?.id || room.activeFileId;
      }
    }
  }

  if (!room) {
    return res.status(404).json({ error: 'room_not_found', message: 'That room code does not exist (yet).' });
  }
  if (room.locked) {
    return res.status(423).json({ error: 'room_locked', message: 'The interviewer locked this room.' });
  }

  const isHost = Boolean(room.hostId && userId && room.hostId === userId);
  // The creator owns the room. If a signed-in user created it, only that user
  // (or an owner token) may claim the interviewer seat; anonymous rooms keep
  // their original open behaviour so a lone visitor can still self-host.
  const claimsInterviewer = isHost || role === 'interviewer';
  const effectiveRole = claimsInterviewer ? 'interviewer' : 'candidate';
  const token = issueToken(room, {
    role: effectiveRole,
    userId,
    name,
    owner: isHost && effectiveRole === 'interviewer',
  });

  return res.json({
    room: {
      ...room.summary(),
      problem: room.problem,
      activeFileId: room.activeFileId,
      files: room.listFiles(),
    },
    role: effectiveRole,
    token,
    iceServers: await iceServersAsync(),
  });
});

api.get('/rooms/:roomCode', requireToken(), async (req, res) => {
  const room = registry.get(req.claims.room);
  if (!room) return res.status(404).json({ error: 'room_not_found' });
  return res.json({ room: room.summary(), state: room.stateFor(req.claims.role) });
});

// ── Code execution ──────────────────────────────────────────────────────────

api.post(
  '/execute',
  rateLimit({ key: 'execute', limit: config.limits.executeRatePerMinute }),
  requireToken({ roles: ['interviewer', 'candidate'] }),
  async (req, res) => {
    const { language, source, stdin = '', roomCode } = req.body || {};
    if (typeof source !== 'string' || source.length === 0) {
      return res.status(400).json({ error: 'empty_source', message: 'Nothing to run.' });
    }
    if (source.length > 200_000) {
      return res.status(413).json({ error: 'too_large', message: 'Source exceeds 200 KB.' });
    }
    if (!LANGUAGE_BY_ID[language]) {
      return res.status(400).json({ error: 'invalid_language' });
    }

    const result = await execute({ language, source, stdin });
    const payload = {
      ...result,
      language,
      ranAt: Date.now(),
      requestedBy: req.claims.name,
    };

    const room = registry.get(roomCode || req.claims.room);
    if (room) {
      persistExecution(room, {
        userId: req.claims.userId,
        language,
        source,
        stdin,
        ...result,
      }).catch(() => {});
      // Broadcast so both panes see the same run in the shared terminal.
      io?.to(room.code).emit('execute:result', payload);
    }

    return res.json(payload);
  },
);

// ── Interviewer-only utilities ──────────────────────────────────────────────

api.post('/rooms/:roomCode/end', requireToken({ roles: ['interviewer'] }), (req, res) => {
  const room = registry.get(req.claims.room);
  if (!room) return res.status(404).json({ error: 'room_not_found' });
  room.status = 'completed';
  room.endedAt = Date.now();
  room.touch();
  io?.to(room.code).emit('room:ended', { endedAt: room.endedAt, by: req.claims.name });
  return res.json({ ok: true, room: room.summary() });
});

// Best-effort departure used by `pagehide` via sendBeacon. A tab that closes
// does not get to run cleanup code, so without this the other peer waits for
// the socket timeout before the tile disappears.
api.post('/rooms/:roomCode/leave', requireToken({ roles: ['interviewer', 'candidate'] }), (req, res) => {
  const room = registry.get(req.claims.room);
  if (!room) return res.json({ ok: true, alreadyGone: true });
  // The token was minted before the socket existed, so the beacon carries the
  // id. Only accept an id whose participant matches the token's holder —
  // otherwise any candidate could evict anyone by guessing.
  const socketId = req.body?.socketId;
  const ownsIt = ownsParticipant(socketId ? room.participants.get(socketId) : null, req.claims);

  if (ownsIt) {
    room.leave(socketId);
    io?.to(room.code).emit('presence:left', { socketId, name: req.claims.name });
    return res.json({ ok: true, left: true });
  }
  return res.json({ ok: true, left: false });
});

api.post('/rooms/:roomCode/lock', requireToken({ roles: ['interviewer'] }), (req, res) => {
  const room = registry.get(req.claims.room);
  if (!room) return res.status(404).json({ error: 'room_not_found' });
  room.locked = Boolean(req.body?.locked);
  room.touch();
  io?.to(room.code).emit('room:locked', { locked: room.locked });
  return res.json({ ok: true, locked: room.locked });
});

// ── AI agents ───────────────────────────────────────────────────────────────
// Mounted before the token-guarded room routes because /ai/status is public.
api.use('/ai', aiRouter);

api.get('/token/verify', requireToken(), (req, res) => {
  res.json({ ok: true, claims: { ...req.claims, token: undefined } });
});

app.use('/api', api);

// Serve a small static directory if you want to drop assets later.
// Next emits a `<script nomodule src=".../polyfills.js">` tag for legacy
// browsers but only ships the content-hashed file, so the bare URL 404s on
// every page load. Modern browsers ignore `nomodule` entirely; this empty
// module keeps old-browser consoles and our request logs clean.
app.get('/_next/static/chunks/polyfills.js', (req, res) => {
  res.type('application/javascript').set('cache-control', 'public, max-age=31536000, immutable');
  res.send('/* SparkPad: legacy polyfill bundle is not required (ES2017+ target). */');
});

app.use('/static', express.static(path.join(WEB_DIR, 'public')));

// ── Next.js proxying (single-origin development) ────────────────────────────
// In production you normally run `next build && next start` as a separate
// process and point a reverse proxy at both. For `npm run dev` (and for the
// preview sandbox) we proxy here so everything lives on one origin.
const NEXT_UPSTREAM = process.env.NEXT_UPSTREAM || 'http://127.0.0.1:3001';
const server = http.createServer(app);

function proxyToNext(req, res) {
  const target = new URL(req.originalUrl, NEXT_UPSTREAM);
  const headers = { ...req.headers, host: new URL(NEXT_UPSTREAM).host };
  if (req.headers.upgrade) return; // upgrades handled by socket.io only

  const proxied = http.request(
    {
      hostname: target.hostname,
      port: target.port || 80,
      path: target.pathname + target.search,
      method: req.method,
      headers,
    },
    (upstream) => {
      res.writeHead(upstream.statusCode || 502, upstream.headers);
      upstream.pipe(res);
    },
  );
  proxied.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'text/html; charset=utf-8' });
    }
    res.end(`<!doctype html><html><body style="font-family:system-ui;background:#050811;color:#e7ecf5;padding:3rem">
      <h1>SparkPad engine is up</h1>
      <p>The Next.js frontend is not reachable at <code>${NEXT_UPSTREAM}</code>.</p>
      <p>Run <code>npm run dev</code> (both processes) or <code>npm run dev:next</code>.</p>
    </body></html>`);
  });
  req.pipe(proxied);
}

// ── Socket.io ───────────────────────────────────────────────────────────────
const io = new SocketServer(server, {
  path: '/socket.io',
  cors: {
    origin: config.allowAnyOrigin ? true : config.origins.length ? config.origins : true,
    credentials: true,
  },
  transports: ['websocket', 'polling'],
  pingInterval: 20_000,
  pingTimeout: 25_000,
  maxHttpBufferSize: 1e6,
});

const connectionsByIp = new Map();

io.use((socket, next) => {
  const raw = socket.handshake.auth?.token || socket.handshake.query?.token;
  const claims = verifyToken(raw);
  if (!claims) return next(new Error('unauthorized'));
  const ip = socket.handshake.address || 'unknown';
  const count = connectionsByIp.get(ip) || 0;
  if (count >= config.limits.maxConnectionsPerIp) {
    return next(new Error('too_many_connections'));
  }
  socket.data.claims = claims;
  socket.data.ip = ip;
  return next();
});

io.on('connection', (socket) => {
  const claims = socket.data.claims;
  const ip = socket.data.ip;
  connectionsByIp.set(ip, (connectionsByIp.get(ip) || 0) + 1);

  const room = registry.get(claims.room);
  let participant = null;

  if (room) {
    socket.join(room.code);
    participant = room.join(socket.id, {
      userId: claims.userId,
      name: claims.name,
      role: claims.role,
      color: claims.color,
    });

    socket.emit('room:state', {
      state: room.stateFor(claims.role, socket.id),
      claims,
      serverTime: Date.now(),
    });
    socket.to(room.code).emit('presence:joined', { participant: room.presenceList().find((p) => p.socketId === socket.id) });
    room.addSystemChat(`${claims.name} joined as ${claims.role}.`);
  } else {
    socket.emit('room:missing', { room: claims.room });
  }

  const withRoom = (handler) => (payload) => {
    const current = registry.get(claims.room);
    if (!current) {
      socket.emit('room:missing', { room: claims.room });
      return;
    }
    try {
      handler(current, payload || {});
    } catch (error) {
      console.error('[socket] handler error', error);
      socket.emit('error:action', { message: 'Something went wrong handling that action.' });
    }
  };

  // ── Code sync ─────────────────────────────────────────────────────────────
  socket.on(
    'code:op',
    withRoom((current, { fileId, op, baseRevision }) => {
      if (!isValidOp(op)) {
        socket.emit('code:resync', { fileId, reason: 'invalid-op' });
        return;
      }
      const file = current.getFile(fileId);
      if (!file) {
        socket.emit('code:resync', { fileId, reason: 'unknown-file', files: current.listFiles() });
        return;
      }
      const result = file.receive({
        op,
        baseRevision,
        userId: claims.userId,
        name: claims.name,
      });
      if (!result.ok) {
        socket.emit('code:resync', {
          fileId,
          reason: result.reason,
          content: result.content,
          revision: result.revision,
        });
        return;
      }
      // Acknowledge to the author, broadcast to everyone else.
      socket.emit('code:ack', { fileId, revision: result.revision, sid: result.sid });
      socket.to(current.code).emit('code:op', {
        fileId,
        op: result.op,
        revision: result.revision,
        sid: result.sid,
        author: { socketId: socket.id, name: claims.name, role: claims.role },
      });
      current.touch();
    }),
  );

  socket.on(
    'code:replace',
    withRoom((current, { fileId, content }) => {
      if (typeof content !== 'string' || content.length > config.limits.maxRoomBytes) return;
      const file = current.getFile(fileId);
      if (!file) return;
      const result = file.replace(content, claims.userId);
      if (!result.ok) return;
      socket.emit('code:ack', { fileId, revision: result.revision, sid: result.sid });
      socket.to(current.code).emit('code:op', {
        fileId,
        op: result.op,
        revision: result.revision,
        sid: result.sid,
        author: { socketId: socket.id, name: claims.name, role: claims.role },
      });
      current.touch();
    }),
  );

  // Cursor + selection broadcast (throttled client-side, tiny payloads).
  socket.on(
    'cursor:update',
    withRoom((current, payload) => {
      const presence = current.updatePresence(socket.id, {
        cursor: payload.cursor || null,
        selection: payload.selection || null,
        fileId: payload.fileId || current.activeFileId,
      });
      if (!presence) return;
      socket.to(current.code).emit('cursor:update', {
        socketId: socket.id,
        name: claims.name,
        role: claims.role,
        cursor: presence.cursor,
        selection: presence.selection,
        fileId: presence.fileId,
      });
    }),
  );

  socket.on(
    'presence:media',
    withRoom((current, payload) => {
      current.updatePresence(socket.id, {
        micOn: Boolean(payload.micOn),
        cameraOn: Boolean(payload.cameraOn),
        sharing: Boolean(payload.sharing),
      });
      socket.to(current.code).emit('presence:media', {
        socketId: socket.id,
        micOn: Boolean(payload.micOn),
        cameraOn: Boolean(payload.cameraOn),
        sharing: Boolean(payload.sharing),
      });
    }),
  );

  // ── Files ─────────────────────────────────────────────────────────────────
  socket.on(
    'file:create',
    withRoom((current, { name, language, content }) => {
      const file = current.addFile({ name, language, content }, claims.userId);
      io.to(current.code).emit('file:created', { file: file.snapshot(), files: current.listFiles(), by: claims.name });
    }),
  );

  socket.on(
    'file:rename',
    withRoom((current, { fileId, name }) => {
      const file = current.renameFile(fileId, name);
      if (!file) return;
      io.to(current.code).emit('file:renamed', { file: file.snapshot(), files: current.listFiles() });
    }),
  );

  socket.on(
    'file:delete',
    withRoom((current, { fileId }) => {
      const ok = current.deleteFile(fileId);
      if (!ok) {
        socket.emit('error:action', { message: 'A room must keep at least one file.' });
        return;
      }
      io.to(current.code).emit('file:deleted', { fileId, files: current.listFiles(), activeFileId: current.activeFileId });
    }),
  );

  socket.on(
    'file:activate',
    withRoom((current, { fileId }) => {
      if (!current.getFile(fileId)) return;
      current.activeFileId = fileId;
      current.updatePresence(socket.id, { fileId });
      io.to(current.code).emit('file:activated', { fileId, by: claims.name });
    }),
  );

  // ── Chat ──────────────────────────────────────────────────────────────────
  socket.on(
    'chat:send',
    withRoom((current, { body }) => {
      const text = String(body || '').trim();
      if (!text) return;
      const message = current.addChat({
        socketId: socket.id,
        userId: claims.userId,
        name: claims.name,
        role: claims.role,
        body: text,
      });
      io.to(current.code).emit('chat:message', message);
    }),
  );

  socket.on(
    'chat:typing',
    withRoom((current) => {
      socket.to(current.code).emit('chat:typing', { socketId: socket.id, name: claims.name });
    }),
  );

  // ── Whiteboard ────────────────────────────────────────────────────────────
  socket.on(
    'whiteboard:stroke',
    withRoom((current, { stroke }) => {
      const entry = current.addStroke({ ...stroke, author: socket.id });
      if (entry) socket.to(current.code).emit('whiteboard:stroke', { stroke: entry });
    }),
  );

  socket.on(
    'whiteboard:clear',
    withRoom((current) => {
      current.clearWhiteboard();
      io.to(current.code).emit('whiteboard:clear', { by: claims.name, revision: current.whiteboardRevision });
    }),
  );

  socket.on(
    'whiteboard:undo',
    withRoom((current) => {
      const removed = current.undoStroke(claims.role === 'interviewer' ? null : socket.id);
      if (removed) {
        io.to(current.code).emit('whiteboard:removed', { strokeId: removed.id, revision: current.whiteboardRevision });
      }
    }),
  );

  // ── Interviewer-only channels ─────────────────────────────────────────────
  const interviewerOnly = (handler) => (payload) => {
    if (claims.role !== 'interviewer') {
      socket.emit('error:action', { message: 'Interviewer-only action.' });
      return;
    }
    withRoom(handler)(payload);
  };

  socket.on(
    'scratchpad:update',
    interviewerOnly((current, { content }) => {
      if (typeof content !== 'string') return;
      current.scratchpad = content.slice(0, 200_000);
      current.touch();
      // Only other interviewers receive it — candidates never do.
      socket.to(current.code).emit('scratchpad:update', { content: current.scratchpad });
    }),
  );

  socket.on(
    'evaluation:update',
    interviewerOnly((current, patch) => {
      const next = { ...current.evaluation };
      if (typeof patch.technicalScore === 'number') next.technicalScore = Math.max(0, Math.min(10, Math.round(patch.technicalScore)));
      if (typeof patch.communicationScore === 'number') next.communicationScore = Math.max(0, Math.min(10, Math.round(patch.communicationScore)));
      if (typeof patch.problemSolvingScore === 'number') next.problemSolvingScore = Math.max(0, Math.min(10, Math.round(patch.problemSolvingScore)));
      if (typeof patch.privateNotes === 'string') next.privateNotes = patch.privateNotes.slice(0, 20_000);
      if (typeof patch.recommendation === 'string') next.recommendation = patch.recommendation;
      if (patch.rubric && typeof patch.rubric === 'object') next.rubric = patch.rubric;
      next.updatedAt = Date.now();
      current.evaluation = next;
      current.touch();
      socket.emit('evaluation:ack', { evaluation: next });
    }),
  );

  socket.on(
    'problem:push',
    interviewerOnly((current, { problemId, language }) => {
      const problem = PROBLEM_BY_ID[problemId];
      if (!problem) return;
      const file = current.pushProblem(problem, language || null);
      io.to(current.code).emit('problem:pushed', {
        problem,
        file: file?.snapshot() || null,
        revision: file?.revision ?? null,
        by: claims.name,
      });
      current.addSystemChat(`Problem pushed: ${problem.title}`);
    }),
  );

  socket.on(
    'timer:control',
    interviewerOnly((current, { action, seconds }) => {
      let timer;
      if (action === 'start') timer = current.startTimer(seconds);
      else if (action === 'pause') timer = current.pauseTimer();
      else timer = current.resetTimer(seconds);
      io.to(current.code).emit('timer:state', { timer: current.liveTimer() });
      void timer;
    }),
  );

  socket.on('timer:request', () => {
    const current = registry.get(claims.room);
    if (!current) return;
    socket.emit('timer:state', { timer: current.liveTimer() });
  });

  // ── WebRTC signalling ─────────────────────────────────────────────────────
  // The engine never touches media — it only relays SDP/ICE between peers.
  const relay = (event) => (payload) => {
    const current = registry.get(claims.room);
    if (!current) return;
    const target = payload?.to;
    const envelope = {
      from: socket.id,
      fromName: claims.name,
      fromRole: claims.role,
      ...payload,
      to: target,
    };
    if (target) socket.to(target).emit(event, envelope);
    else socket.to(current.code).emit(event, envelope);
  };

  socket.on('webrtc:offer', relay('webrtc:offer'));
  socket.on('webrtc:answer', relay('webrtc:answer'));
  socket.on('webrtc:ice', relay('webrtc:ice'));
  socket.on('webrtc:renegotiate', relay('webrtc:renegotiate'));
  socket.on('webrtc:hangup', relay('webrtc:hangup'));
  socket.on('webrtc:state', relay('webrtc:state'));

  socket.on('webrtc:latency', (payload) => {
    socket.emit('webrtc:latency:ack', { id: payload?.id, serverTime: Date.now() });
  });

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    connectionsByIp.set(ip, Math.max(0, (connectionsByIp.get(ip) || 1) - 1));
    const current = registry.get(claims.room);
    if (!current) return;
    current.leave(socket.id);
    io.to(current.code).emit('presence:left', { socketId: socket.id, name: claims.name });
    current.addSystemChat(`${claims.name} left.`);
  });
});

// ── Fallback to Next.js ─────────────────────────────────────────────────────
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (req.path.startsWith('/socket.io') || req.path.startsWith('/api')) return next();
  return proxyToNext(req, res);
});

// ── Boot ────────────────────────────────────────────────────────────────────
const PORT = config.port;
server.listen(PORT, '0.0.0.0', () => {
  const banner = [
    '',
    '  ███████╗██████╗  █████╗ ██████╗ ██╗  ██╗',
    '  ██╔════╝██╔══██╗██╔══██╗██╔══██╗██║ ██╔╝',
    '  ███████╗██████╔╝███████║██████╔╝█████╔╝ ',
    '  ╚════██║██╔═══╝ ██╔══██║██╔══██╗██╔═██╗ ',
    '  ███████║██║     ██║  ██║██║  ██║██║  ██╗',
    '  ╚══════╝╚═╝     ╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝',
    '',
    `  engine      http://localhost:${PORT}`,
    `  mode        ${config.env}`,
    `  execution   ${activeEngine()}`,
    `  persistence ${persistenceEnabled ? 'supabase (service role)' : 'in-memory only'}`,
    `  ai          ${aiStatus().configured ? `${aiStatus().chatModel} + ${aiStatus().ttsModel}` : 'offline analysis only (no OPENROUTER_API_KEY)'}`,
    `  proxying    ${NEXT_UPSTREAM}`,
    '',
  ].join('\n');
  console.log(banner);
});

function shutdown(signal) {
  console.log(`\n[engine] ${signal} received — closing.`);
  io.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => console.error('[engine] unhandled rejection:', reason));

export { app, server, io, transformSelection, opLength };
