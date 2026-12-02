'use client';

// ─────────────────────────────────────────────────────────────────────────────
// Interview workspace — the split-pane room.
//
//   header  ·  room code, participants, timer, theme, leave
//   left    ·  problem statement + candidate hints
//   centre  ·  collaborative IDE (files, Monaco, terminal)
//   right   ·  video call + chat  (or interviewer private rubric)
//
// Panes are resizable, remembered per browser, and collapse gracefully on
// smaller screens.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { motion } from '@/lib/motion';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Copy,
  Lock,
  MessageSquare,
  Mic,
  PenTool,
  Phone,
  ShieldCheck,
  Sparkles,
  StopCircle,
  AudioLines,
  Bot,
  Users,
  Wifi,
} from 'lucide-react';
import { CollaborativeIDE } from '@/components/CollaborativeIDE';
import { VideoCallPanel } from '@/components/VideoCallPanel';
import { Whiteboard } from '@/components/Whiteboard';
import { ProblemPane } from '@/components/interview/ProblemPane';
import { ChatPanel } from '@/components/interview/ChatPanel';
import { CountdownTimer } from '@/components/interview/CountdownTimer';
import { InterviewerPanel } from '@/components/interview/InterviewerPanel';
import { AiPanel } from '@/components/ai/AiPanel';
import { SpeechPanel } from '@/components/ai/SpeechPanel';
import { TangoIcon } from '@/components/ui/TangoIcon';
import { SparkLogo } from '@/components/ui/SparkLogo';
import { SparkThemeToggle } from '@/components/ui/SparkThemeToggle';
import { Avatar } from '@/components/ui/Avatar';
import { Tooltip } from '@/components/ui/Tooltip';
import { useResizable } from '@/hooks/useResizable';
import { useRoomSession } from '@/hooks/useRoomSession';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { api, storeToken } from '@/lib/api';
import { copyToClipboard, cn } from '@/lib/utils';
import { getLanguage } from 'sparkpad-shared/languages';

import { Suspense } from 'react';

/**
 * What to say at the bottom of the room, if anything.
 *
 * One line, chosen from the actual state rather than a pile of independent
 * conditions: the previous version rendered a "reconnecting" line underneath
 * the peer-to-peer line on a cold load (signalling had not started yet, which
 * is not the same as having dropped), and that read as a failure on a room that
 * was working.
 */
function roomBanner(signalingMode, sandboxMode) {
  return !sandboxMode
  ? null
  : signalingMode === 'connected'
    ? {
        tone: 'success',
        icon: 'phone',
        title: 'Peer-to-peer room.',
        body: 'No server holds the document, so the two browsers agree directly over Supabase Realtime: the call, the code you type and the chat reach the other participant. Hosted execution and the interviewer rubric stay in your browser.',
      }
    : signalingMode === 'unavailable'
      ? {
          tone: 'warn',
          icon: 'warn',
          title: 'This session is local.',
          body: 'The deployment has no realtime engine and no Supabase project, so nothing can be signalled — no call, no peer editing, no chat. The editor, AI and speech still work in this browser. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to connect two people.',
        }
      : signalingMode === 'connecting'
        ? {
            tone: 'warn',
            icon: 'phone',
            title: 'Connecting…',
            body: 'Opening the realtime channel. Your call and your edits reach the other participant as soon as it is up.',
          }
        : signalingMode === 'off'
          ? null
          : signalingMode === 'error' || signalingMode === 'closed'
            ? {
                tone: 'warn',
                icon: 'warn',
                title: 'Realtime channel is down.',
                body: 'The room could not rejoin its signalling channel after several attempts, so the other participant cannot see your edits. What you type is kept in this browser. If this persists, the deployment is missing the realtime policies (migration 0004) or the Supabase keys.',
              }
            : {
                tone: 'warn',
                icon: 'warn',
                title: 'Reconnecting…',
                body: 'The realtime connection dropped, so the other participant cannot see your edits until it comes back. What you type is kept in this browser in the meantime.',
              };
}

