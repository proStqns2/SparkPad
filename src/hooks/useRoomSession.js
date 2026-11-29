'use client';

// ─────────────────────────────────────────────────────────────────────────────
// useRoomSession — the single connection to the SparkPad engine for a room.
//
// Owns: socket lifecycle + reconnect, per-file OT clients, presence, chat,
// whiteboard, timer, interviewer-only state, and WebRTC signalling plumbing.
// Components subscribe to the returned state; they never touch the socket.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { SOCKET_URL, api, clientIceServers } from '@/lib/api';
import { CollabClient } from '@/lib/collabClient';
import { MeshManager } from '@/lib/webrtc';
import { getSandboxFallback } from '@/lib/sandboxRoom';

const RECONNECT_HINT = 'Reconnecting to the interview engine…';

/** Inert client used before the socket delivers the first snapshot. */
function makeIdleCollab(fileId) {
  const client = new CollabClient({ clientId: `idle-${fileId}`, send: () => {} });
  return client;
}

export function useRoomSession({ roomCode, token, role, displayName, userId, initialLanguage, onToast }) {
  const socketRef = useRef(null);
  const collabsRef = useRef(new Map());
  const meshRef = useRef(null);
  const fileIdRef = useRef(null);
  const currentFileRef = useRef(null);
  const toastRef = useRef(onToast);
  toastRef.current = onToast;

  const [status, setStatus] = useState('connecting'); // connecting|connected|reconnecting|offline|error
  const [sandboxMode, setSandboxMode] = useState(false);
  const [room, setRoom] = useState(null);
  const [files, setFiles] = useState([]);
  const [activeFileId, setActiveFileId] = useState(null);
  const [presence, setPresence] = useState([]);
  const [cursors, setCursors] = useState({});
  const [chat, setChat] = useState([]);
  const [typing, setTyping] = useState(null);
  const [strokes, setStrokes] = useState([]);
  const [timer, setTimer] = useState(null);
  const [problem, setProblem] = useState(null);
  const [scratchpad, setScratchpad] = useState('');
  const [evaluation, setEvaluation] = useState(null);
  const [runs, setRuns] = useState([]);
  const [peerStates, setPeerStates] = useState({});
  const [remoteStreams, setRemoteStreams] = useState({});
  const [latency, setLatency] = useState({ rtt: null, quality: 'unknown' });
  const [mySocketId, setMySocketId] = useState(null);
  const [iceServers, setIceServers] = useState(clientIceServers());

  const pushToast = useCallback((kind, title, description) => {
    toastRef.current?.({ kind, title, description });
  }, []);

  // ── File content access ───────────────────────────────────────────────────
  const getCollab = useCallback((fileId) => {
    if (!fileId) return null;
    let collab = collabsRef.current.get(fileId);
    if (!collab) {
      collab = makeIdleCollab(fileId);
      collabsRef.current.set(fileId, collab);
    }
    return collab;
  }, []);

  const getContent = useCallback(
    (fileId = fileIdRef.current) => getCollab(fileId)?.doc ?? '',
    [getCollab],
  );

  const setActiveFile = useCallback((fileId) => {
    fileIdRef.current = fileId;
    setActiveFileId(fileId);
    const collab = collabsRef.current.get(fileId);
    currentFileRef.current = collab ? collab.doc : '';
    socketRef.current?.emit('file:activate', { fileId });
  }, []);

  // ── Sandbox fallback (engine unreachable) ────────────────────────────────
  const enterSandbox = useCallback(
    (reason) => {
      const fallback = getSandboxFallback({ ...(initialLanguage ? { language: initialLanguage } : {}) });
      setSandboxMode(true);
      setStatus('offline');
      setRoom({
        code: roomCode,
        title: 'Local sandbox',
        status: 'active',
        role,
        hostName: displayName,
        offline: true,
      });
      setFiles(fallback.files.map(({ id, name, language }) => ({ id, name, language })));
      setActiveFileId(fallback.files[0].id);
      fileIdRef.current = fallback.files[0].id;
      for (const file of fallback.files) {
        const collab = new CollabClient({ initialDoc: file.content, clientId: `local-${file.id}` });
        collabsRef.current.set(file.id, collab);
      }
      currentFileRef.current = fallback.files[0].content;
      pushToast(
        'warning',
        'Running in local sandbox',
        reason || 'The realtime engine is unreachable, so edits stay in this browser.',
      );
    },
    [roomCode, role, displayName, initialLanguage, pushToast],
  );

  // ── Socket wiring ─────────────────────────────────────────────────────────
  useEffect(() => {
    // No token means no engine handshake. This happens on a static deploy
    // (e.g. Vercel) where the Socket.io engine is not running, or when a room
    // link is opened cold in a browser that has never joined it. Degrade to the
    // local sandbox instead of leaving a blank workspace.
    if (roomCode && !token) {
      enterSandbox(
        'No realtime engine is reachable, so this room is running in single-user sandbox mode. Edits and executions stay in this browser.',
      );
      return undefined;
    }
    if (!roomCode || !token) return undefined;

    const socket = io(SOCKET_URL || window.location.origin, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      auth: { token },
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 600,
      reconnectionDelayMax: 6000,
      timeout: 12_000,
    });
    socketRef.current = socket;

    const applySnapshot = (state) => {
      if (!state) return;
      setRoom((prev) => ({ ...(prev || {}), ...state }));
      setProblem(state.problem || null);
      setChat(state.chat || []);
      setStrokes(state.strokes || []);
      setTimer(state.timer || null);
      setPresence(state.presence || []);
      if (typeof state.scratchpad === 'string') setScratchpad(state.scratchpad);
      if (state.evaluation) setEvaluation(state.evaluation);
      if (Array.isArray(state.files)) setFiles(state.files);

      // (Re)build a collab client per file from the authoritative snapshot.
      for (const file of state.files || []) {
        const existing = collabsRef.current.get(file.id);
        if (existing) {
          existing.resync(file.content, file.revision ?? 0);
          // Keep the same transport hook but point it at the new file.
          existing.send = (op, baseRevision) =>
            socket.emit('code:op', { fileId: file.id, op, baseRevision });
        } else {
          const collab = new CollabClient({
            initialDoc: file.content,
            revision: file.revision ?? 0,
            clientId: `c_${Math.random().toString(36).slice(2, 8)}`,
            send: (op, baseRevision) => socket.emit('code:op', { fileId: file.id, op, baseRevision }),
          });
          collabsRef.current.set(file.id, collab);
        }
      }
      // Drop clients for files that no longer exist.
      const validIds = new Set((state.files || []).map((f) => f.id));
      for (const id of [...collabsRef.current.keys()]) {
        if (!validIds.has(id)) collabsRef.current.delete(id);
      }

      const nextActive = state.activeFileId || state.files?.[0]?.id || null;
      if (nextActive && nextActive !== fileIdRef.current) {
        fileIdRef.current = nextActive;
        setActiveFileId(nextActive);
      }
      const activeCollab = collabsRef.current.get(nextActive);
      currentFileRef.current = activeCollab ? activeCollab.doc : '';
      setMySocketId(state.yourSocketId || socket.id || null);
    };

    meshRef.current = new MeshManager({
      localId: socket.id,
      localRole: role,
      sendSignal: (event, payload) => socket.emit(event, payload),
      onPeerState: (peerId, state) => {
        setPeerStates((prev) => ({ ...prev, [peerId]: state }));
        if (state.remoteStream) {
          setRemoteStreams((prev) => ({ ...prev, [peerId]: state.remoteStream }));
        }
      },
      onPeerStream: (peerId, stream) => {
        setRemoteStreams((prev) => ({ ...prev, [peerId]: stream }));
      },
      onPeerClosed: (peerId) => {
        setPeerStates((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
        setRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
      },
    });

    socket.on('connect', () => {
      setStatus('connected');
      setMySocketId(socket.id);
      if (meshRef.current) meshRef.current.localId = socket.id;
    });

    socket.on('disconnect', (reason) => {
      setStatus(reason === 'io client disconnect' ? 'offline' : 'reconnecting');
      if (reason !== 'io client disconnect') pushToast('warning', 'Connection lost', RECONNECT_HINT);
    });

    socket.io.on('reconnect_attempt', () => setStatus('reconnecting'));
    socket.io.on('reconnect_failed', () => enterSandbox('Could not reconnect to the interview engine.'));

    socket.on('connect_error', (error) => {
      const message = error?.message || 'connect_error';
      setStatus('error');
      if (/unauthorized/i.test(message)) {
        pushToast('error', 'Session expired', 'Your room token expired. Reload to rejoin the interview.');
      } else if (/xhr|websocket|timeout|network/i.test(message)) {
        // Transient — socket.io will keep retrying.
        setStatus('reconnecting');
      } else {
        enterSandbox(message);
      }
    });

    socket.on('room:state', ({ state }) => {
      applySnapshot(state);
      setStatus('connected');
    });

    socket.on('room:missing', () => {
      pushToast('error', 'Room not found', 'That room code is not live. Ask the interviewer for a new link.');
      setStatus('error');
    });

    // ── Collaborative editing ────────────────────────────────────────────────
    socket.on('code:op', ({ fileId, op, revision }) => {
      const collab = collabsRef.current.get(fileId);
      if (!collab) return;
      const before = collab.doc;
      const after = collab.receiveRemote(op, revision);
      if (fileId === fileIdRef.current && after !== before) {
        currentFileRef.current = after;
        window.dispatchEvent(new CustomEvent('sparkpad:remote-doc', { detail: { fileId, doc: after } }));
      }
    });

    socket.on('code:ack', ({ fileId, revision }) => {
      const collab = collabsRef.current.get(fileId);
      if (!collab) return;
      collab.receiveAck({ revision });
      if (fileId === fileIdRef.current) currentFileRef.current = collab.doc;
    });

    socket.on('code:resync', ({ fileId, content, revision, reason }) => {
      const collab = collabsRef.current.get(fileId);
      if (!collab) return;
      collab.resync(content, revision);
      if (fileId === fileIdRef.current) {
        currentFileRef.current = content;
        window.dispatchEvent(new CustomEvent('sparkpad:remote-doc', { detail: { fileId, doc: content, resync: true } }));
      }
      if (reason && reason !== 'invalid-op') {
        pushToast('info', 'Workspace resynced', 'Your view was out of date and has been refreshed.');
      }
    });

    // ── Presence & cursors ──────────────────────────────────────────────────
    socket.on('presence:joined', ({ participant }) => {
      if (!participant) return;
      setPresence((prev) => {
        if (prev.some((p) => p.socketId === participant.socketId)) return prev;
        return [...prev, participant];
      });
    });

    socket.on('presence:left', ({ socketId, name }) => {
      setPresence((prev) => prev.filter((p) => p.socketId !== socketId));
      setCursors((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
      if (name) pushToast('info', `${name} left`, undefined);
    });

    socket.on('presence:media', ({ socketId, micOn, cameraOn, sharing }) => {
      setPresence((prev) =>
        prev.map((p) => (p.socketId === socketId ? { ...p, micOn, cameraOn, sharing } : p)),
      );
    });

    socket.on('cursor:update', (payload) => {
      setCursors((prev) => ({ ...prev, [payload.socketId]: payload }));
    });

    // ── Files ───────────────────────────────────────────────────────────────
    socket.on('file:created', ({ file, files: list }) => {
      if (file) {
        const collab = new CollabClient({
          initialDoc: file.content || '',
          revision: file.revision ?? 0,
          clientId: `c_${Math.random().toString(36).slice(2, 8)}`,
          send: (op, baseRevision) => socket.emit('code:op', { fileId: file.id, op, baseRevision }),
        });
        collabsRef.current.set(file.id, collab);
        setFiles(list || []);
        setActiveFile(file.id);
      }
    });

    socket.on('file:renamed', ({ files: list }) => setFiles(list || []));
    socket.on('file:deleted', ({ files: list, activeFileId: next }) => {
      setFiles(list || []);
      if (next) setActiveFile(next);
    });
    socket.on('file:activated', ({ fileId }) => {
      // Another participant switched tabs — only follow for the presenter role.
      void fileId;
    });

    // ── Chat ────────────────────────────────────────────────────────────────
    socket.on('chat:message', (message) => {
      setChat((prev) => [...prev, message].slice(-300));
    });
    socket.on('chat:typing', ({ name }) => {
      setTyping(name);
      setTimeout(() => setTyping((current) => (current === name ? null : current)), 2200);
    });

    // ── Whiteboard ──────────────────────────────────────────────────────────
    socket.on('whiteboard:stroke', ({ stroke }) => setStrokes((prev) => [...prev, stroke]));
    socket.on('whiteboard:removed', ({ strokeId }) =>
      setStrokes((prev) => prev.filter((s) => s.id !== strokeId)),
    );
    socket.on('whiteboard:clear', () => setStrokes([]));

    // ── Interview tools ─────────────────────────────────────────────────────
    socket.on('timer:state', ({ timer: next }) => setTimer(next));
    socket.on('problem:pushed', ({ problem: next, revision }) => {
      setProblem(next);
      if (revision != null) {
        // The file content arrives via code:op; keep the pane in sync.
        window.dispatchEvent(new CustomEvent('sparkpad:problem-pushed', { detail: { problem: next } }));
      }
      pushToast('info', 'Problem pushed', next?.title);
    });
    socket.on('scratchpad:update', ({ content }) => setScratchpad(content));
    socket.on('evaluation:ack', ({ evaluation: next }) => setEvaluation(next));
    socket.on('room:ended', ({ by }) => {
      pushToast('warning', 'Interview ended', `${by || 'The interviewer'} ended this session.`);
      setRoom((prev) => ({ ...prev, status: 'completed' }));
    });
    socket.on('room:locked', ({ locked }) => setRoom((prev) => ({ ...prev, locked })));
    socket.on('error:action', ({ message }) => pushToast('error', 'Action failed', message));

    // ── Execution results broadcast to both panes ───────────────────────────
    socket.on('execute:result', (payload) => {
      setRuns((prev) => [payload, ...prev].slice(0, 40));
    });

    // ── WebRTC signalling ───────────────────────────────────────────────────
    const signalEvents = ['webrtc:offer', 'webrtc:answer', 'webrtc:ice', 'webrtc:renegotiate', 'webrtc:hangup'];
    for (const event of signalEvents) {
      socket.on(event, (payload) => meshRef.current?.handleSignal(event, payload));
    }

    socket.on('webrtc:latency:ack', ({ id, serverTime }) => {
      if (!id) return;
      const rtt = Date.now() - id;
      setLatency((prev) => ({ ...prev, rtt: Math.max(1, Math.round(rtt)), quality: rtt < 80 ? 'good' : rtt < 200 ? 'fair' : 'poor' }));
      void serverTime;
    });

    // Probe the engine every 5s for a network RTT figure in the HUD.
    const probe = setInterval(() => {
      if (socket.connected) socket.emit('webrtc:latency', { id: Date.now() });
    }, 5000);

    // Fetch ICE config (TURN credentials) from the engine when available.
    api
      .health()
      .then((data) => {
        if (Array.isArray(data?.iceServers) && data.iceServers.length) setIceServers(data.iceServers);
      })
      .catch(() => {});

    return () => {
      clearInterval(probe);
      meshRef.current?.destroy();
      socket.removeAllListeners();
      socket.close();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, token]);

  // ── Imperative API used by components ─────────────────────────────────────
  const apiSurface = useMemo(
    () => ({
      /** Local edit from Monaco. */
      applyLocalChange: (nextDoc, fileId = fileIdRef.current) => {
        const collab = collabsRef.current.get(fileId);
        if (!collab) return false;
        const result = collab.applyLocal(nextDoc);
        if (fileId === fileIdRef.current) currentFileRef.current = result.doc;
        return true;
      },

      /** Caret / selection sharing (payload is tiny; Monaco throttles the calls). */
      sendCursor: (payload) => socketRef.current?.emit('cursor:update', payload),

      sendMediaState: (payload) => socketRef.current?.emit('presence:media', payload),

      createFile: (name, language) => socketRef.current?.emit('file:create', { name, language }),
      renameFile: (fileId, name) => socketRef.current?.emit('file:rename', { fileId, name }),
      deleteFile: (fileId) => socketRef.current?.emit('file:delete', { fileId }),
      activateFile: (fileId) => setActiveFile(fileId),

      sendChat: (body) => socketRef.current?.emit('chat:send', { body }),
      sendTyping: () => socketRef.current?.emit('chat:typing', {}),

      drawStroke: (stroke) => socketRef.current?.emit('whiteboard:stroke', { stroke }),
      clearWhiteboard: () => socketRef.current?.emit('whiteboard:clear'),
      undoStroke: () => socketRef.current?.emit('whiteboard:undo'),

      pushProblem: (problemId, language) =>
        socketRef.current?.emit('problem:push', { problemId, language }),
      controlTimer: (action, seconds) => socketRef.current?.emit('timer:control', { action, seconds }),
      requestTimer: () => socketRef.current?.emit('timer:request'),
      updateScratchpad: (content) => socketRef.current?.emit('scratchpad:update', { content }),
      updateEvaluation: (patch) => socketRef.current?.emit('evaluation:update', patch),

      /** WebRTC plumbing. */
      attachLocalStream: (stream) => {
        meshRef.current?.setLocalStream(stream);
        // Bring up sessions with everyone currently present.
        const ids = presence.map((p) => p.socketId).filter((id) => id && id !== socketRef.current?.id);
        meshRef.current?.syncPeers(ids, Object.fromEntries(presence.map((p) => [p.socketId, p.role])));
      },
      setScreenTrack: (track) => meshRef.current?.setScreenTrack(track),
      stopScreenShare: () => meshRef.current?.stopScreenShare(),
      setPeerMuted: (muted) => meshRef.current?.setMuted(muted),
      peers: () => meshRef.current,
      destroyPeers: () => meshRef.current?.destroy(),

      getContent,
      getFileId: () => fileIdRef.current,
    }),
    [presence, getContent, setActiveFile],
  );

  return {
    status,
    sandboxMode,
    room,
    files,
    activeFileId,
    presence,
    cursors,
    chat,
    typing,
    strokes,
    timer,
    problem,
    scratchpad,
    evaluation,
    runs,
    peerStates,
    remoteStreams,
    latency,
    mySocketId,
    iceServers,
    api: apiSurface,
    collabs: collabsRef,
    getContent,
  };
}

export default useRoomSession;
