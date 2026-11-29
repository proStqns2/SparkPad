'use client';

// Smoothed microphone level + voice-activity flag, sampled on animation frames.
import { useEffect, useRef, useState } from 'react';
import { createMicAnalyser } from '@/lib/mediaSoup';

export function useMicLevel(stream, { enabled = true, fps = 20, speakingThreshold = 0.08 } = {}) {
  const [level, setLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);
  const speakingRef = useRef(false);
  const lastLoudRef = useRef(0);

  useEffect(() => {
    if (!stream || !enabled) {
      setLevel(0);
      setSpeaking(false);
      return undefined;
    }
    const audioTracks = stream.getAudioTracks?.() || [];
    if (audioTracks.length === 0 || audioTracks[0].readyState !== 'live') return undefined;

    // A stream containing only a muted track still works; the analyser reads
    // near-silence, which is exactly the feedback the user needs.
    const analyser = createMicAnalyser(stream);
    analyserRef.current = analyser;

    const interval = 1000 / fps;
    let lastSample = 0;

    const tick = (time) => {
      rafRef.current = requestAnimationFrame(tick);
      if (time - lastSample < interval) return;
      lastSample = time;

      const value = analyser.level();
      setLevel(value);

      const now = Date.now();
      if (value > speakingThreshold) {
        lastLoudRef.current = now;
        if (!speakingRef.current) {
          speakingRef.current = true;
          setSpeaking(true);
        }
      } else if (speakingRef.current && now - lastLoudRef.current > 400) {
        speakingRef.current = false;
        setSpeaking(false);
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      analyser.stop();
      analyserRef.current = null;
      speakingRef.current = false;
    };
  }, [stream, enabled, fps, speakingThreshold]);

  return { level, speaking, analyser: analyserRef };
}

export default useMicLevel;
