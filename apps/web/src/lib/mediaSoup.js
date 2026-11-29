'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/mediaSoup.js — device handling + microphone analysis.
//
// Strict "crystal clear audio" constraints are applied first; if a device cannot
// satisfy them we progressively relax them rather than failing the whole call.
// ─────────────────────────────────────────────────────────────────────────────

export const AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
  sampleRate: 48000,
  latency: 0.01,
};

export const AUDIO_CONSTRAINTS_FALLBACKS = [
  { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  { echoCancellation: true, noiseSuppression: true },
  { echoCancellation: true },
  true,
];

export const VIDEO_CONSTRAINTS = {
  width: { ideal: 1280, max: 1920 },
  height: { ideal: 720, max: 1080 },
  frameRate: { ideal: 30, max: 30 },
  facingMode: 'user',
};

/** Is this a secure context (needed for getUserMedia)? */
export function mediaSupported() {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    (typeof window === 'undefined' || window.isSecureContext || window.location.hostname === 'localhost')
  );
}

export function screenShareSupported() {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);
}

/** Enumerate devices, filtering blanks and grouping by kind. */
export async function enumerateDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return { microphones: [], cameras: [], speakers: [] };
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    microphones: devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` })),
    cameras: devices
      .filter((d) => d.kind === 'videoinput')
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` })),
    speakers: devices
      .filter((d) => d.kind === 'audiooutput')
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Speaker ${i + 1}` })),
  };
}

/** Acquire mic + camera, degrading constraints gracefully. */
export async function getLocalStream({ audioDeviceId, videoDeviceId, wantVideo = true, wantAudio = true } = {}) {
  if (!mediaSupported()) {
    throw new Error(
      'Camera and microphone need a secure (https) context. Open SparkPad over https or on localhost.',
    );
  }

  let audioTrackPromise = null;
  if (wantAudio) {
    audioTrackPromise = (async () => {
      for (const constraints of AUDIO_CONSTRAINTS_FALLBACKS) {
        try {
          const deviceConstraint =
            typeof constraints === 'object' && audioDeviceId
              ? { ...constraints, deviceId: { exact: audioDeviceId } }
              : constraints;
          const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceConstraint, video: false });
          return stream.getAudioTracks()[0] || null;
        } catch (error) {
          if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') throw error;
          // OverconstrainedError / NotFoundError → try the next relaxation.
        }
      }
      return null;
    })();
  }

  let videoTrackPromise = null;
  if (wantVideo) {
    videoTrackPromise = (async () => {
      const base = videoDeviceId ? { ...VIDEO_CONSTRAINTS, deviceId: { exact: videoDeviceId } } : VIDEO_CONSTRAINTS;
      for (const constraints of [base, { width: { ideal: 640 }, height: { ideal: 480 } }, true]) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
          return stream.getVideoTracks()[0] || null;
        } catch (error) {
          if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') throw error;
        }
      }
      return null;
    })();
  }

  const [audioTrack, videoTrack] = await Promise.all([audioTrackPromise, videoTrackPromise]);
  const stream = new MediaStream();
  if (audioTrack) stream.addTrack(audioTrack);
  if (videoTrack) stream.addTrack(videoTrack);
  if (stream.getTracks().length === 0) {
    throw new Error('No microphone or camera could be opened on this device.');
  }
  return stream;
}

export async function getDisplayStream({ withSystemAudio = true } = {}) {
  if (!screenShareSupported()) {
    throw new Error('Screen sharing is not supported in this browser.');
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { ideal: 15, max: 30 }, cursor: 'motion' },
    audio: withSystemAudio
      ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      : false,
  });
  return stream;
}

/**
 * Microphone analyser: returns a controller with a smoothed 0..1 level and the
 * raw frequency bins for a visualiser.
 */
export function createMicAnalyser(stream) {
  const AudioCtx = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (!AudioCtx || !stream) {
    return {
      level: () => 0,
      frequency: () => new Uint8Array(32),
      stop: () => {},
    };
  }

  const context = new AudioCtx();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.72;
  source.connect(analyser);

  const timeData = new Uint8Array(analyser.fftSize);
  const freqData = new Uint8Array(analyser.frequencyBinCount);
  let smoothed = 0;

  const level = () => {
    analyser.getByteTimeDomainData(timeData);
    let sum = 0;
    for (let i = 0; i < timeData.length; i += 1) {
      const centered = (timeData[i] - 128) / 128;
      sum += centered * centered;
    }
    const rms = Math.sqrt(sum / timeData.length);
    // Perceptual curve: quiet rooms read ~0.02, talking reads ~0.4-0.9.
    const target = Math.min(1, Math.pow(rms * 3.2, 0.62));
    smoothed = smoothed * 0.72 + target * 0.28;
    return smoothed;
  };

  const frequency = () => {
    analyser.getByteFrequencyData(freqData);
    return freqData;
  };

  const resume = () => {
    if (context.state === 'suspended') context.resume().catch(() => {});
  };

  const stop = () => {
    try {
      source.disconnect();
      analyser.disconnect();
      context.close();
    } catch {
      /* already closed */
    }
  };

  resume();

  return { level, frequency, stop, resume, context, analyser };
}

/** Speak-not-speech detector with hysteresis so avatars don't flicker. */
export function createVoiceActivityDetector({ threshold = 0.08, holdMs = 420 } = {}) {
  let lastLoud = 0;
  let speaking = false;
  return {
    update(level) {
      const now = Date.now();
      if (level > threshold) {
        lastLoud = now;
        speaking = true;
      } else if (speaking && now - lastLoud > holdMs) {
        speaking = false;
      }
      return speaking;
    },
    get speaking() {
      return speaking;
    },
  };
}

/** Pick the closest matching device, used when a saved device disappears. */
export function matchDevice(devices, preferredId) {
  if (!devices?.length) return '';
  if (preferredId && devices.some((d) => d.deviceId === preferredId)) return preferredId;
  return devices[0].deviceId;
}

/** Attach a sink id (speaker selection) to an audio element when supported. */
export async function setSinkId(element, deviceId) {
  if (!element || typeof element.setSinkId !== 'function' || !deviceId) return false;
  try {
    await element.setSinkId(deviceId);
    return true;
  } catch {
    return false;
  }
}

/** Format a bitrate for the connection-quality HUD. */
export function formatBitrate(bitsPerSecond) {
  if (!bitsPerSecond) return '—';
  if (bitsPerSecond > 1_000_000) return `${(bitsPerSecond / 1_000_000).toFixed(1)} Mbps`;
  return `${Math.round(bitsPerSecond / 1000)} kbps`;
}
