'use client';

// ─────────────────────────────────────────────────────────────────────────────
// VideoCallPanel — WebRTC mesh call UI.
//
// • Requests audio with strict echo-cancellation / noise-suppression constraints
// • Live microphone frequency analyser + speaking ring on your own tile
// • Device selectors for mic / camera / speaker, switchable mid-call
// • Screen share as a second video track (camera keeps running)
// • Connection quality HUD from getStats() + engine RTT
// • Permission states, error recovery and reconnection feedback
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@/lib/motion';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  MonitorOff,
  MonitorPlay,
  PhoneOff,
  RefreshCw,
  Signal,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { MicMeter } from '@/components/ui/MicMeter';
import { Avatar } from '@/components/ui/Avatar';
import { Tooltip } from '@/components/ui/Tooltip';
import { useMediaDevices } from '@/hooks/useMediaDevices';
import { useMicLevel } from '@/hooks/useMicLevel';
import {
  getDisplayStream,
  mediaSupported,
  screenShareSupported,
  setSinkId,
} from '@/lib/mediaSoup';
import { cn, colorFromString } from '@/lib/utils';

const QualityIcon = { good: SignalHigh, fair: SignalMedium, poor: SignalLow };

function useElementDimensions(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export function VideoCallPanel({
  identity = { name: 'You', role: 'candidate' },
  presence = [],
  mySocketId,
  remoteStreams = {},
  peerStates = {},
  latency = { rtt: null, quality: 'unknown' },
  onAttachStream,
  onScreenTrack,
  onStopScreen,
  onMediaState,
  signalingMode = 'off',
  iceServers = [],
  relayAvailable = null,
  onLeave,
  onRequestTile,
  compact = false,
}) {
  const { devices, selected, selectDevice, acquire, permission, error: deviceError } = useMediaDevices();

  const [localStream, setLocalStream] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [screenStream, setScreenStream] = useState(null);
  const [deviceMenu, setDeviceMenu] = useState(null); // 'mic' | 'camera' | 'speaker' | null
  const [expanded, setExpanded] = useState(null); // socketId being spotlighted
  const [busy, setBusy] = useState('');
  const [fatal, setFatal] = useState('');

  const localVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const stageRef = useRef(null);
  const audioElements = useRef(new Map());
  const stageSize = useElementDimensions(stageRef);

  const { level, speaking } = useMicLevel(localStream, { enabled: micOn });
  const supported = mediaSupported();
  const canShare = screenShareSupported();

  // ── Initial camera + mic acquisition ─────────────────────────────────────
  useEffect(() => {
    if (!supported) {
      setFatal('Camera and microphone need a secure (https) context.');
      return undefined;
    }
    let cancelled = false;

    (async () => {
      try {
        const stream = await acquire({ wantVideo: true, wantAudio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setLocalStream(stream);
        setMicOn(stream.getAudioTracks().length > 0);
        setCameraOn(stream.getVideoTracks().length > 0);
        onAttachStream?.(stream);
      } catch {
        /* surfaced through `deviceError` */
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported]);

  // Stop every track when the panel unmounts.
  useEffect(
    () => () => {
      localStream?.getTracks().forEach((track) => track.stop());
      screenStream?.getTracks().forEach((track) => track.stop());
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Attach the local preview.
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) screenVideoRef.current.srcObject = screenStream;
  }, [screenStream]);

  // Report media state to the room so other tiles light up.
  useEffect(() => {
    onMediaState?.({ micOn: micOn && !mutedByTrack(localStream), cameraOn, sharing });
  }, [micOn, cameraOn, sharing, localStream, onMediaState]);

  const mutedByTrack = (stream) => {
    const track = stream?.getAudioTracks?.()[0];
    return track ? !track.enabled : true;
  };

  const refreshTracks = useCallback(
    async ({ wantVideo = cameraOn, wantAudio = micOn } = {}) => {
      try {
        const stream = await acquire({ wantVideo, wantAudio });
        localStream?.getTracks().forEach((track) => track.stop());
        setLocalStream(stream);
        onAttachStream?.(stream);
        return stream;
      } catch {
        return null;
      }
    },
    // Deliberately not reactive to the toggles: the caller passes the desired
    // device state explicitly so a toggle cannot race the re-acquire.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [acquire, onAttachStream],
  );

  // ── Mic toggle ────────────────────────────────────────────────────────────
  const toggleMic = useCallback(async () => {
    if (!micOn) {
      setBusy('mic');
      // Re-enable (acquiring if there was no audio track at all).
      const hasAudio = localStream?.getAudioTracks().length > 0;
      if (!hasAudio) await refreshTracks({ wantAudio: true, wantVideo: cameraOn });
      else localStream.getAudioTracks().forEach((track) => (track.enabled = true));
      setMicOn(true);
      setBusy('');
      return;
    }
    localStream?.getAudioTracks().forEach((track) => (track.enabled = false));
    setMicOn(false);
  }, [micOn, localStream, refreshTracks, cameraOn]);

  // ── Camera toggle ─────────────────────────────────────────────────────────
  const toggleCamera = useCallback(async () => {
    if (cameraOn) {
      // Prefer disabling the track (keeps the sender warm) unless we must stop.
      const videoTracks = localStream?.getVideoTracks() || [];
      if (sharing) {
        videoTracks.forEach((t) => (t.enabled = false));
        setCameraOn(false);
        return;
      }
      videoTracks.forEach((track) => {
        track.enabled = false;
        track.stop();
        localStream.removeTrack(track);
      });
      setLocalStream(localStream ? new MediaStream(localStream.getTracks()) : null);
      setCameraOn(false);
      onAttachStream?.(localStream ? new MediaStream(localStream.getTracks()) : new MediaStream());
      return;
    }
    setBusy('camera');
    await refreshTracks({ wantVideo: true, wantAudio: micOn || true });
    setCameraOn(true);
    setBusy('');
  }, [cameraOn, localStream, sharing, refreshTracks, onAttachStream, micOn]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Screen share ──────────────────────────────────────────────────────────
  const toggleShare = useCallback(async () => {
    if (!canShare) return;
    if (sharing) {
      screenStream?.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
      setSharing(false);
      onStopScreen?.();
      return;
    }
    setBusy('share');
    try {
      const stream = await getDisplayStream();
      setScreenStream(stream);
      setSharing(true);
      onScreenTrack?.(stream.getVideoTracks()[0]);
      // Auto-stop when the user clicks "Stop sharing" in the browser chrome.
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        setSharing(false);
        setScreenStream(null);
        onStopScreen?.();
      });
    } catch {
      /* user cancelled */
    } finally {
      setBusy('');
    }
  }, [canShare, sharing, screenStream, onScreenTrack, onStopScreen]);

  // ── Device switching mid-call ─────────────────────────────────────────────
  const switchDevice = useCallback(
    async (kind, deviceId) => {
      selectDevice(kind, deviceId);
      setDeviceMenu(null);
      if (kind === 'speaker') {
        for (const element of audioElements.current.values()) {
          await setSinkId(element, deviceId);
        }
        return;
      }
      setBusy(kind);
      // Re-acquire with the new device while keeping the other kind alive.
      //
      // Each flag must be "was it on before, OR is this the kind I am switching
      // to". The previous `micOn || true` was a tautology: it re-enabled the
      // microphone every time someone switched *camera*, silently un-muting a
      // muted participant mid-interview.
      const next = await acquire({
        wantVideo: kind === 'camera' || cameraOn || Boolean(screenStream),
        wantAudio: kind === 'mic' || micOn,
      });
      localStream?.getTracks().forEach((track) => track.stop());
      setLocalStream(next);
      onAttachStream?.(next);
      setMicOn(next.getAudioTracks().length > 0);
      setCameraOn(next.getVideoTracks().length > 0);
      setBusy('');
    },
    [selectDevice, acquire, localStream, onAttachStream, screenStream, cameraOn, micOn],
  );

  // Keep remote audio elements in sync with the sink device.
  useEffect(() => {
    for (const [peerId, stream] of Object.entries(remoteStreams)) {
      let element = audioElements.current.get(peerId);
      if (!element) {
        element = document.createElement('audio');
        element.autoplay = true;
        element.playsInline = true;
        element.dataset.peerId = peerId;
        // Attach to the DOM so some browsers route audio reliably.
        element.style.display = 'none';
        document.body.appendChild(element);
        audioElements.current.set(peerId, element);
        if (selected.speaker) setSinkId(element, selected.speaker);
      }
      if (element.srcObject !== stream) element.srcObject = stream;
      element.play?.().catch(() => {});
    }
    // Drop elements for peers that are gone.
    for (const [peerId, element] of audioElements.current) {
      if (!remoteStreams[peerId]) {
        element.srcObject = null;
        element.remove();
        audioElements.current.delete(peerId);
      }
    }
  }, [remoteStreams, selected.speaker]);

  const remotePeers = useMemo(
    () =>
      presence
        .filter((person) => person.socketId !== mySocketId)
        .map((person) => ({
          ...person,
          stream: remoteStreams[person.socketId] || null,
          state: peerStates[person.socketId] || {},
        })),
    [presence, mySocketId, remoteStreams, peerStates],
  );

  // Without a relay, ICE can only succeed when the two networks can reach each
  // other directly. Say so instead of letting the user guess.
  const hasTurn = useMemo(() => {
    // The server's answer is authoritative (it may have a TURN credential the
    // bundle cannot see); fall back to inspecting what we were handed.
    if (typeof relayAvailable === 'boolean') return relayAvailable;
    const servers = iceServers || [];
    return servers.some((server) =>
      (Array.isArray(server.urls) ? server.urls : [server.urls]).some(
        (url) => typeof url === 'string' && url.startsWith('turn'),
      ),
    );
  }, [iceServers, relayAvailable]);

  // A peer we can see but cannot reach: negotiation stalled or ICE never
  // completed. Almost always a missing TURN relay across two networks.
  const unreachable = useMemo(
    () =>
      remotePeers.filter((peer) => {
        const state = peer.state || {};
        const conn = state.connection || state.connectionState;
        return conn === 'failed' || conn === 'disconnected' || state.error;
      }),
    [remotePeers],
  );

  const tiles = useMemo(() => {
    const self = {
      id: 'self',
      name: `${identity.name} (you)`,
      role: identity.role,
      stream: localStream,
      micOn,
      cameraOn,
      sharing,
      self: true,
      speaking,
      level,
    };
    return [self, ...remotePeers.map((peer) => ({ ...peer, id: peer.socketId }))];
  }, [identity, localStream, micOn, cameraOn, sharing, speaking, level, remotePeers]);

  const spotlight = expanded ? tiles.find((t) => t.id === expanded) : null;

  // Layout maths: keep tiles a pleasing 4:3-ish aspect inside the stage.
  const gridColumns = tiles.length <= 1 ? 1 : tiles.length === 2 ? 2 : tiles.length <= 4 ? 2 : 3;
  const tileWidth = stageSize.width ? Math.max(120, stageSize.width / gridColumns - 8) : 220;
  const tileHeight = spotlight ? 0 : Math.min(Math.max(96, tileWidth * 0.62), 220);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-3 pb-2 pt-2.5">
        <div className="flex items-center gap-2">
          <span className="relative flex h-1.5 w-1.5">
            <span className="pulse-dot" />
          </span>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
            {remotePeers.length > 0 ? `${remotePeers.length + 1} in call` : 'waiting for others'}
          </p>
          {signalingMode === 'connecting' ? (
            <span className="text-[9px] text-amber">relay starting…</span>
          ) : null}
          {signalingMode === 'unavailable' ? (
            <span className="text-[9px] text-danger">no call relay</span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px]',
              latency.quality === 'good'
                ? 'border-success/40 bg-success/10 text-success'
                : latency.quality === 'fair'
                  ? 'border-amber/40 bg-amber/10 text-amber'
                  : latency.quality === 'poor'
                    ? 'border-danger/40 bg-danger/10 text-danger'
                    : 'border-hairline text-muted',
            )}
            title="Round-trip time to the interview engine"
          >
            <Signal className="h-2.5 w-2.5" />
            {latency.rtt != null ? `${latency.rtt}ms` : '—'}
          </span>
        </div>
      </header>

      {/* Stage */}
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden px-2">
        {fatal ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-danger/30 bg-danger/5 p-4 text-center">
            <AlertTriangle className="h-5 w-5 text-danger" />
            <p className="text-xs font-medium text-ink">{fatal}</p>
            <p className="max-w-[240px] text-[10px] leading-relaxed text-muted">
              SparkPad needs microphone and camera access. Serve the app over https (or localhost) and allow the
              permissions.
            </p>
          </div>
        ) : permission === 'denied' ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-danger/30 bg-danger/5 p-4 text-center">
            <MicOff className="h-5 w-5 text-danger" />
            <p className="text-xs font-medium text-ink">Camera / mic blocked</p>
            <p className="max-w-[240px] text-[10px] leading-relaxed text-muted">
              {deviceError || 'Allow access in your browser’s address bar, then reload this room.'}
            </p>
          </div>
        ) : spotlight ? (
          <div className="relative h-full">
            <VideoTile tile={spotlight} large onExpand={() => setExpanded(null)} />
          </div>
        ) : (
          <div
            className="grid h-full content-start gap-1.5 overflow-y-auto pb-2"
            style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}
          >
            {tiles.map((tile) => (
              <VideoTile
                key={tile.id}
                tile={tile}
                height={tileHeight}
                onExpand={() => setExpanded(tile.id)}
              />
            ))}

            {remotePeers.length === 0 ? (
              <div className="col-span-full flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-hairline/70 p-4 text-center">
                <Loader2 className="h-4 w-4 animate-spin text-muted" />
                <p className="text-[10.5px] font-medium text-ink">Waiting for the other side to join</p>
                <p className="text-[9.5px] text-muted">Audio starts automatically once they arrive.</p>
                {/* Only claim the connection is relay-less once the server has
                    actually said so. Before `/api/ice-servers` answers,
                    `relayAvailable` is null and warning would be a guess. */}
                {relayAvailable === false ? (
                  <p className="mt-1 max-w-[220px] text-[9px] leading-relaxed text-muted/80">
                    No TURN relay is configured, so this only connects on networks that allow a direct
                    path (different Wi-Fi, not two mobile carriers).
                  </p>
                ) : null}
              </div>
            ) : null}

            {unreachable.length > 0 ? (
              <div className="col-span-full flex items-start gap-1.5 rounded-lg border border-amber/35 bg-amber/10 p-2 text-left">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber" />
                <p className="text-[9.5px] leading-relaxed text-amber">
                  <span className="font-semibold">
                    {unreachable.length === 1 ? 'The other side is here' : 'Others are here'}
                  </span>{' '}
                  but the media path failed. They joined, so signalling works —{' '}
                  {relayAvailable === false
                    ? 'and this deployment has no TURN relay, so two networks that cannot reach each other directly will not connect.'
                    : 'the two networks could not reach each other directly. Retrying automatically.'}
                </p>
              </div>
            ) : null}
          </div>
        )}

        {/* Screen share preview (picture-in-picture inside the stage) */}
        <AnimatePresence>
          {sharing && screenStream ? (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              className="absolute bottom-3 right-3 w-[46%] overflow-hidden rounded-lg border border-[rgb(var(--accent)/0.5)] shadow-glow"
            >
              <video ref={screenVideoRef} autoPlay muted playsInline className="aspect-video w-full bg-black object-contain" />
              <span className="absolute left-1.5 top-1.5 rounded bg-[rgb(var(--accent))] px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-[#04140f]">
                sharing
              </span>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Local mic meter strip */}
      <div className="px-3 pt-1.5">
        <div className="flex items-center gap-2">
          <Mic className={cn('h-3 w-3 shrink-0', micOn ? 'text-spark' : 'text-muted')} />
          <MicMeter level={micOn ? level : 0} active={micOn} height={14} bars={22} variant="bars" className="flex-1" />
          <span className="w-8 text-right font-mono text-[9px] text-muted">
            {micOn ? `${Math.round(level * 100)}` : 'off'}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 px-3 py-2.5">
        <div className="relative">
          <ControlButton
            active={micOn}
            danger={!micOn}
            onClick={toggleMic}
            label={micOn ? 'Mute microphone' : 'Unmute microphone'}
            icon={micOn ? Mic : MicOff}
            busy={busy === 'mic'}
            caret
            onCaret={() => setDeviceMenu(deviceMenu === 'mic' ? null : 'mic')}
          />
          <DeviceMenu
            open={deviceMenu === 'mic'}
            devices={devices.microphones}
            selected={selected.mic}
            icon={Mic}
            emptyLabel="No microphone detected"
            onSelect={(id) => switchDevice('mic', id)}
            onClose={() => setDeviceMenu(null)}
          />
        </div>

        <div className="relative">
          <ControlButton
            active={cameraOn}
            danger={!cameraOn}
            onClick={toggleCamera}
            label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
            icon={cameraOn ? Video : VideoOff}
            busy={busy === 'camera'}
            caret
            onCaret={() => setDeviceMenu(deviceMenu === 'camera' ? null : 'camera')}
          />
          <DeviceMenu
            open={deviceMenu === 'camera'}
            devices={devices.cameras}
            selected={selected.camera}
            icon={Video}
            emptyLabel="No camera detected"
            onSelect={(id) => switchDevice('camera', id)}
            onClose={() => setDeviceMenu(null)}
          />
        </div>

        <ControlButton
          active={sharing}
          onClick={toggleShare}
          label={sharing ? 'Stop sharing' : 'Share screen'}
          icon={sharing ? MonitorOff : MonitorPlay}
          busy={busy === 'share'}
          disabled={!canShare}
        />

        <div className="relative">
          <ControlButton
            active
            onClick={() => setDeviceMenu(deviceMenu === 'speaker' ? null : 'speaker')}
            label="Select speaker"
            icon={Volume2}
            caret
            onCaret={() => setDeviceMenu(deviceMenu === 'speaker' ? null : 'speaker')}
          />
          <DeviceMenu
            open={deviceMenu === 'speaker'}
            devices={devices.speakers}
            selected={selected.speaker}
            icon={Volume2}
            emptyLabel="Default output"
            onSelect={(id) => switchDevice('speaker', id)}
            onClose={() => setDeviceMenu(null)}
          />
        </div>

        <Tooltip label="Re-acquire devices">
          <button
            type="button"
            onClick={() => refreshTracks()}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-[rgb(var(--bg-elevated)/0.6)] text-muted transition hover:text-ink"
            aria-label="Refresh devices"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </Tooltip>

        <button
          type="button"
          onClick={onLeave}
          className="ml-1 flex h-8 items-center gap-1.5 rounded-lg border border-danger/40 bg-danger/12 px-2.5 text-[10.5px] font-semibold text-danger transition hover:bg-danger/20"
        >
          <PhoneOff className="h-3.5 w-3.5" /> Leave
        </button>
      </div>
    </div>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────

function ControlButton({ active, danger, onClick, label, icon: Icon, busy, caret, onCaret, disabled }) {
  return (
    <div
      className={cn(
        'flex h-8 overflow-hidden rounded-lg border transition',
        danger
          ? 'border-danger/40 bg-danger/12 text-danger'
          : active
            ? 'border-[rgb(var(--accent)/0.45)] bg-[rgb(var(--accent)/0.12)] text-spark'
            : 'border-hairline bg-[rgb(var(--bg-elevated)/0.6)] text-muted',
        disabled && 'opacity-40',
      )}
    >
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="flex w-8 items-center justify-center transition hover:brightness-125"
        aria-label={label}
        aria-pressed={active}
        title={label}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
      </button>
      {caret ? (
        <button
          type="button"
          onClick={onCaret}
          className="flex w-4 items-center justify-center border-l border-current/20 transition hover:brightness-125"
          aria-label={`${label} — choose device`}
        >
          <ChevronDown className="h-2.5 w-2.5" />
        </button>
      ) : null}
    </div>
  );
}

function DeviceMenu({ open, devices, selected, icon: Icon, emptyLabel, onSelect, onClose }) {
  return (
    <AnimatePresence>
      {open ? (
        <>
          <div className="fixed inset-0 z-10" onClick={onClose} aria-hidden />
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            className="absolute bottom-full left-1/2 z-20 mb-2 w-56 -translate-x-1/2 overflow-hidden rounded-lg border border-hairline bg-[rgb(var(--bg-panel)/0.99)] p-1 shadow-panel backdrop-blur-xl"
            role="menu"
          >
            <p className="px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-muted">Devices</p>
            {devices.length === 0 ? (
              <p className="px-2 py-2 text-[10px] text-muted">{emptyLabel}</p>
            ) : (
              devices.map((device) => (
                <button
                  key={device.deviceId}
                  type="button"
                  onClick={() => onSelect(device.deviceId)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[10.5px] transition',
                    device.deviceId === selected
                      ? 'bg-[rgb(var(--accent)/0.12)] text-spark'
                      : 'text-muted hover:bg-white/5 hover:text-ink',
                  )}
                  role="menuitemradio"
                  aria-checked={device.deviceId === selected}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{device.label}</span>
                  {device.deviceId === selected ? <span className="ml-auto">✓</span> : null}
                </button>
              ))
            )}
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}

function VideoTile({ tile, height, large = false, onExpand }) {
  const videoRef = useRef(null);
  const colors = colorFromString(tile.name);
  const quality = tile.state?.quality;
  const QualityGlyph = QualityIcon[quality] || Signal;
  const hasVideo = Boolean(tile.stream?.getVideoTracks?.().some((t) => t.readyState === 'live')) && tile.cameraOn !== false;

  useEffect(() => {
    if (videoRef.current && tile.stream) {
      if (videoRef.current.srcObject !== tile.stream) videoRef.current.srcObject = tile.stream;
    }
  }, [tile.stream]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      style={large ? undefined : { height }}
      className={cn(
        'group relative overflow-hidden rounded-xl border bg-[rgb(var(--bg-base)/0.9)]',
        tile.speaking && !tile.self
          ? 'border-[rgb(var(--accent)/0.55)] shadow-glow'
          : 'border-hairline/80',
        large && 'h-full',
      )}
    >
      {/* video or avatar */}
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={tile.self}
          className={cn('h-full w-full object-cover', tile.self && 'scale-x-[-1]')}
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center"
          style={{ background: `radial-gradient(circle at 50% 40%, ${colors.soft}, transparent 70%)` }}
        >
          <div className="flex flex-col items-center gap-1.5">
            <Avatar name={tile.name} size={large ? 64 : 38} ring speaking={tile.speaking} />
            {!large ? (
              <span className="text-[9px] text-muted">{tile.self ? 'camera off' : 'camera off'}</span>
            ) : (
              <span className="text-[11px] text-muted">Camera is off</span>
            )}
          </div>
        </div>
      )}

      {/* speaking halo ring */}
      {tile.speaking && !tile.self ? (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-xl"
          animate={{ boxShadow: [`inset 0 0 0 1px ${colors.solid}00`, `inset 0 0 0 2px ${colors.solid}`, `inset 0 0 0 1px ${colors.solid}00`] }}
          transition={{ duration: 1.4, repeat: Infinity }}
        />
      ) : null}

      {/* name badge + statuses */}
      <div className="absolute inset-x-1 bottom-1 flex items-center gap-1">
        <span className="flex min-w-0 items-center gap-1 rounded bg-black/55 px-1.5 py-0.5 backdrop-blur">
          <span className="truncate text-[9px] font-semibold text-white/95">{tile.name}</span>
          <span className="text-[8px] uppercase tracking-wide text-white/50">{tile.role}</span>
        </span>

        <span className="flex items-center gap-0.5">
          <span
            className={cn(
              'flex h-4 w-4 items-center justify-center rounded',
              tile.micOn ? 'bg-black/55 text-[#7ee787]' : 'bg-danger/70 text-white',
            )}
            title={tile.micOn ? 'Mic on' : 'Muted'}
          >
            {tile.micOn ? <Mic className="h-2 w-2" /> : <MicOff className="h-2 w-2" />}
          </span>
          {tile.self && tile.micOn ? (
            <span className="flex h-4 items-center rounded bg-black/55 px-1">
              <MicMeter level={tile.level || 0} active variant="bars" bars={5} height={9} />
            </span>
          ) : null}
          {tile.sharing ? (
            <span className="flex h-4 w-4 items-center justify-center rounded bg-[rgb(var(--accent))] text-[#04140f]" title="Sharing screen">
              <MonitorPlay className="h-2 w-2" />
            </span>
          ) : null}
          {!tile.self && tile.state?.latencyMs != null ? (
            <span className="flex h-4 items-center gap-0.5 rounded bg-black/55 px-1 font-mono text-[7.5px] text-white/70" title="Peer latency">
              <QualityGlyph className="h-2 w-2" />
              {tile.state.latencyMs}ms
            </span>
          ) : null}
          {/* A relayed path still works; saying so explains why a call on a
              locked-down network is slower and avoids a mystery. */}
          {!tile.self && tile.state?.viaRelay ? (
            <span
              className="flex h-4 items-center rounded bg-black/55 px-1 font-mono text-[7.5px] text-white/70"
              title="Media is relayed through TURN (the two networks could not connect directly)"
            >
              TURN
            </span>
          ) : null}
        </span>

        {!large ? (
          <button
            type="button"
            onClick={onExpand}
            className="ml-auto flex h-4 w-4 items-center justify-center rounded bg-black/55 text-white/70 opacity-0 transition group-hover:opacity-100"
            aria-label="Expand tile"
          >
            <Maximize2 className="h-2 w-2" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onExpand}
            className="ml-auto flex h-4 items-center gap-1 rounded bg-black/55 px-1.5 text-[8px] text-white/80"
          >
            <ArrowLeftRight className="h-2 w-2" /> grid
          </button>
        )}
      </div>

      {/* connecting overlay */}
      {!tile.self && tile.state?.connection && tile.state.connection !== 'connected' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/55 backdrop-blur-sm">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-spark" />
          <span className="text-[8.5px] uppercase tracking-wide text-white/70">{tile.state.connection}</span>
        </div>
      ) : null}
    </motion.div>
  );
}

export default VideoCallPanel;