/**
 * The header pill. Unlike the banner this always shows something — a room with
 * no status at all is its own kind of confusing — but it never disagrees with
 * the banner about what is happening.
 */
function headerStatus(signalingMode, sandboxMode, socketStatus) {
  if (!sandboxMode) return socketStatus;
  if (signalingMode === 'connected') return 'calls live';
  if (signalingMode === 'connecting') return 'connecting';
  if (signalingMode === 'unavailable') return 'local only';
  if (signalingMode === 'off') return 'starting';
  return 'sandbox';
}

export default function RoomPage() {
  return (
    <Suspense fallback={<BootLoading roomCode="" />}>
      <RoomWorkspace />
    </Suspense>
  );
}

function RoomWorkspace() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { profile, user } = useAuth();

  const roomCode = String(params?.roomId || '').toUpperCase();
  const requestedRole = searchParams.get('role') === 'interviewer' ? 'interviewer' : 'candidate';

  const [session, setSession] = useState(null); // { token, role, name }
  const [bootError, setBootError] = useState('');
  const [booting, setBooting] = useState(true);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [rightTab, setRightTab] = useState('call'); // call | chat | interviewer
  const [mobilePane, setMobilePane] = useState('code');
  const [aiSeed, setAiSeed] = useState(null);
  const [lastAgentText, setLastAgentText] = useState('');

  const displayName = profile?.full_name || user?.email?.split('@')[0] || (requestedRole === 'interviewer' ? 'Interviewer' : 'Candidate');

  // ── Obtain a room token ───────────────────────────────────────────────────
  useEffect(() => {
    if (!roomCode) return;
    let cancelled = false;

    (async () => {
      setBooting(true);
      setBootError('');
      try {
        const data = await api.joinRoom(roomCode, {
          role: requestedRole,
          userId: user?.id || null,
          name: displayName,
        });
        if (cancelled) return;
        storeToken(data.token);
        setSession({ token: data.token, role: data.role, name: displayName });
      } catch (error) {
        if (cancelled) return;
        // A static deployment (Vercel) has no engine behind /api. Rather than
        // dead-ending on "Failed to fetch", open the room in local sandbox
        // mode: the IDE, problem pane, speech and AI tabs still work, and the
        // UI says exactly what is unavailable.
        const engineMissing =
          error.status === 404 ||
          !error.status || // network failure / no API route at all
          error.code === 'room_not_found';
        if (engineMissing) {
          setSession({ token: null, role: requestedRole, name: displayName, sandbox: true });
          setBooting(false);
          return;
        }
        setBootError(error.message || 'Could not join this room.');
        setBooting(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [roomCode, requestedRole, user?.id, displayName]);

  const toastBridge = useCallback((toastPayload) => {
    toast.push(toastPayload);
  }, [toast]);

  const room = useRoomSession({
    roomCode,
    token: session?.token,
    role: session?.role || requestedRole,
    displayName,
    userId: user?.id || null,
    initialLanguage: 'python',
    onToast: toastBridge,
  });

  const { api: roomApi, presence, files, activeFileId, getContent, status } = room;
  const role = session?.role || requestedRole;
  const candidateReadOnly = role === 'candidate' && room?.candidateCanEdit === false;

  // Boot finished once the socket handshake resolves.
  useEffect(() => {
    if (status === 'connected' || status === 'offline' || status === 'error') setBooting(false);
  }, [status]);

  // ── Layout state ──────────────────────────────────────────────────────────
  const leftPane = useResizable({ initial: 320, min: 220, max: 560, axis: 'x', storageKey: 'sparkpad:pane:left' });
  const rightPane = useResizable({ initial: 340, min: 240, max: 620, axis: 'x', direction: 'end', storageKey: 'sparkpad:pane:right' });

  // ── Editing pipeline ──────────────────────────────────────────────────────
  const handleEdit = useCallback(
    (nextDoc, fileId) => roomApi.applyLocalChange(nextDoc, fileId),
    [roomApi],
  );

  const handleCursor = useCallback(
    (payload) => roomApi.sendCursor({ ...payload, fileId: activeFileId }),
    [roomApi, activeFileId],
  );

  const handleChangeLanguage = useCallback(
    (fileId, language) => {
      // Rename to the canonical extension for the chosen language and let the
      // shared file:rename channel carry the new language to everyone.
      const file = files.find((f) => f.id === fileId);
      if (!file) return;
      const meta = getLanguage(language);
      const baseName = file.name.includes('.') ? file.name.replace(/\.[^.]+$/, '') : file.name;
      roomApi.renameFile(fileId, `${baseName}${meta.extension}`);
    },
    [files, roomApi],
  );

  // ── Media plumbing ────────────────────────────────────────────────────────
  // The session starts the mesh for every peer itself (`peers.syncPeers` runs
  // whenever presence or the local track list changes), so the panel only needs
  // to hand over the freshly acquired stream.
  const attachStream = useCallback((stream) => roomApi.attachLocalStream(stream), [roomApi]);

  const handleLeave = useCallback(() => {
    roomApi.destroyPeers?.();
    router.push('/dashboard');
  }, [roomApi, router]);

  const copyInvite = useCallback(async () => {
    const url = `${window.location.origin}/room/${roomCode}?role=candidate`;
    const ok = await copyToClipboard(url);
    toast[ok ? 'success' : 'error'](ok ? 'Invite link copied' : 'Copy failed', ok ? url : 'Copy it manually from the address bar.');
  }, [roomCode, toast]);

  const endInterview = useCallback(async () => {
    try {
      await api.endRoom(roomCode);
      toast.warning('Interview ended', 'The room is now marked complete.');
    } catch (error) {
      toast.error('Could not end the room', error.message);
    }
  }, [roomCode, toast]);

  const lockRoom = useCallback(async () => {
    try {
      await api.lockRoom(roomCode, true);
      toast.info('Room locked', 'New participants cannot join.');
    } catch (error) {
      toast.error('Could not lock the room', error.message);
    }
  }, [roomCode, toast]);

  const paneProps = useMemo(
    () => ({
      files,
      activeFileId,
      onSelectFile: roomApi.activateFile,
      onCursor: handleCursor,
      remoteCursors: room.cursors,
      mySocketId: room.mySocketId,
      presence,
      onEdit: handleEdit,
      getContent,
      onCreateFile: roomApi.createFile,
      onRenameFile: roomApi.renameFile,
      onDeleteFile: roomApi.deleteFile,
      onChangeLanguage: handleChangeLanguage,
      roomCode,
      token: session?.token,
      runs: room.runs,
      sandboxMode: room.sandboxMode,
      signalingMode: room.signalingMode,
      readOnly: candidateReadOnly,
    }),
    [files, activeFileId, roomApi, handleCursor, room.cursors, room.mySocketId, presence, handleEdit, getContent, handleChangeLanguage, roomCode, session?.token, room.runs, room.sandboxMode, room.signalingMode, candidateReadOnly],
  );

  // ── Boot states ───────────────────────────────────────────────────────────
  if (bootError) {
    return <BootError message={bootError} roomCode={roomCode} onBack={() => router.push('/dashboard')} onRetry={() => window.location.reload()} />;
  }

  if (booting && !session) {
    return <BootLoading roomCode={roomCode} />;
  }

  // Calls can be live over Supabase Realtime while the editor stays local.
  const callsLive = room.signalingMode === 'connected';
  // Three genuinely different situations, and the badge must not describe them
  // as one: a shared server document (`synced`), a document kept in agreement
  // between the two browsers over Realtime (`peer`), and a document that is not
  // leaving this tab at all (`offline`).
  // `off` means the page has not started connecting yet (first paint), which is
  // not the same as failed: showing "offline" there tells the user their typing
  // is going nowhere before the attempt has even been made.
  const signalingStarted =
    room.signalingMode === 'connecting' || room.signalingMode === 'connected';
  const syncState = room.sandboxMode
    ? callsLive
      ? 'peer'
      : signalingStarted
        ? 'pending'
        : 'offline'
    : status === 'connected'
      ? 'synced'
      : 'pending';

  const banner = roomBanner(room.signalingMode, room.sandboxMode);
  const headerState = headerStatus(room.signalingMode, room.sandboxMode, status);

  return (
    <div
      className="flex h-dvh flex-col overflow-hidden"
      style={{ '--rail-width': `${rightPane.size}px` }}
    >
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header className="relative z-20 flex h-14 shrink-0 items-center gap-2 border-b border-hairline/70 bg-[rgb(var(--bg-panel)/0.85)] px-2.5 backdrop-blur-xl">
        <button
          type="button"
          onClick={() => router.push('/dashboard')}
          className="rounded-lg p-1.5 text-muted transition hover:bg-white/5 hover:text-ink"
          aria-label="Back to dashboard"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="hidden items-center sm:flex">
          <SparkLogo size={26} withWordmark={false} />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-[12.5px] font-semibold text-ink">{room.room?.title || 'Interview room'}</h1>
            <span
              className={cn(
                'rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider',
                role === 'interviewer'
                  ? 'border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.12)] text-spark'
                  : 'border-hairline bg-[rgb(var(--bg-elevated))] text-muted',
              )}
            >
              {role}
            </span>
          </div>
          <button
            type="button"
            onClick={copyInvite}
            className="group flex items-center gap-1 font-mono text-[9.5px] text-muted transition hover:text-ink"
            title="Copy candidate invite link"
          >
            {roomCode}
            <Copy className="h-2.5 w-2.5 opacity-0 transition group-hover:opacity-100" />
          </button>
        </div>

        {/* presence stack */}
        <div className="ml-2 hidden items-center -space-x-1.5 sm:flex">
          {presence.slice(0, 5).map((person) => (
            <Avatar
              key={person.socketId}
              name={person.name}
              size={22}
              ring
              title={`${person.name} · ${person.role}`}
            />
          ))}
          {presence.length > 5 ? (
            <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[rgb(var(--bg-elevated))] text-[8px] text-muted ring-1 ring-[rgb(var(--bg-base))]">
              +{presence.length - 5}
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          {/* connection */}
          <Tooltip
            label={
              room.sandboxMode
                ? callsLive
                  ? 'Peer-to-peer room — your edits, chat and call reach the other browser'
                  : 'Local sandbox — engine unreachable'
                : status === 'connected'
                  ? 'Connected to the interview engine'
                  : 'Reconnecting…'
            }
          >
            <span
              className={cn(
                'hidden items-center gap-1 rounded border px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide md:inline-flex',
                status === 'connected' || callsLive
                  ? 'border-success/40 bg-success/10 text-success'
                  : status === 'reconnecting' || room.signalingMode === 'connecting'
                    ? 'border-amber/40 bg-amber/10 text-amber'
                    : 'border-hairline text-muted',
              )}
            >
              <Wifi className="h-2.5 w-2.5" />
              {headerState}
            </span>
          </Tooltip>

          <CountdownTimer timer={room.timer} role={role} onControl={roomApi.controlTimer} />

          <Tooltip label="Whiteboard">
            <button
              type="button"
              onClick={() => setWhiteboardOpen(true)}
              className="rounded-lg border border-hairline p-1.5 text-muted transition hover:border-[rgb(var(--accent)/0.4)] hover:text-ink"
              aria-label="Open whiteboard"
            >
              <PenTool className="h-3.5 w-3.5" />
            </button>
          </Tooltip>

          <div className="hidden md:block">
            <SparkThemeToggle compact />
          </div>

          {role === 'interviewer' ? (
            <div className="flex items-center gap-1">
              <Tooltip label="Lock room">
                <button
                  type="button"
                  onClick={lockRoom}
                  className="hidden rounded-lg border border-hairline p-1.5 text-muted transition hover:text-ink lg:block"
                  aria-label="Lock room"
                >
                  <Lock className="h-3.5 w-3.5" />
                </button>
              </Tooltip>
              <button
                type="button"
                onClick={endInterview}
                className="inline-flex items-center gap-1 rounded-lg border border-danger/40 bg-danger/10 px-2 py-1.5 text-[10.5px] font-semibold text-danger transition hover:bg-danger/20"
              >
                <StopCircle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">End</span>
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {/* mobile pane switch */}
      <div className="flex shrink-0 items-center gap-1 border-b border-hairline/60 bg-[rgb(var(--bg-base)/0.6)] px-2 py-1 lg:hidden">
        {[
          { id: 'problem', label: 'Problem' },
          { id: 'code', label: 'Code' },
          { id: 'call', label: 'Call' },
        ].map((pane) => (
          <button
            key={pane.id}
            type="button"
            onClick={() => setMobilePane(pane.id)}
            className={cn(
              'flex-1 rounded-md px-2 py-1 text-[10.5px] font-medium transition',
              mobilePane === pane.id ? 'bg-[rgb(var(--accent)/0.14)] text-spark' : 'text-muted',
            )}
          >
            {pane.label}
          </button>
        ))}
      </div>

      {/* ── Body ───────────────────────────────────────────────────────── */}
      <div className="relative flex min-h-0 flex-1">
        {/* LEFT: problem */}
        <aside
          className={cn(
            'min-h-0 shrink-0 border-r border-hairline/70 bg-[rgb(var(--bg-panel)/0.5)]',
            mobilePane === 'problem' ? 'flex w-full lg:w-auto' : 'hidden lg:flex',
          )}
        >
          <div className="hidden h-full lg:block" style={{ width: leftPane.size }}>
            <ProblemPane problem={room.problem} role={role} />
          </div>
          <div className="h-full w-full lg:hidden">
            <ProblemPane problem={room.problem} role={role} />
          </div>
        </aside>

        <div
          role="separator"
          tabIndex={0}
          onPointerDown={leftPane.onPointerDown}
          onKeyDown={leftPane.onKeyDown}
          onDoubleClick={leftPane.reset}
          aria-orientation="vertical"
          className="group hidden w-[5px] shrink-0 cursor-col-resize touch-none transition hover:bg-[rgb(var(--accent)/0.18)] lg:block"
          title="Drag to resize · double-click to reset"
        >
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-hairline/70 transition group-hover:bg-[rgb(var(--accent)/0.6)]" />
        </div>

        {/* CENTRE: IDE */}
        <main
          className={cn(
            'min-h-0 min-w-0 flex-1 border-r border-hairline/70',
            mobilePane === 'code' ? 'flex' : 'hidden lg:flex',
          )}
        >
          <CollaborativeIDE {...paneProps} syncState={syncState} />
        </main>

        <div
          role="separator"
          tabIndex={0}
          onPointerDown={rightPane.onPointerDown}
          onKeyDown={rightPane.onKeyDown}
          onDoubleClick={rightPane.reset}
          aria-orientation="vertical"
          className="group hidden w-[5px] shrink-0 cursor-col-resize touch-none transition hover:bg-[rgb(var(--accent)/0.18)] lg:block"
          title="Drag to resize · double-click to reset"
        >
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-hairline/70 transition group-hover:bg-[rgb(var(--accent)/0.6)]" />
        </div>

        {/* RIGHT: media / chat / AI / voice / rubric.
            Single instance: the pane width comes from a CSS variable so the
            desktop splitter can resize it while mobile stretches to 100%.
            Rendering two copies (one per breakpoint) would mount two video
            panels — two camera captures, two audio sinks, duplicated chat. */}
        <aside
          className={cn(
            'min-h-0 shrink-0 flex-col border-hairline/70 bg-[rgb(var(--bg-panel)/0.5)] lg:border-l',
            '[--rail-fit:100%] lg:[--rail-fit:var(--rail-width)]',
            mobilePane === 'call' ? 'flex w-full' : 'hidden lg:flex',
          )}
          style={{ width: 'var(--rail-fit, var(--rail-width))' }}
        >
          <RightRail
            tab={rightTab}
            onTab={setRightTab}
            role={role}
            room={room}
            roomApi={roomApi}
            identity={{ name: displayName, role }}
            attachStream={attachStream}
            onLeave={handleLeave}
            aiSeed={aiSeed}
            onConsumeSeed={() => setAiSeed(null)}
            onAgentAnswer={setLastAgentText}
            lastAgentText={lastAgentText}
          />
        </aside>

        {/* whiteboard overlay */}
        <Whiteboard
          open={whiteboardOpen}
          onClose={() => setWhiteboardOpen(false)}
          strokes={room.strokes}
          onStroke={(stroke) => roomApi.drawStroke(stroke)}
          onClear={() => roomApi.clearWhiteboard()}
          onUndo={() => roomApi.undoStroke()}
          identity={{ name: displayName }}
        />
      </div>

      {/* One banner, derived above: never two stacked, never an error state on
          a first paint that has not tried to connect yet. */}
      {banner ? (
        <div
          className={cn(
            'flex items-start gap-2 border-t px-3 py-1.5 text-[10px] leading-relaxed',
            banner.tone === 'success'
              ? 'border-success/30 bg-success/10 text-success'
              : 'border-amber/30 bg-amber/10 text-amber',
          )}
        >
          {banner.icon === 'phone' ? (
            <Phone className="h-3 w-3 shrink-0" />
          ) : (
            <AlertTriangle className="h-3 w-3 shrink-0" />
          )}
          <span>
            <span className="font-semibold">{banner.title}</span> {banner.body}
          </span>
        </div>
      ) : null}
    </div>
  );
}

// ── Right rail ──────────────────────────────────────────────────────────────
function RightRail({ tab, onTab, role, room, roomApi, identity, attachStream, onLeave, aiSeed, onConsumeSeed, onAgentAnswer, lastAgentText = '' }) {
  const isInterviewer = role === 'interviewer';
  const tabs = [
    { id: 'call', label: 'Call', icon: Users },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'ai', label: 'AI', icon: Bot, art: 'agents' },
    { id: 'speech', label: 'Speech', icon: AudioLines, art: 'speech' },
    ...(isInterviewer ? [{ id: 'interviewer', label: 'Rubric', icon: ShieldCheck }] : []),
  ];

  return (
    <>
      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-hairline/60 px-1.5">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onTab(item.id)}
            className={cn(
              'flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium transition',
              tab === item.id ? 'bg-[rgb(var(--accent)/0.12)] text-spark' : 'text-muted hover:text-ink',
            )}
          >
            {item.art ? (
              <TangoIcon name={item.art} size={13} variant="plain" tone="mute" />
            ) : (
              <item.icon className="h-3 w-3" />
            )}
            {item.label}
            {item.id === 'chat' && room.chat.length ? (
              <span className="rounded bg-[rgb(var(--bg-elevated))] px-1 text-[8px]">{room.chat.length}</span>
            ) : null}
          </button>
        ))}
        <span className="ml-auto inline-flex items-center gap-1 pr-1 text-[8.5px] text-muted">
          <Mic className="h-2.5 w-2.5" /> {room.presence.filter((p) => p.micOn).length}/{room.presence.length || 1}
        </span>
      </div>

      <div className="min-h-0 flex-1">
        {tab === 'call' ? (
          <VideoCallPanel
            identity={identity}
            presence={room.presence}
            mySocketId={room.mySocketId}
            remoteStreams={room.remoteStreams}
            peerStates={room.peerStates}
            latency={room.latency}
            onAttachStream={attachStream}
            onScreenTrack={(track) => roomApi.setScreenTrack(track)}
            onStopScreen={() => roomApi.stopScreenShare()}
            onMediaState={(payload) => roomApi.sendMediaState(payload)}
            signalingMode={room.signalingMode}
            iceServers={room.iceServers}
            relayAvailable={room.relayAvailable}
            onLeave={onLeave}
          />
        ) : null}

        {tab === 'chat' ? (
          <ChatPanel
            messages={room.chat}
            onSend={roomApi.sendChat}
            onTyping={roomApi.sendTyping}
            typingName={room.typing}
            identity={identity}
            role={role}
          />
        ) : null}

        {tab === 'ai' ? (
          <AiPanel
            language={room.files.find((f) => f.id === room.activeFileId)?.language || room.room?.language || 'python'}
            entry={room.files.find((f) => f.id === room.activeFileId)?.name || ''}
            getSource={() => room.getContent?.(room.activeFileId) || ''}
            problem={room.problem}
            runs={room.runs}
            hintLevel={1}
            seedPrompt={aiSeed}
            onConsumeSeed={onConsumeSeed}
            onAnswer={onAgentAnswer}
          />
        ) : null}

        {tab === 'speech' ? (
          <SpeechPanel
            defaultText={room.scratchpad || `Interview room ${room.room?.code || ''}`}
            problemText={room.problem?.statement || ''}
            agentText={lastAgentText}
            deviceId={room.speakerDeviceId}
            onInsertText={(text) => roomApi.updateScratchpad(`${room.scratchpad || ''}\n${text}`.trim())}
          />
        ) : null}

        {tab === 'interviewer' && isInterviewer ? (
          <InterviewerPanel
            scratchpad={room.scratchpad}
            onScratchpadChange={roomApi.updateScratchpad}
            evaluation={room.evaluation}
            onEvaluationChange={roomApi.updateEvaluation}
            onPushProblem={roomApi.pushProblem}
            onRevealHint={roomApi.sendHint}
            candidateCanEdit={room.candidateCanEdit !== false}
            onCandidateEditChange={roomApi.setCandidateCanEdit}
            language={room.files.find((f) => f.id === room.activeFileId)?.language || room.room?.language || 'python'}
            activeProblem={room.problem}
          />
        ) : null}
      </div>
    </>
  );
}

// ── Boot screens ────────────────────────────────────────────────────────────
function BootLoading({ roomCode }) {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-4">
      <SparkLogo size={54} withWordmark={false} />
      <div className="text-center">
        <p className="text-sm font-semibold text-ink">Connecting to room {roomCode}</p>
        <p className="mt-1 text-[11px] text-muted">Negotiating the realtime session…</p>
      </div>
      <div className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--accent))]"
            animate={{ opacity: [0.25, 1, 0.25], y: [0, -4, 0] }}
            transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.16 }}
          />
        ))}
      </div>
    </div>
  );
}

function BootError({ message, roomCode, onBack, onRetry }) {
  return (
    <div className="flex h-dvh items-center justify-center px-5">
      <div className="hud-corners w-full max-w-md rounded-2xl border border-hairline bg-[rgb(var(--bg-panel)/0.94)] p-6 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-danger/40 bg-danger/10">
          <AlertTriangle className="h-5 w-5 text-danger" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-ink">Can&apos;t open room {roomCode}</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">{message}</p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={onRetry} className="btn-primary h-10 flex-1">
            <Sparkles className="h-4 w-4" /> Try again
          </button>
          <button type="button" onClick={onBack} className="btn-ghost h-10 flex-1">
            Back to dashboard
          </button>
        </div>
        <p className="mt-4 flex items-center justify-center gap-1 text-[10px] text-muted">
          <Check className="h-3 w-3 text-spark" /> Room codes are case-insensitive and 4–12 characters.
        </p>
      </div>
    </div>
  );
}
