'use client';

// ─────────────────────────────────────────────────────────────────────────────
// SpeechPanel — its own tab, not a sub-feature of the call panel.
//
//   Narrate  : paste or pull text (agent answer, problem statement), pick a
//              voice/speed, hear it read back. Server TTS when a key exists,
//              the system voice otherwise.
//   Dictate  : microphone → text. Streams partials via the Web Speech API, and
//              offers a Whisper pass for a cleaner transcript when available.
//
// Both directions route to the selected output/speaker device so narration
// follows the headset the interviewer is actually wearing.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  Download,
  Loader2,
  Mic,
  Play,
  Square,
  Volume2,
  Wand2,
} from 'lucide-react';
import { synthesizeSpeech } from '@/lib/ai';
import {
  LiveDictation,
  Recorder,
  browserVoices,
  playAudioUrl,
  recordingAvailable,
  recognitionAvailable,
  speakable,
  speakLocal,
  speechSynthesisAvailable,
  splitForSpeech,
  stopSpeaking,
} from '@/lib/speech';
import { cn } from '@/lib/utils';

const PRESETS = [
  { id: 'interviewer', label: 'Interviewer notes', hint: 'rubric + observations' },
  { id: 'problem', label: 'Problem statement', hint: 'read it aloud' },
  { id: 'agent', label: 'Latest agent answer', hint: 'the AI tab' },
];

