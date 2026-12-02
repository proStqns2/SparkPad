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
import { MeshManager, loadIceServers } from '@/lib/webrtc';
import { getSandboxFallback } from '@/lib/sandboxRoom';
import { PeerCollab, makeAuthorId } from '@/lib/peerCollab';
import { PROTOCOL_VERSION } from 'sparkpad-shared/events';

const RECONNECT_HINT = 'Reconnecting to the interview engine…';

/** Inert client used before the socket delivers the first snapshot. */
function makeIdleCollab(fileId) {
  const client = new CollabClient({ clientId: `idle-${fileId}`, send: () => {} });
  return client;
}

export function useRoomSession({ roomCode, token, role, displayName, userId, initialLanguage, onToast }) {
  const socketRef = useRef(null);
  const signalingRef = useRef(null);
  const collabsRef = useRef(new Map());
  const meshRef = useRef(null);
  // Synchronous guard for the calls-only fallback; see enterCallsOnly.
  const callsStartingRef = useRef(false);
  // Peer-to-peer collaboration used when there is no engine to be authoritative.
  const peerCollabRef = useRef(null);
  const peerCollabIdRef = useRef(null);
  const myIdRef = useRef(null);
  const fileIdRef = useRef(null);
  const currentFileRef = useRef(null);
  const toastRef = useRef(onToast);
  toastRef.current = onToast;

  const [status, setStatus] = useState('connecting'); // connecting|connected|reconnecting|offline|error
  const [sandboxMode, setSandboxMode] = useState(false);
  // 'off' | 'connecting' | 'connected' | 'error' | 'unavailable' | 'closed'
  // Non-'off' means Supabase Realtime is carrying call signalling because the
  // Socket.io engine could not be reached.
  const [signalingMode, setSignalingMode] = useState('off');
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
  // Whether the deployment can relay media, learned from /api/ice-servers.
  const [relayAvailable, setRelayAvailable] = useState(null);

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
    (reason, toastTitle = 'Running in local sandbox') => {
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
      // Seed the peer-collaboration documents so an edit can be stamped and
      // sent as soon as someone else is present.
      const engine = peerCollabRef.current;
      if (engine) {
        for (const file of fallback.files) {
          engine.registerFile(file.id, file.content, { name: file.name, language: file.language });
        }
      }
      pushToast(
        'warning',
        toastTitle,
        reason || 'The realtime engine is unreachable, so edits stay in this browser.',
      );
    },
    [roomCode, role, displayName, initialLanguage, pushToast],
  );

  // ── Calls-only fallback (no engine, but Supabase Realtime is reachable) ───
  // The editor stays local (there is no room state to sync), but a signalling
  // channel does exist, so the interview call can actually connect. Treat this
  // as a first-class mode rather than a broken sandbox: peers are real.
  const enterCallsOnly = useCallback(
    async (reason) => {
      // Both the capability probe and socket.io's own failure can land here
      // within a second of each other, and this function awaits a dynamic
      // import before it can assign the ref — so the guard has to be set
      // synchronously, before the first await. Two transports would publish
      // two presence entries: one person, two tiles, two peer connections.
      if (signalingRef.current || callsStartingRef.current) return;
      callsStartingRef.current = true;
      enterSandbox(reason, 'Peer-to-peer room');
      setSignalingMode('connecting');
      const { RealtimeSignaling } = await import('@/lib/realtimeSignaling');
      const transport = new RealtimeSignaling({
        roomCode,
        token,
        role,
        name: displayName,
        onStatus: (state, detail) => {
          if (state === 'connected') setSignalingMode('connected');
          else if (state === 'reconnecting') setSignalingMode('connecting');
          else if (state === 'error') setSignalingMode('error');
          else if (state === 'unavailable') setSignalingMode('unavailable');
          else if (state === 'closed') setSignalingMode('closed');
          if (state === 'error') pushToast('warning', 'Call relay unavailable', detail?.message);
        },
      });
      signalingRef.current = transport;

      const mesh = new MeshManager({
        localId: transport.id,
        localRole: role,
        sendSignal: (event, payload) => transport.emit(event, payload),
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
      meshRef.current = mesh;
      setMySocketId(transport.id);

      // Every signalling event goes through the same MeshManager entry point
      // the engine transport uses, so negotiation behaves identically.
      for (const event of [
        'webrtc:offer',
        'webrtc:answer',
        'webrtc:ice',
        'webrtc:renegotiate',
        'webrtc:hangup',
        'webrtc:state',
      ]) {
        transport.on(event, (payload) => mesh.handleSignal(event, payload));
      }

      const trackParticipant = (participant) => {
        if (!participant?.socketId) return;
        setPresence((prev) => {
          if (prev.some((p) => p.socketId === participant.socketId)) {
            return prev.map((p) =>
              p.socketId === participant.socketId ? { ...p, ...participant } : p,
            );
          }
          return [...prev, participant];
        });
      };

      transport.on('presence:sync', ({ participants }) => {
        setPresence(participants);
        // Re-sync the mesh to whoever is actually here.
        const roles = {};
        for (const p of participants) roles[p.socketId] = p.role;
        mesh.syncPeers(participants.map((p) => p.socketId), roles);

        const ids = participants.map((p) => p.socketId).filter((id) => id && id !== transport.id);
        const engine = peerCollabRef.current;
        if (engine) {
          engine.setPeers(ids);
          if (ids.length && !engine.snapshotRequested) {
            engine.snapshotRequested = true;
            // Ask for the room document once someone is here to answer.
            engine.requestSnapshot();
          }
        }
      });
      transport.on('presence:joined', ({ participant }) => trackParticipant(participant));
      transport.on('presence:left', ({ socketId, name }) => {
        setPresence((prev) => prev.filter((p) => p.socketId !== socketId));
        if (name) pushToast('info', `${name} left`, undefined);
      });

      // ── Shared editor without a server ──────────────────────────────────
      // The engine normally owns the document. There is no engine here, so the
      // browsers agree among themselves: every edit goes out as stamped line
      // patches on the same channel that carries the call.
      const authorId = peerCollabIdRef.current || makeAuthorId(role);
      peerCollabIdRef.current = authorId;
      const collab = new PeerCollab({
        authorId,
        role,
        send: (event, payload) => transport.emit(event, payload),
        onRemoteDoc: (content, fileId) => {
          // The peer engine already merged, so its answer is authoritative for
          // both sides. Rebasing the local OT client keeps `getContent()` in
          // agreement with what the editor will show.
          const client = collabsRef.current.get(fileId);
          if (client) client.resync(content, client.revision ?? 0);
          currentFileRef.current = content;
          // Always publish, even for a background file: the editor swaps to it
          // later and must not read a stale snapshot.
          setFiles((prev) => prev.map((file) => (file.id === fileId ? { ...file, content } : file)));
          // Publish when it is the file the editor is showing — and also when
          // the editor has not settled on a file yet, because that is exactly
          // the moment the first patch arrives. Dropping it there left the
          // editor showing the template while the peer's text was already in
          // `files`, which looks like live editing not working at all.
          if (!fileIdRef.current || fileId === fileIdRef.current) {
            window.dispatchEvent(
              new CustomEvent('sparkpad:remote-doc', { detail: { fileId, doc: content } }),
            );
          }
        },
      });
      peerCollabRef.current = collab;

      transport.on('sparkpad:patch', (payload) => collab.handlePatch(payload));
      transport.on('sparkpad:chat', (message) => {
        if (!message?.body) return;
        setChat((prev) =>
          prev.some((existing) => existing.id === message.id) ? prev : [...prev, message].slice(-300),
        );
      });
      transport.on('sparkpad:snapshot', (payload) => {
        if (payload?.request) collab.handleSnapshotRequest(payload);
        else collab.handleSnapshot(payload);
      });

      const result = await transport.connect();
      if (!result.configured) {
        // Nothing to fall back to (no Supabase project). Leave the flag clear
        // so a later attempt — after env is fixed and the page reloaded — can
        // try again; the mode stays 'unavailable' for the current render.
        callsStartingRef.current = false;
        setSignalingMode('unavailable');
      }
    },
    [enterSandbox, roomCode, token, role, displayName, pushToast],
  );

  // ── Socket wiring ─────────────────────────────────────────────────────────
  useEffect(() => {
    // No token means no engine handshake. This happens on a static deploy
    // (e.g. Vercel) where the Socket.io engine is not running, or when a room
    // link is opened cold in a browser that has never joined it. Degrade to the
    // local sandbox instead of leaving a blank workspace.
    if (roomCode && !token) {
      // No engine handshake possible, but calls can still be negotiated over
      // Supabase Realtime. Editing stays local; the call is real.
      enterCallsOnly(
        'No realtime engine is reachable from this deployment, so the room runs peer-to-peer: the call, the code and the chat reach the other participant over Supabase Realtime.',
      );
      // The transport outlives this render but must not outlive the room page.
      return () => {
        signalingRef.current?.disconnect?.();
        signalingRef.current = null;
      };
    }
    if (!roomCode || !token) return undefined;

    let disposed = false;

    // A closed tab never sends a polite goodbye, so the other side waits for
    // the socket's own timeout and the Realtime presence TTL. Announcing the
    // exit on pagehide removes the peer immediately; `sendBeacon` keeps the
    // request alive while the page is being torn down.
    const announceExit = () => {
      // Only the Socket.io tier has a server-side participant list to clean up.
      // A Realtime channel untracks itself when the page goes away, and posting
      // a beacon there would just be a request nobody needs.
      if (!socketRef.current) return;
      const socketId = socketRef.current.id;
      if (!socketId) return;
      try {
        if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
          // `sendBeacon` cannot set an Authorization header, so the token rides
          // in the body — the server accepts either channel. A `Blob` (rather
          // than a string) is what keeps the browser from sending it as
          // `text/plain`, which would leave the body unparsed and the request
          // unauthorized: exactly the case this is meant to fix.
          navigator.sendBeacon(
            `${SOCKET_URL}/api/rooms/${roomCode}/leave`,
            new Blob([JSON.stringify({ socketId, token })], { type: 'application/json' }),
          );
        }
      } catch {
        /* best effort: the presence TTL is the safety net */
      }
    };
    window.addEventListener('pagehide', announceExit);

    // Resolve STUN/TURN before the first peer connection is built: a connection
    // created with the wrong server list would have to be torn down and rebuilt
    // to pick up a relay added mid-session.
    loadIceServers().then((diagnostics) => {
      if (disposed) return;
      setRelayAvailable(diagnostics.relay);
    });

    // Ask the deployment what it can signal with before opening a socket. A
    // Next-only build answers `signaling: 'supabase'`, and waiting a minute for
    // socket.io to give up would look like a broken call.
    api
      .capabilities()
      .then((caps) => {
        if (disposed || !caps) return;
        if (caps.signaling === 'supabase' && !signalingRef.current) {
          enterCallsOnly(
            'This deployment has no realtime engine, so the room runs peer-to-peer over Supabase Realtime: call, code and chat reach the other participant.',
          );
        }
      })
      .catch(() => {
        // No /api/capabilities (static export). Fall through to socket.io and
        // let its own failure path decide.
      });

    const socket = io(SOCKET_URL || window.location.origin, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      auth: { token, protocolVersion: PROTOCOL_VERSION },
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 600,
      reconnectionDelayMax: 6000,
      timeout: 12_000,
    });
    socketRef.current = socket;
    let protocolMismatch = false;

    socket.on('room:protocol', ({ compatible, negotiatedVersion, serverVersion } = {}) => {
      if (compatible === false || !negotiatedVersion) {
        protocolMismatch = true;
        setStatus('error');
        pushToast(
          'error',
          'Realtime protocol mismatch',
          `This client cannot safely join server protocol ${serverVersion ?? 'unknown'}. Refresh the app or update the server.`,
        );
        socket.disconnect();
      }
    });
    socket.on('connect_error', (error) => {
      if (error?.message !== 'unsupported_protocol') return;
      protocolMismatch = true;
      setStatus('error');
      const minimum = error?.data?.minSupportedProtocol;
      pushToast(
        'error',
        'Realtime protocol mismatch',
        minimum ? `The server requires protocol ${minimum} or newer. Refresh the app and try again.` : 'Refresh the app and try again.',
      );
      socket.disconnect();
    });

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
          existing.send = (op, baseRevision, sid) =>
            socket.emit('code:op', { fileId: file.id, op, baseRevision, sid });
        } else {
          const collab = new CollabClient({
            initialDoc: file.content,
            revision: file.revision ?? 0,
            clientId: `c_${Math.random().toString(36).slice(2, 8)}`,
            send: (op, baseRevision, sid) => socket.emit('code:op', { fileId: file.id, op, baseRevision, sid }),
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
      if (protocolMismatch) {
        setStatus('error');
        return;
      }
      setStatus(reason === 'io client disconnect' ? 'offline' : 'reconnecting');
      if (reason !== 'io client disconnect') pushToast('warning', 'Connection lost', RECONNECT_HINT);
    });

    socket.io.on('reconnect_attempt', () => setStatus('reconnecting'));
    socket.io.on('reconnect_failed', () =>
      enterCallsOnly('Lost the interview engine. The editor is local, but the call is still connected through Supabase Realtime.'),
    );

    socket.on('connect_error', (error) => {
      if (error?.message === 'unsupported_protocol') return;
      const message = error?.message || 'connect_error';
      setStatus('error');
      if (/unauthorized/i.test(message)) {
        pushToast('error', 'Session expired', 'Your room token expired. Reload to rejoin the interview.');
      } else if (/xhr|websocket|timeout|network/i.test(message)) {
        // Transient — socket.io will keep retrying.
        setStatus('reconnecting');
      } else {
        enterCallsOnly(`The interview engine rejected the connection (${message}). The editor is local, but the call connects through Supabase Realtime.`);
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
    socket.on('code:op', ({ fileId, op, revision, sid }) => {
      const collab = collabsRef.current.get(fileId);
      if (!collab) return;
      // Socket.IO JSON serializes array entries but drops custom array
      // properties, so the stable OT tie-break travels alongside the op.
      if (Array.isArray(op) && typeof sid === 'string') op.sid = sid;
      const before = collab.doc;
      const after = collab.receiveRemote(op, revision);
      if (fileId === fileIdRef.current && after !== before) {
        currentFileRef.current = after;
        window.dispatchEvent(new CustomEvent('sparkpad:remote-doc', { detail: { fileId, doc: after } }));
      }
    });

    socket.on('code:ack', ({ fileId, revision, sid }) => {
      const collab = collabsRef.current.get(fileId);
      if (!collab) return;
      collab.receiveAck({ revision, sid });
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
          send: (op, baseRevision, sid) => socket.emit('code:op', { fileId: file.id, op, baseRevision, sid }),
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
    socket.on('problem:pushed', ({ problem: next, revision, file }) => {
      setProblem(next);
      if (file) {
        setFiles((previous) =>
          previous.map((existing) => (existing.id === file.id ? { ...existing, ...file } : existing)),
        );
      }
      if (revision != null) {
        // The file content arrives through code:op and the file snapshot carries
        // the new language/extension metadata for Monaco's model.
        window.dispatchEvent(new CustomEvent('sparkpad:problem-pushed', { detail: { problem: next, file } }));
      }
      pushToast('info', 'Problem pushed', next?.title);
    });
    socket.on('hint:revealed', ({ problemId, index, hint, revealedHintIndices }) => {
      setProblem((current) => {
        if (!current || current.id !== problemId) return current;
        const revealedHints = [...(current.revealedHints || [])];
        if (!revealedHints.some((entry) => entry.index === index)) revealedHints.push({ index, hint });
        revealedHints.sort((a, b) => a.index - b.index);
        return {
          ...current,
          revealedHints,
          revealedHintIndices: revealedHintIndices || revealedHints.map((entry) => entry.index),
        };
      });
    });
    socket.on('scratchpad:update', ({ content }) => setScratchpad(content));
    socket.on('evaluation:ack', ({ evaluation: next }) => setEvaluation(next));
    socket.on('room:ended', ({ by }) => {
      pushToast('warning', 'Interview ended', `${by || 'The interviewer'} ended this session.`);
      setRoom((prev) => ({ ...prev, status: 'completed' }));
    });
    socket.on('room:locked', ({ locked }) => setRoom((prev) => ({ ...prev, locked })));
    socket.on('permission:changed', ({ candidateCanEdit }) => {
      setRoom((prev) => ({ ...prev, candidateCanEdit }));
    });
    socket.on('stage:changed', ({ sectionId }) => {
      setRoom((prev) => ({ ...prev, currentStageId: sectionId }));
    });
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
      disposed = true;
      window.removeEventListener('pagehide', announceExit);
      clearInterval(probe);
      meshRef.current?.destroy();
      peerCollabRef.current?.destroy();
      peerCollabRef.current = null;
      signalingRef.current?.disconnect?.();
      signalingRef.current = null;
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
        // With no engine, the peers are the authority: send the stamped patch.
        peerCollabRef.current?.applyLocal(fileId, result.doc);
        return true;
      },

      /** Caret / selection sharing (payload is tiny; Monaco throttles the calls). */
      sendCursor: (payload) => socketRef.current?.emit('cursor:update', payload),

      sendMediaState: (payload) => {
        socketRef.current?.emit('presence:media', payload);
        // In calls-only mode presence metadata is the only way the other side
        // learns our mic/camera state.
        signalingRef.current?.updatePresence?.(payload);
      },

      createFile: (name, language) => socketRef.current?.emit('file:create', { name, language }),
      renameFile: (fileId, name) => socketRef.current?.emit('file:rename', { fileId, name }),
      deleteFile: (fileId) => socketRef.current?.emit('file:delete', { fileId }),
      activateFile: (fileId) => setActiveFile(fileId),

      sendChat: (body) => {
        const text = String(body || '').trim();
        if (!text) return;
        if (socketRef.current) {
          socketRef.current.emit('chat:send', { body: text });
          return;
        }
        // No engine: the message is its own delivery, sent to everyone on the
        // room channel and appended locally.
        const message = {
          id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: displayName,
          role,
          body: text,
          at: new Date().toISOString(),
        };
        signalingRef.current?.emit('sparkpad:chat', message);
        setChat((prev) => [...prev, message].slice(-300));
      },
      sendTyping: () => socketRef.current?.emit('chat:typing', {}),

      drawStroke: (stroke) => socketRef.current?.emit('whiteboard:stroke', { stroke }),
      clearWhiteboard: () => socketRef.current?.emit('whiteboard:clear'),
      undoStroke: () => socketRef.current?.emit('whiteboard:undo'),

      pushProblem: (problemId, language) =>
        socketRef.current?.emit('problem:push', { problemId, language }),
      sendHint: (problemId, index) => socketRef.current?.emit('hint:send', { problemId, index }),
      controlTimer: (action, seconds) => socketRef.current?.emit('timer:control', { action, seconds }),
      requestTimer: () => socketRef.current?.emit('timer:request'),
      updateScratchpad: (content) => socketRef.current?.emit('scratchpad:update', { content }),
      updateEvaluation: (patch) => socketRef.current?.emit('evaluation:update', patch),
      setCandidateCanEdit: (candidateCanEdit) =>
        socketRef.current?.emit('permission:set', { candidateCanEdit: Boolean(candidateCanEdit) }),

      /** WebRTC plumbing. */
      attachLocalStream: (stream) => {
        meshRef.current?.setLocalStream(stream);
        // Bring up sessions with everyone currently present.
        const selfId = meshRef.current?.localId;
        const ids = presence.map((p) => p.socketId).filter((id) => id && id !== selfId);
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
    [presence, getContent, setActiveFile, displayName, role],
  );

  return {
    status,
    sandboxMode,
    signalingMode,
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
    relayAvailable,
    api: apiSurface,
    collabs: collabsRef,
    getContent,
  };
}

export default useRoomSession;
