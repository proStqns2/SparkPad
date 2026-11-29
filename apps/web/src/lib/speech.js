'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/speech.js — the speech layer.
//
// Two directions, each with a primary and a fallback path:
//
//   speak:  OpenRouter TTS (natural voices)  →  window.speechSynthesis
//   listen: MediaRecorder → Whisper          →  webkitSpeechRecognition
//
// The fallbacks matter: the browser voice works offline and the Web Speech API
// gives free live dictation, so the "speech mode" tab is never a dead end.
// ─────────────────────────────────────────────────────────────────────────────

// ── Speaking ────────────────────────────────────────────────────────────────

export function speechSynthesisAvailable() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function recordingAvailable() {
  return typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined';
}

export function recognitionAvailable() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/** Voice list, filtered to the requested language prefix when given. */
export function browserVoices(lang = '') {
  if (!speechSynthesisAvailable()) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const prefix = lang.split('-')[0].toLowerCase();
  const matching = prefix ? voices.filter((voice) => voice.lang.toLowerCase().startsWith(prefix)) : voices;
  return (matching.length ? matching : voices).sort((a, b) => Number(b.default) - Number(a.default));
}

/**
 * Speak text with the built-in synth. Returns a promise that settles when
 * playback finishes so the UI can restore its idle state.
 */
export function speakLocal(text, { rate = 1, pitch = 1, volume = 1, lang = 'en-US', voiceName } = {}) {
  if (!speechSynthesisAvailable()) return Promise.reject(new Error('Speech synthesis is not available.'));
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = rate;
  utterance.pitch = pitch;
  utterance.volume = volume;
  utterance.lang = lang;
  if (voiceName) {
    const match = (synth.getVoices() || []).find((voice) => voice.name === voiceName);
    if (match) utterance.voice = match;
  }
  return new Promise((resolve, reject) => {
    utterance.onend = () => resolve({ engine: 'browser' });
    utterance.onerror = (event) => {
      // `interrupted`/`canceled` are normal when the user navigates away.
      if (event.error === 'interrupted' || event.error === 'canceled') resolve({ engine: 'browser', cancelled: true });
      else reject(new Error(`Speech failed: ${event.error || 'unknown'}`));
    };
    synth.speak(utterance);
  });
}

export function stopSpeaking() {
  if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
}

/**
 * Play a server-synthesised clip, routing it to the chosen output device.
 * Resolves when playback ends.
 */
export async function playAudioUrl(url, { deviceId, volume = 1 } = {}) {
  const audio = new Audio(url);
  audio.volume = volume;
  if (deviceId && typeof audio.setSinkId === 'function') {
    try {
      await audio.setSinkId(deviceId);
    } catch {
      /* device vanished — fall back to the default sink */
    }
  }
  return new Promise((resolve, reject) => {
    audio.onended = () => resolve({ engine: 'server' });
    audio.onerror = () => reject(new Error('Audio playback failed.'));
    audio.play().catch(reject);
  });
}

// ── Listening ───────────────────────────────────────────────────────────────

/**
 * Records microphone audio and hands back a Blob on stop.
 * Mime type is negotiated so Safari (mp4) and Chromium (webm/opus) both work.
 */
export class Recorder {
  constructor({ deviceId, onLevel } = {}) {
    this.deviceId = deviceId;
    this.onLevel = onLevel;
    this.recorder = null;
    this.stream = null;
    this.chunks = [];
    this.audioContext = null;
    this.analyser = null;
    this.raf = null;
  }

  static mimeType() {
    if (typeof window === 'undefined' || !window.MediaRecorder) return '';
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    return candidates.find((type) => window.MediaRecorder.isTypeSupported?.(type)) || '';
  }

  async start() {
    const constraints = {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(this.deviceId ? { deviceId: { exact: this.deviceId } } : {}),
      },
      video: false,
    };
    this.stream = await navigator.mediaDevices.getUserMedia(constraints);

    if (this.onLevel) {
      try {
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const source = this.audioContext.createMediaStreamSource(this.stream);
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 512;
        source.connect(this.analyser);
        const data = new Uint8Array(this.analyser.frequencyBinCount);
        const tick = () => {
          this.analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            const value = (data[i] - 128) / 128;
            sum += value * value;
          }
          this.onLevel(Math.min(1, Math.sqrt(sum / data.length) * 3));
          this.raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        /* level meter is optional */
      }
    }

    const mimeType = Recorder.mimeType();
    this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    this.recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) this.chunks.push(event.data);
    };
    this.recorder.start(250);
    return this.stream;
  }

  stop() {
    return new Promise((resolve) => {
      const finish = () => {
        const type = this.recorder?.mimeType || 'audio/webm';
        resolve(new Blob(this.chunks, { type }));
        this.cleanup();
      };
      if (!this.recorder || this.recorder.state === 'inactive') {
        finish();
        return;
      }
      this.recorder.onstop = finish;
      this.recorder.stop();
    });
  }

  cancel() {
    try {
      this.recorder?.stop();
    } catch {
      /* already stopped */
    }
    this.cleanup();
  }

  cleanup() {
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.audioContext?.close?.().catch(() => {});
    this.stream = null;
    this.recorder = null;
  }
}

/**
 * Live dictation through the Web Speech API. Used when the server-side
 * transcription model is unavailable, and for instant partial results.
 */
export class LiveDictation {
  constructor({ lang = 'en-US', onPartial, onFinal, onError, continuous = true } = {}) {
    const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
    if (!Recognition) throw new Error('Live dictation is not supported in this browser.');
    this.recognition = new Recognition();
    this.recognition.lang = lang;
    this.recognition.continuous = continuous;
    this.recognition.interimResults = true;
    this.onPartial = onPartial;
    this.onFinal = onFinal;
    this.onError = onError;
    this.active = false;

    this.recognition.onresult = (event) => {
      let interim = '';
      let final = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) final += result[0].transcript;
        else interim += result[0].transcript;
      }
      if (interim) this.onPartial?.(interim);
      if (final) this.onFinal?.(final.trim());
    };
    this.recognition.onerror = (event) => {
      if (event.error === 'aborted' || event.error === 'no-speech') return;
      this.onError?.(event.error);
    };
    this.recognition.onend = () => {
      // Chrome stops after silence; restart while the user still wants to talk.
      if (this.active) {
        try {
          this.recognition.start();
        } catch {
          /* already starting */
        }
      }
    };
  }

  start() {
    this.active = true;
    this.recognition.start();
  }

  stop() {
    this.active = false;
    try {
      this.recognition.stop();
    } catch {
      /* not running */
    }
  }
}

// ── Utilities ───────────────────────────────────────────────────────────────

/** Chunk long text on sentence boundaries so each TTS request stays small. */
export function splitForSpeech(text, maxChars = 900) {
  const sentences = String(text)
    .replace(/\s+/g, ' ')
    .match(/[^.!?]+[.!?]*\s*/g) || [String(text)];
  const chunks = [];
  let current = '';
  for (const sentence of sentences) {
    if ((current + sentence).length > maxChars && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

/** Strip markdown so the spoken version doesn't read asterisks aloud. */
export function speakable(text) {
  return String(text)
    .replace(/```[\s\S]*?```/g, ' code block ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>|]/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

const speech = {
  speakLocal,
  stopSpeaking,
  playAudioUrl,
  Recorder,
  LiveDictation,
  splitForSpeech,
  speakable,
  browserVoices,
  speechSynthesisAvailable,
  recognitionAvailable,
  recordingAvailable,
};

export default speech;
