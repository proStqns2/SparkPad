// ─────────────────────────────────────────────────────────────────────────────
// server/roomStore.js — authoritative in-memory state for every live room.
//
// Responsibilities
//   • Files (create / rename / delete / language detection)
//   • The canonical OT log per file, plus rebasing of late arrivals
//   • Presence, cursors, chat ring buffer, whiteboard strokes
//   • Interviewer-only scratchpad + rubric state
//   • Debounced persistence to Supabase (service role) — the engine is the
//     source of truth while a room is live, Supabase is the durable record.
// ─────────────────────────────────────────────────────────────────────────────
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { diffToOp, opKey } from 'sparkpad-shared/ot';
import { integrate } from './rebase.js';
import { LANGUAGE_BY_ID, languageByExtension } from 'sparkpad-shared/languages';
import { problemDetail } from 'sparkpad-shared/problems-index';
import { defaultEvaluation, normalizeEvaluation } from 'sparkpad-shared/rubric';
import config, { aiModule } from './config.js';
import { NOTES_TEMPLATE, TEST_SCAFFOLDS } from './scaffolds.js';

// Loaded after .env so the shared ENGINE_SECRET is the one in .env.local.
const { signToken } = await aiModule('tokens');

const MAX_LOG_ENTRIES = 4000;
const MAX_CHAT = 300;
const MAX_STROKES = 4000;

