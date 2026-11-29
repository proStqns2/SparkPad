'use client';

// Tracks available hardware, keeps selections stable across hot-plugs, and
// re-acquires the local stream when the user switches a device mid-call.
import { useCallback, useEffect, useRef, useState } from 'react';
import { enumerateDevices, getLocalStream, matchDevice } from '@/lib/mediaSoup';

const PREFS_KEY = 'sparkpad:media-prefs';

function readPrefs() {
  try {
    return JSON.parse(window.localStorage.getItem(PREFS_KEY) || '{}');
  } catch {
    return {};
  }
}

export function useMediaDevices() {
  const [devices, setDevices] = useState({ microphones: [], cameras: [], speakers: [] });
  const [selected, setSelected] = useState({ mic: '', camera: '', speaker: '' });
  const [permission, setPermission] = useState('unknown'); // unknown | granted | denied
  const [error, setError] = useState(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const refresh = useCallback(async () => {
    try {
      const next = await enumerateDevices();
      setDevices(next);
      setSelected((prev) => {
        const mic = matchDevice(next.microphones, prev.mic);
        const camera = matchDevice(next.cameras, prev.camera);
        const speaker = prev.speaker && next.speakers.some((s) => s.deviceId === prev.speaker)
          ? prev.speaker
          : next.speakers[0]?.deviceId || '';
        if (mic === prev.mic && camera === prev.camera && speaker === prev.speaker) return prev;
        return { ...prev, mic, camera, speaker };
      });
      return next;
    } catch (err) {
      setError(err.message);
      return devices;
    }
  }, [devices]);

  useEffect(() => {
    const prefs = readPrefs();
    setSelected((prev) => ({
      mic: prefs.mic || prev.mic,
      camera: prefs.camera || prev.camera,
      speaker: prefs.speaker || prev.speaker,
    }));
    refresh();

    if (!navigator.mediaDevices?.addEventListener) return undefined;
    const onChange = () => refresh();
    navigator.mediaDevices.addEventListener('devicechange', onChange);
    return () => navigator.mediaDevices.removeEventListener('devicechange', onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persist = useCallback((next) => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const selectDevice = useCallback(
    (kind, deviceId) => {
      setSelected((prev) => {
        const next = { ...prev, [kind]: deviceId };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  /** Acquire (or re-acquire) the local stream with the current selections. */
  const acquire = useCallback(
    async ({ wantVideo = true, wantAudio = true } = {}) => {
      setError(null);
      try {
        const stream = await getLocalStream({
          audioDeviceId: selectedRef.current.mic || undefined,
          videoDeviceId: selectedRef.current.camera || undefined,
          wantVideo,
          wantAudio,
        });
        setPermission('granted');
        // Labels are only populated after permission is granted.
        await refresh();
        return stream;
      } catch (err) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setPermission('denied');
        }
        setError(err.message || 'Could not access your camera or microphone.');
        throw err;
      }
    },
    [refresh],
  );

  return {
    devices,
    selected,
    selectDevice,
    refresh,
    acquire,
    permission,
    error,
  };
}

export default useMediaDevices;