export function SpeechPanel({
  defaultText = '',
  problemText = '',
  agentText = '',
  deviceId,
  onInsertText,
  disabled = false,
}) {
  const [mode, setMode] = useState('narrate');
  const [text, setText] = useState(defaultText);
  const [rate, setRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [voiceName, setVoiceName] = useState('');
  const [voices, setVoices] = useState([]);
  const [engine, setEngine] = useState('server');
  const [speaking, setSpeaking] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [clipUrl, setClipUrl] = useState('');

  // dictation
  const [listening, setListening] = useState(false);
  const [level, setLevel] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [partial, setPartial] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef(null);
  const dictationRef = useRef(null);
  const clipRef = useRef('');
  const audioRef = useRef(null);

  const synthOk = useMemo(() => speechSynthesisAvailable(), []);
  const recogniseOk = useMemo(() => recognitionAvailable(), []);
  const recordOk = useMemo(() => recordingAvailable(), []);

  // Voices load asynchronously in Chrome.
  useEffect(() => {
    if (!synthOk) return undefined;
    const load = () => setVoices(browserVoices('en'));
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [synthOk]);

  useEffect(() => () => {
    stopSpeaking();
    if (clipRef.current) URL.revokeObjectURL(clipRef.current);
    recorderRef.current?.cancel();
    dictationRef.current?.stop();
  }, []);

  // ── Narration ─────────────────────────────────────────────────────────────
  const stop = useCallback(() => {
    stopSpeaking();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeaking(false);
  }, []);

  const narrate = useCallback(async () => {
    const source = speakable(text);
    if (!source.trim()) {
      setError('There is nothing to read yet.');
      return;
    }
    setError('');
    setNotice('');
    stop();
    setSpeaking(true);

    try {
      if (engine === 'server') {
        setGenerating(true);
        const chunks = splitForSpeech(source, 700);
        // Generate the first chunk before playing so slow synthesis doesn't
        // leave the UI silent; the rest stream in behind it.
        const { url } = await synthesizeSpeech({ text: chunks[0] });
        setGenerating(false);
        if (clipRef.current) URL.revokeObjectURL(clipRef.current);
        clipRef.current = url;
        setClipUrl(url);
        const audio = new Audio(url);
        audio.volume = volume;
        audioRef.current = audio;
        if (deviceId && typeof audio.setSinkId === 'function') {
          audio.setSinkId(deviceId).catch(() => {});
        }
        await new Promise((resolve, reject) => {
          audio.onended = resolve;
          audio.onerror = () => reject(new Error('Playback failed'));
          audio.play().catch(reject);
        });

        // Remaining chunks play in order, generated ahead of playback.
        for (let i = 1; i < chunks.length; i += 1) {
          setGenerating(true);
          const next = await synthesizeSpeech({ text: chunks[i] });
          setGenerating(false);
          const nextAudio = new Audio(next.url);
          nextAudio.volume = volume;
          audioRef.current = nextAudio;
          if (deviceId && typeof nextAudio.setSinkId === 'function') {
            nextAudio.setSinkId(deviceId).catch(() => {});
          }
          await new Promise((resolve, reject) => {
            nextAudio.onended = resolve;
            nextAudio.onerror = () => reject(new Error('Playback failed'));
            nextAudio.play().catch(reject);
          });
          URL.revokeObjectURL(next.url);
        }
      } else {
        await speakLocal(source, { rate, volume, voiceName: voiceName || undefined });
      }
    } catch (err) {
      if (engine === 'server' && (err.status === 503 || /unavailable|OPENROUTER/i.test(err.message))) {
        setNotice('Server TTS unavailable — using the system voice.');
        setEngine('local');
        try {
          await speakLocal(source, { rate, volume, voiceName: voiceName || undefined });
        } catch (fallbackError) {
          setError(fallbackError.message);
        }
      } else if (!/interrupted|canceled/i.test(err.message)) {
        setError(err.message);
      }
    } finally {
      setGenerating(false);
      setSpeaking(false);
    }
  }, [text, engine, rate, volume, voiceName, deviceId, stop]);

  const downloadClip = useCallback(async () => {
    try {
      setGenerating(true);
      const { url } = await synthesizeSpeech({ text: speakable(text).slice(0, 3000) });
      const link = document.createElement('a');
      link.href = url;
      link.download = `sparkpad-narration-${Date.now()}.wav`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  }, [text]);

  // ── Dictation ─────────────────────────────────────────────────────────────
  const startDictation = useCallback(async () => {
    setError('');
    setPartial('');
    if (recogniseOk) {
      try {
        const dictation = new LiveDictation({
          onPartial: (chunk) => setPartial(chunk),
          onFinal: (chunk) => {
            setTranscript((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${chunk}`);
            setPartial('');
          },
          onError: (code) => setError(`Microphone error: ${code}`),
        });
        dictationRef.current = dictation;
        dictation.start();
        setListening(true);
        return;
      } catch (err) {
        setNotice('Live dictation unavailable — recording for transcription instead.');
      }
    }

    if (!recordOk) {
      setError('This browser cannot record audio.');
      return;
    }
    try {
      const recorder = new Recorder({ deviceId, onLevel: setLevel });
      recorderRef.current = recorder;
      await recorder.start();
      setListening(true);
      setNotice('Recording — press stop to transcribe.');
    } catch (err) {
      setError(err.name === 'NotAllowedError' ? 'Microphone permission denied.' : err.message);
    }
  }, [recogniseOk, recordOk, deviceId]);

  const stopDictation = useCallback(async () => {
    setListening(false);
    setPartial('');
    if (dictationRef.current) {
      dictationRef.current.stop();
      dictationRef.current = null;
      setLevel(0);
      return;
    }
    if (recorderRef.current) {
      setTranscribing(true);
      try {
        const blob = await recorderRef.current.stop();
        recorderRef.current = null;
        setLevel(0);
        const { transcribeAudio } = await import('@/lib/ai');
        const result = await transcribeAudio({ blob });
        if (result.text) {
          setTranscript((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${result.text}`);
        } else {
          setNotice('No speech detected in that recording.');
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setTranscribing(false);
      }
    }
  }, []);

  const applyPreset = (preset) => {
    if (preset.id === 'problem') setText(problemText || 'No problem has been pushed yet.');
    else if (preset.id === 'agent') setText(agentText || 'The AI panel has not answered anything yet.');
    else setText(defaultText || 'No notes yet.');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-hairline/60 px-1.5 py-1.5">
        {[
          { id: 'narrate', label: 'Narrate', icon: Volume2 },
          { id: 'dictate', label: 'Dictate', icon: Mic },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMode(tab.id)}
            className={cn(
              'flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium transition',
              mode === tab.id ? 'bg-[rgb(var(--accent)/0.12)] text-spark' : 'text-muted hover:text-ink',
            )}
          >
            <tab.icon className="h-3 w-3" />
            {tab.label}
          </button>
        ))}
        <span className="ml-auto inline-flex items-center gap-1 pr-1 text-[8px] text-muted">
          <AudioLines className="h-2.5 w-2.5" />
          {engine === 'server' ? 'ai voice' : 'system voice'}
        </span>
      </div>

      {notice ? (
        <p className="flex shrink-0 items-center gap-1 border-b border-amber/25 bg-amber/10 px-2.5 py-1 text-[8.5px] text-amber">
          <AlertTriangle className="h-2.5 w-2.5" /> {notice}
        </p>
      ) : null}
      {error ? (
        <p className="shrink-0 border-b border-danger/25 bg-danger/10 px-2.5 py-1 text-[8.5px] text-danger">{error}</p>
      ) : null}

      {mode === 'narrate' ? (
        <div className="flex min-h-0 flex-1 flex-col p-2.5">
          <div className="mb-1.5 flex flex-wrap gap-1">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rounded-full border border-hairline px-2 py-0.5 text-[8.5px] text-muted transition hover:border-[rgb(var(--accent)/0.4)] hover:text-ink"
                title={preset.hint}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Paste notes, a problem statement, or an agent answer to read aloud…"
            className="min-h-[110px] flex-1 resize-none rounded-lg border border-hairline bg-[rgb(var(--bg-base)/0.55)] p-2 text-[10.5px] leading-relaxed text-ink outline-none focus:border-[rgb(var(--accent)/0.5)]"
            maxLength={6000}
          />
          <div className="mt-0.5 flex justify-between text-[8px] text-muted">
            <span>{speakable(text).split(/\s+/).filter(Boolean).length} words</span>
            <span>{text.length}/6000</span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[8.5px] uppercase tracking-wider text-muted">Engine</span>
              <select
                value={engine}
                onChange={(event) => setEngine(event.target.value)}
                className="mt-0.5 w-full rounded-md border border-hairline bg-[rgb(var(--bg-elevated))] px-1.5 py-1 text-[10px] text-ink outline-none"
              >
                <option value="server">AI voice (OpenRouter)</option>
                <option value="local" disabled={!synthOk}>
                  System voice
                </option>
              </select>
            </label>
            <label className="block">
              <span className="text-[8.5px] uppercase tracking-wider text-muted">System voice</span>
              <select
                value={voiceName}
                onChange={(event) => setVoiceName(event.target.value)}
                disabled={engine !== 'local' || !voices.length}
                className="mt-0.5 w-full rounded-md border border-hairline bg-[rgb(var(--bg-elevated))] px-1.5 py-1 text-[10px] text-ink outline-none disabled:opacity-50"
              >
                <option value="">Default</option>
                {voices.map((voice) => (
                  <option key={voice.name} value={voice.name}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[8.5px] uppercase tracking-wider text-muted">Rate · {rate.toFixed(1)}×</span>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.1}
                value={rate}
                onChange={(event) => setRate(Number(event.target.value))}
                className="mt-1 w-full"
              />
            </label>
            <label className="block">
              <span className="text-[8.5px] uppercase tracking-wider text-muted">Volume · {Math.round(volume * 100)}%</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(event) => setVolume(Number(event.target.value))}
                className="mt-1 w-full"
              />
            </label>
          </div>

          <div className="mt-2 flex items-center gap-1.5">
            {speaking || generating ? (
              <button type="button" onClick={stop} className="btn-ghost h-8 flex-1 text-[10.5px]">
                <Square className="h-3 w-3" /> Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={narrate}
                disabled={disabled || !text.trim()}
                className="btn-primary h-8 flex-1 text-[10.5px]"
              >
                <Play className="h-3 w-3" /> Narrate
              </button>
            )}
            <button
              type="button"
              onClick={downloadClip}
              disabled={generating || !text.trim() || engine !== 'server'}
              className="btn-ghost h-8 px-2 text-[10px]"
              title="Download as WAV"
            >
              {generating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
            </button>
          </div>

          {speaking ? (
            <div className="mt-1.5 flex h-4 items-end gap-[2px]" aria-hidden>
              {Array.from({ length: 28 }).map((_, index) => (
                <span
                  key={index}
                  className="flex-1 rounded-sm bg-[rgb(var(--accent))]"
                  style={{
                    height: `${Math.max(2, Math.abs(Math.sin(index * 0.8)) * 12 + (index % 3) * 2)}px`,
                    opacity: 0.35 + ((index * 13) % 40) / 100,
                    animation: `pulse 1.${index % 9}s ease-in-out infinite`,
                  }}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col p-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={listening ? stopDictation : startDictation}
              disabled={transcribing}
              className={cn(
                'relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition',
                listening
                  ? 'border-danger/50 bg-danger/15 text-danger'
                  : 'border-[rgb(var(--accent)/0.45)] bg-[rgb(var(--accent)/0.12)] text-spark hover:bg-[rgb(var(--accent)/0.2)]',
              )}
              aria-label={listening ? 'Stop dictation' : 'Start dictation'}
            >
              {transcribing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : listening ? (
                <Square className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              {listening ? (
                <span
                  className="absolute inset-0 rounded-full border border-danger/40"
                  style={{ transform: `scale(${1 + level * 0.5})`, opacity: 0.5 }}
                />
              ) : null}
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[10.5px] font-medium text-ink">
                {listening ? 'Listening…' : transcribing ? 'Transcribing…' : 'Ready'}
              </p>
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[rgb(var(--border))]">
                <div
                  className="h-full rounded-full bg-[rgb(var(--accent))] transition-[width] duration-100"
                  style={{ width: `${Math.round(level * 100)}%` }}
                />
              </div>
              <p className="mt-0.5 text-[8px] text-muted">
                {recogniseOk ? 'live dictation · web speech api' : recordOk ? 'records for server transcription' : 'not supported'}
              </p>
            </div>
          </div>

          <textarea
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
            placeholder="Your speech appears here. You can edit it before inserting."
            className="mt-2 min-h-[120px] flex-1 resize-none rounded-lg border border-hairline bg-[rgb(var(--bg-base)/0.55)] p-2 text-[10.5px] leading-relaxed text-ink outline-none focus:border-[rgb(var(--accent)/0.5)]"
          />
          {partial ? <p className="mt-0.5 text-[9px] italic text-muted">{partial}…</p> : null}

          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              onClick={() => onInsertText?.(transcript)}
              disabled={!transcript.trim()}
              className="btn-primary h-8 flex-1 text-[10.5px]"
            >
              <Wand2 className="h-3 w-3" /> Insert into notes
            </button>
            <button
              type="button"
              onClick={() => setTranscript('')}
              disabled={!transcript}
              className="btn-ghost h-8 px-2 text-[10px]"
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default SpeechPanel;