/** Supabase with the service role key — server-side only, bypasses RLS. */
const admin =
  config.supabase.url && config.supabase.serviceKey
    ? createClient(config.supabase.url, config.supabase.serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

export const persistenceEnabled = Boolean(admin);

const now = () => Date.now();
const uid = () => crypto.randomUUID();

function safeName(name, fallback = 'file') {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

function defaultFiles(room) {
  const language = LANGUAGE_BY_ID[room.language] || LANGUAGE_BY_ID.python;
  const files = [
    {
      id: uid(),
      name: `solution${language.extension}`,
      language: language.id,
      content: language.boilerplate,
      position: 0,
      revision: 0,
    },
  ];

  const scaffold = TEST_SCAFFOLDS[language.id];
  if (scaffold) {
    const ext = {
      python: '.py',
      javascript: '.js',
      cpp: '.cpp',
      java: '.java',
      go: '.go',
      rust: '.rs',
    }[language.id];
    files.push({
      id: uid(),
      name: `test_cases${ext}`,
      language: language.id,
      content: scaffold,
      position: 1,
      revision: 0,
    });
  }

  files.push({
    id: uid(),
    name: 'notes.md',
    language: 'markdown',
    content: NOTES_TEMPLATE,
    position: 2,
    revision: 0,
  });

  return files;
}

/** A single collaborative file. */
class RoomFile {
  constructor({ id, name, language, content = '', position = 0 }) {
    this.id = id || uid();
    this.name = name;
    this.language = language || 'plaintext';
    this.content = content;
    this.position = position;
    this.revision = 0;
    /** @type {{rev:number, op:any[], sid:string, userId:string|null, at:number}[]} */
    /** committed ops, index 0 == revision 1 */
    this.entries = [];
  }

  renumberLanguage() {
    const detected = languageByExtension(this.name);
    if (detected) this.language = detected.id;
  }

  /**
   * Apply a client op authored against `baseRevision`.
   *
   * Delegates to the single, unit-tested integration routine in rebase.js so the
   * engine and the browser can never disagree about how an op is rebased.
   *
   * @returns {{ok:true, revision:number, op:any[], sid:string} | {ok:false, reason:string, content:string, revision:number}}
   */
  receive({ op, baseRevision, sid = null, userId = null, name = null }) {
    const result = integrate({
      content: this.content,
      log: this.entries,
      baseRevision,
      op,
      sid,
    });

    if (!result.ok) {
      // A stale client must resync rather than corrupt the document.
      return { ok: false, reason: result.reason, content: this.content, revision: this.revision };
    }

    this.content = result.content;
    this.revision = result.revision;
    this.entries.push({ rev: result.revision, op: result.op, sid: result.op.sid, userId, at: now() });
    if (this.entries.length > MAX_LOG_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_LOG_ENTRIES);
    }
    return { ok: true, revision: result.revision, op: result.op, sid: result.op.sid };
  }

  /** Replace the document wholesale (paste overwrite, problem push, import). */
  replace(content, userId = null, sid = null) {
    const op = diffToOp(this.content, content);
    if (op.length === 0) return { ok: true, revision: this.revision, op: [], sid: null };
    return this.receive({
      op,
      baseRevision: this.revision,
      userId,
      name: 'system',
      sid: sid || `system:${this.revision + 1}:${crypto.randomBytes(3).toString('hex')}`,
    });
  }

  snapshot() {
    return { id: this.id, name: this.name, language: this.language, content: this.content, revision: this.revision, position: this.position };
  }
}



/** A live interview room. */
export class Room {
  constructor({ code, title, language, hostId, hostName, problem = null }) {
    this.code = String(code).toUpperCase();
    this.title = title || 'Untitled interview';
    this.language = language || 'python';
    this.hostId = hostId || null;
    // Anonymous hosts still own the room: the first interviewer token carries
    // an `owner` capability so a second visitor cannot self-elevate by adding
    // ?role=interviewer to the invite link.
    this.ownerKey = `host:${code}`;
    this.hostName = hostName || 'Interviewer';
    this.problem = problem;
    this.revealedHintIndices = new Set();
    this.status = 'active';
    this.locked = false;
    this.candidateCanEdit = true;
    this.currentStageId = null;
    this.sharedNotes = '';
    this.testCases = [];
    this.polls = [];
    this.chatReactions = new Map();
    this.timeline = [];
    this.checkpoints = [];
    this.createdAt = now();
    this.updatedAt = now();
    this.startedAt = now();
    this.endedAt = null;
    this.supabaseRoomId = null;

    /** @type {Map<string, RoomFile>} */
    this.files = new Map();
    for (const file of defaultFiles(this)) this.files.set(file.id, new RoomFile(file));
    this.activeFileId = [...this.files.keys()][0];

    /** socketId -> presence */
    this.participants = new Map();
    /** interview-mode scratchpad (interviewer only) */
    this.scratchpad = '';
    /** rubric + private notes (interviewer only) */
    this.evaluation = { ...defaultEvaluation(), updatedAt: now() };
    /** shared timer */
    this.timer = { durationSeconds: 45 * 60, remainingSeconds: 45 * 60, running: false, updatedAt: now() };
    /** chat ring buffer */
    this.chat = [];
    /** whiteboard strokes (vector, not raster) */
    this.strokes = [];
    this.whiteboardRevision = 0;

    this.dirty = false;
    this.persistTimer = null;
  }

  // ── Files ─────────────────────────────────────────────────────────────────

  getFile(id) {
    return this.files.get(id) || null;
  }

  activeFile() {
    return this.getFile(this.activeFileId) || [...this.files.values()][0];
  }

  listFiles() {
    return [...this.files.values()]
      .sort((a, b) => a.position - b.position)
      .map((f) => ({ id: f.id, name: f.name, language: f.language, position: f.position, revision: f.revision }));
  }

  addFile({ name, language, content = '' }, actor = null) {
    const finalName = this.uniqueFileName(safeName(name, 'untitled'));
    const detected = language ? LANGUAGE_BY_ID[language] : languageByExtension(finalName);
    const file = new RoomFile({
      name: finalName,
      language: detected ? detected.id : 'plaintext',
      content: content || detected?.boilerplate || '',
      position: this.files.size,
    });
    this.files.set(file.id, file);
    this.touch();
    void actor;
    return file;
  }

  renameFile(id, name) {
    const file = this.getFile(id);
    if (!file) return null;
    file.name = this.uniqueFileName(safeName(name, file.name), id);
    file.renumberLanguage();
    this.touch();
    return file;
  }

  deleteFile(id) {
    if (this.files.size <= 1) return false;
    const file = this.getFile(id);
    if (!file) return false;
    this.files.delete(id);
    if (this.activeFileId === id) {
      this.activeFileId = [...this.files.keys()][0];
    }
    this.files = new Map(
      [...this.files.values()]
        .sort((a, b) => a.position - b.position)
        .map((entry, position) => {
          entry.position = position;
          return [entry.id, entry];
        }),
    );
    this.touch();
    return true;
  }

  moveFile(id, position) {
    const files = [...this.files.values()].sort((a, b) => a.position - b.position);
    const from = files.findIndex((file) => file.id === id);
    if (from < 0) return null;
    const target = Math.max(0, Math.min(files.length - 1, Math.trunc(Number(position) || 0)));
    const [file] = files.splice(from, 1);
    files.splice(target, 0, file);
    files.forEach((entry, index) => { entry.position = index; });
    this.files = new Map(files.map((entry) => [entry.id, entry]));
    this.touch();
    return this.listFiles();
  }

  uniqueFileName(name, ignoreId = null) {
    const taken = new Set(
      [...this.files.values()].filter((f) => f.id !== ignoreId).map((f) => f.name.toLowerCase()),
    );
    if (!taken.has(name.toLowerCase())) return name;
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let n = 2;
    while (taken.has(`${stem}-${n}${ext}`.toLowerCase())) n += 1;
    return `${stem}-${n}${ext}`;
  }

  pushProblem(problem, languageId = null) {
    const file = this.activeFile();
    if (!file || !problem) return null;
    if (this.problem?.id !== problem?.id) this.revealedHintIndices.clear();
    this.problem = problem;

    const targetLanguage = LANGUAGE_BY_ID[languageId] || LANGUAGE_BY_ID[file.language];
    if (targetLanguage) {
      file.language = targetLanguage.id;
      const stem = file.name.replace(/\.[^.]+$/, '') || 'solution';
      file.name = this.uniqueFileName(`${stem}${targetLanguage.extension}`, file.id);
    }

    // Some questions intentionally have fewer language-specific function
    // stubs. In that case use the selected language's valid starter rather than
    // silently inserting Python into (for example) a JavaScript file.
    const starter =
      problem.boilerplate?.[file.language] ||
      targetLanguage?.boilerplate ||
      `${targetLanguage?.comment || '//'} ${problem.title || 'Interview problem'}\n`;
    const operation = file.replace(starter, null);
    this.touch();
    return { file, operation };
  }

  // ── Presence ──────────────────────────────────────────────────────────────

  join(socketId, participant) {
    this.participants.set(socketId, {
      socketId,
      userId: participant.userId || null,
      name: participant.name || 'Guest',
      role: participant.role === 'interviewer' ? 'interviewer' : 'candidate',
      color: participant.color || '#00f5d4',
      cursor: null,
      selection: null,
      fileId: this.activeFileId,
      micOn: false,
      cameraOn: false,
      sharing: false,
      joinedAt: now(),
      lastSeenAt: now(),
    });
    this.touch();
    return this.participants.get(socketId);
  }

  leave(socketId) {
    const gone = this.participants.get(socketId);
    this.participants.delete(socketId);
    this.touch();
    return gone || null;
  }

  updatePresence(socketId, patch) {
    const p = this.participants.get(socketId);
    if (!p) return null;
    Object.assign(p, patch, { lastSeenAt: now() });
    return p;
  }

  presenceList() {
    return [...this.participants.values()].map((p) => ({
      socketId: p.socketId,
      userId: p.userId,
      name: p.name,
      role: p.role,
      color: p.color,
      cursor: p.cursor,
      selection: p.selection,
      fileId: p.fileId,
      micOn: p.micOn,
      cameraOn: p.cameraOn,
      sharing: p.sharing,
    }));
  }

  hasInterviewer() {
    for (const p of this.participants.values()) if (p.role === 'interviewer') return true;
    return false;
  }

  // ── Chat ──────────────────────────────────────────────────────────────────

  addChat({ socketId, userId, name, role, body }) {
    const message = {
      id: uid(),
      socketId,
      userId: userId || null,
      name: String(name || 'Guest').slice(0, 80),
      role: role === 'interviewer' ? 'interviewer' : 'candidate',
      body: String(body || '').slice(0, config.limits.maxChatLength),
      at: now(),
      kind: 'text',
    };
    this.chat.push(message);
    if (this.chat.length > MAX_CHAT) this.chat.splice(0, this.chat.length - MAX_CHAT);
    if (persistenceEnabled) {
      persistChat(this, message).catch(() => {});
    }
    return message;
  }

  addSystemChat(body) {
    const message = {
      id: uid(),
      socketId: 'system',
      userId: null,
      name: 'SparkPad',
      role: 'interviewer',
      body,
      at: now(),
      kind: 'system',
    };
    this.chat.push(message);
    if (this.chat.length > MAX_CHAT) this.chat.splice(0, this.chat.length - MAX_CHAT);
    return message;
  }

  // ── Whiteboard ────────────────────────────────────────────────────────────

  addStroke(stroke) {
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return null;
    const entry = {
      id: stroke.id || uid(),
      tool: stroke.tool === 'erase' ? 'erase' : 'pen',
      color: stroke.color || '#00f5d4',
      width: Math.min(48, Math.max(1, Number(stroke.width) || 3)),
      points: stroke.points.slice(0, 4000).map((pt) => [
        Math.round(Number(pt[0]) || 0),
        Math.round(Number(pt[1]) || 0),
      ]),
      author: stroke.author || null,
      fileId: stroke.fileId || this.activeFileId,
      at: now(),
    };
    this.strokes.push(entry);
    this.whiteboardRevision += 1;
    if (this.strokes.length > MAX_STROKES) this.strokes.splice(0, this.strokes.length - MAX_STROKES);
    this.touch();
    return entry;
  }

  clearWhiteboard() {
    this.strokes = [];
    this.whiteboardRevision += 1;
    this.touch();
  }

  undoStroke(socketId) {
    for (let i = this.strokes.length - 1; i >= 0; i -= 1) {
      const stroke = this.strokes[i];
      if (!socketId || stroke.author === socketId) {
        this.strokes.splice(i, 1);
        this.whiteboardRevision += 1;
        this.touch();
        return stroke;
      }
    }
    return null;
  }

  // ── Timer ─────────────────────────────────────────────────────────────────

  startTimer(seconds) {
    this.timer = {
      durationSeconds: seconds ?? this.timer.durationSeconds,
      remainingSeconds: seconds ?? this.timer.remainingSeconds,
      running: true,
      updatedAt: now(),
    };
    this.touch();
    return this.timer;
  }

  pauseTimer() {
    this.timer.running = false;
    this.timer.updatedAt = now();
    this.touch();
    return this.timer;
  }

  resetTimer(seconds) {
    this.timer = {
      durationSeconds: seconds ?? this.timer.durationSeconds,
      remainingSeconds: seconds ?? this.timer.durationSeconds,
      running: false,
      updatedAt: now(),
    };
    this.touch();
    return this.timer;
  }

  // ── Serialisation ─────────────────────────────────────────────────────────

  problemFor(role) {
    if (!this.problem?.id) return null;
    const problem = problemDetail(this.problem.id, {
      includeSolution: role === 'interviewer',
      revealHidden: role === 'interviewer',
      revealHints: role === 'interviewer',
    });
    if (!problem) return null;
    const revealedHintIndices = [...this.revealedHintIndices].sort((a, b) => a - b);
    problem.revealedHintIndices = revealedHintIndices;
    problem.revealedHints = revealedHintIndices
      .map((index) => ({ index, hint: this.problem?.hints?.[index] || null }))
      .filter((entry) => entry.hint);
    return problem;
  }

  stateFor(role, socketId) {
    const problem = this.problemFor(role);
    const base = {
      code: this.code,
      title: this.title,
      language: this.language,
      status: this.status,
      locked: this.locked,
      candidateCanEdit: this.candidateCanEdit,
      currentStageId: this.currentStageId,
      createdAt: this.createdAt,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      hostName: this.hostName,
      problem,
      activeFileId: this.activeFileId,
      files: [...this.files.values()]
        .sort((a, b) => a.position - b.position)
        .map((f) => f.snapshot()),
      presence: this.presenceList(),
      chat: this.chat.slice(-120),
      timer: this.liveTimer(),
      strokes: this.strokes,
      whiteboardRevision: this.whiteboardRevision,
      yourSocketId: socketId || null,
      role,
    };
    if (role === 'interviewer') {
      base.scratchpad = this.scratchpad;
      base.evaluation = this.evaluation;
    }
    return base;
  }

  liveTimer() {
    const { durationSeconds, remainingSeconds, running, updatedAt } = this.timer;
    const elapsed = running ? Math.floor((now() - updatedAt) / 1000) : 0;
    return {
      durationSeconds,
      remainingSeconds: Math.max(0, remainingSeconds - elapsed),
      running,
      serverTime: now(),
      expired: remainingSeconds - elapsed <= 0,
    };
  }

  summary() {
    return {
      code: this.code,
      title: this.title,
      language: this.language,
      status: this.status,
      participants: this.participants.size,
      files: this.files.size,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  touch() {
    this.updatedAt = now();
    this.schedulePersist();
  }

  schedulePersist() {
    if (!persistenceEnabled || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      persistRoom(this).catch(() => {});
    }, 4000);
    if (typeof this.persistTimer.unref === 'function') this.persistTimer.unref();
  }

  destroy() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
  }
}

// ── Room registry ───────────────────────────────────────────────────────────

class RoomRegistry {
  constructor() {
    /** @type {Map<string, Room>} */
    this.rooms = new Map();
  }

  get(code) {
    return this.rooms.get(String(code || '').toUpperCase()) || null;
  }

  create(options) {
    const code = String(options.code || generateCode()).toUpperCase();
    if (this.rooms.has(code)) {
      // Extremely unlikely, but never clobber a live room.
      return this.create({ ...options, code: generateCode() });
    }
    if (this.rooms.size >= config.limits.maxRooms) {
      // Evict the oldest idle room.
      const idle = [...this.rooms.values()]
        .filter((r) => r.participants.size === 0)
        .sort((a, b) => a.updatedAt - b.updatedAt)[0];
      if (idle) {
        idle.destroy();
        this.rooms.delete(idle.code);
      }
    }
    const room = new Room({ ...options, code });
    this.rooms.set(code, room);
    if (persistenceEnabled) ensureRoomRow(room).catch(() => {});
    return room;
  }

  delete(code) {
    const room = this.get(code);
    if (!room) return false;
    room.destroy();
    this.rooms.delete(room.code);
    return true;
  }

  all() {
    return [...this.rooms.values()];
  }

  stats() {
    return {
      rooms: this.rooms.size,
      participants: [...this.rooms.values()].reduce((n, r) => n + r.participants.size, 0),
      persistence: persistenceEnabled,
    };
  }
}

export const registry = new RoomRegistry();

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function generateCode(length = 7) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

/** Convenience: issue a join token for a room + identity. */
export function issueToken(room, { role, userId, name, owner = false }) {
  const isHost = Boolean(room.hostId && userId && room.hostId === userId);
  const effectiveRole = role === 'interviewer' || isHost ? 'interviewer' : 'candidate';
  return signToken({
    room: room.code,
    role: effectiveRole,
    userId,
    name,
    isHost,
    // `owner` = created this room in this process (only minted by POST /rooms).
    owner: owner && effectiveRole === 'interviewer',
  });
}

// ── Persistence (Supabase, service role) ────────────────────────────────────

async function ensureRoomRow(room) {
  if (!admin || room.supabaseRoomId) return;
  const active = room.activeFile();
  const { data, error } = await admin
    .from('interview_rooms')
    .upsert(
      {
        room_code: room.code,
        created_by: room.hostId,
        title: room.title,
        language: room.language,
        code_content: active?.content ?? '',
        problem_statement: room.problem?.statement ?? null,
        problem_id: room.problem?.id ?? null,
        status: room.status,
      },
      { onConflict: 'room_code' },
    )
    .select('id')
    .maybeSingle();
  if (!error && data?.id) room.supabaseRoomId = data.id;
}

async function persistRoom(room) {
  if (!admin) return;
  await ensureRoomRow(room);
  if (!room.supabaseRoomId) return;

  const active = room.activeFile();
  const { error } = await admin
    .from('interview_rooms')
    .update({
      title: room.title,
      language: room.language,
      code_content: active?.content?.slice(0, config.limits.maxRoomBytes) ?? '',
      problem_statement: room.problem?.statement ?? null,
      problem_id: room.problem?.id ?? null,
      status: room.status,
      ended_at: room.endedAt ? new Date(room.endedAt).toISOString() : null,
    })
    .eq('id', room.supabaseRoomId);
  if (error) return;

  // Snapshot files (best-effort, one statement per file).
  const rows = [...room.files.values()]
    .sort((a, b) => a.position - b.position)
    .map((f) => ({
      room_id: room.supabaseRoomId,
      name: f.name,
      language: f.language,
      content: f.content.slice(0, config.limits.maxRoomBytes),
      position: f.position,
    }));
  if (rows.length) {
    await admin.from('room_files').upsert(rows, { onConflict: 'room_id,name' });
  }

  if (room.evaluation.updatedAt && room.hostId) {
    await admin.from('interview_evaluations').upsert(
      {
        room_id: room.supabaseRoomId,
        interviewer_id: room.hostId,
        technical_score: room.evaluation.technicalScore,
        communication_score: room.evaluation.communicationScore,
        problem_solving_score: room.evaluation.problemSolvingScore,
        code_quality_score: room.evaluation.codeQualityScore,
        collaboration_score: room.evaluation.collaborationScore,
        private_notes: room.evaluation.privateNotes,
        rubric: room.evaluation.rubric,
        signals: room.evaluation.signals,
        summary: room.evaluation.summary,
        recommendation: room.evaluation.recommendation,
      },
      { onConflict: 'room_id,interviewer_id' },
    );
  }
}

async function persistChat(room, message) {
  if (!admin) return;
  await ensureRoomRow(room);
  if (!room.supabaseRoomId) return;
  await admin.from('room_chat_messages').insert({
    room_id: room.supabaseRoomId,
    sender_id: message.userId,
    sender_name: message.name,
    sender_role: message.role,
    body: message.body,
  });
}

/** Persist a run into Supabase so history survives restarts. */
export async function persistExecution(room, entry) {
  if (!admin) return;
  await ensureRoomRow(room);
  if (!room.supabaseRoomId) return;
  await admin.from('execution_logs').insert({
    room_id: room.supabaseRoomId,
    user_id: entry.userId || null,
    language: entry.language,
    source_code: String(entry.source || '').slice(0, config.limits.maxRoomBytes),
    stdin: String(entry.stdin || '').slice(0, 64_000),
    output: String(entry.stdout || '').slice(0, 128_000),
    stderr: String(entry.stderr || '').slice(0, 128_000),
    exit_code: entry.exitCode ?? null,
    execution_time_ms: entry.timeMs ?? null,
    memory_kb: entry.memoryKb ?? null,
    engine: entry.engine || 'local',
  });
}

/** Convert the durable SQL row into the shared five-dimension rubric shape. */
export function evaluationFromPersistedRow(row) {
  if (!row) return null;
  const updatedAt = row.updated_at ? Date.parse(row.updated_at) : undefined;
  return normalizeEvaluation({
    technicalScore: row.technical_score,
    communicationScore: row.communication_score,
    problemSolvingScore: row.problem_solving_score,
    codeQualityScore: row.code_quality_score,
    collaborationScore: row.collaboration_score,
    privateNotes: row.private_notes,
    rubric: row.rubric,
    signals: row.signals,
    summary: row.summary,
    recommendation: row.recommendation,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : undefined,
    updatedBy: row.interviewer_id || null,
  });
}

/** Load a persisted room, including its private rubric for server projection. */
export async function loadPersistedRoom(code) {
  if (!admin) return null;
  const { data: room, error } = await admin
    .from('interview_rooms')
    .select('*, room_files(*)')
    .eq('room_code', String(code).toUpperCase())
    .maybeSingle();
  if (error || !room) return null;

  const { data: evaluation } = await admin
    .from('interview_evaluations')
    .select('*')
    .eq('room_id', room.id)
    .maybeSingle();
  return { ...room, evaluation: evaluationFromPersistedRow(evaluation) };
}

export { opKey };
