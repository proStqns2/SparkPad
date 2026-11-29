'use client';

// ─────────────────────────────────────────────────────────────────────────────
// /speech — the speech workspace as its own destination.
//
// The room has a Speech tab for in-interview use; this page is the standalone
// version: paste anything, narrate it, or dictate into a scratchpad and copy it
// out. No room, no token, no camera. It works with a signed-out visitor.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Copy, Download, Sparkles, Volume2 } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { SpeechPanel } from '@/components/ai/SpeechPanel';
import { TangoIcon } from '@/components/ui/TangoIcon';
import { useToast } from '@/context/ToastContext';
import { fetchAiStatus } from '@/lib/ai';
import { copyToClipboard } from '@/lib/utils';

const STARTERS = [
  {
    label: 'Problem statement',
    text: `Given an array of intervals where intervals[i] = [start_i, end_i], merge all overlapping intervals, and return an array of the non-overlapping intervals that cover all the intervals in the input.

Example 1
Input: intervals = [[1,3],[2,6],[8,10],[15,18]]
Output: [[1,6],[8,10],[15,18]]

Constraints
1 <= intervals.length <= 10^4
intervals[i].length == 2
0 <= start_i <= end_i <= 10^4`,
  },
  {
    label: 'Interview intro',
    text: `Hi, thanks for joining. This is a sixty minute pairing session. I'll share a problem, you can talk through your approach before you write anything, and you can run code at any point. Ask me anything at any time — thinking out loud is the point.`,
  },
  {
    label: 'Feedback notes',
    text: `Strong start: restated the constraints without being asked and identified the equality edge case early. The nested loop was the only real gap — once you named the complement map the rest was clean. Follow-up worth exploring: what changes if the array is sorted?`,
  },
];

export default function SpeechPage() {
  const toast = useToast();
  const [status, setStatus] = useState(null);
  const [scratch, setScratch] = useState('');

  useEffect(() => {
    fetchAiStatus()
      .then(setStatus)
      .catch(() => setStatus({ configured: false, offlineMode: true }));
  }, []);

  const engineLabel = useMemo(() => {
    if (!status) return 'checking…';
    return status.configured ? `AI voice · ${status.ttsModel}` : 'system voice only';
  }, [status]);

  return (
    <>
      <Navbar />
      <main className="relative flex-1 px-5 pb-16 pt-24 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[11px] text-muted transition hover:text-ink"
          >
            <ArrowLeft className="h-3 w-3" /> Back
          </Link>

          <header className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-center gap-3">
              <TangoIcon name="speech" size="2xl" variant="tile" />
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-ink">Speech</h1>
                <p className="mt-0.5 text-[12px] text-muted">
                  Narrate anything, or dictate notes. Independent of any interview room.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline/80 bg-[rgb(var(--bg-elevated)/0.6)] px-3 py-1 text-[10px] text-muted">
              <Volume2 className="h-3 w-3 text-spark" />
              {engineLabel}
            </span>
          </header>

          <div className="mt-6 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
            <section className="hud-corners min-h-[460px] overflow-hidden rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-panel)/0.7)] shadow-panel">
              <SpeechPanel
                key={scratch.slice(0, 24)}
                defaultText={scratch}
                onInsertText={(text) => {
                  setScratch((prev) => `${prev}${prev ? '\n' : ''}${text}`.trim());
                  toast.success('Inserted', 'The transcript is in your scratchpad.');
                }}
              />
            </section>

            <section className="space-y-4">
              <div className="rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-surface)/0.6)] p-4">
                <h2 className="text-[12px] font-semibold text-ink">Scratchpad</h2>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  Dictation lands here. Copy it into notes, or paste it into the Narration box.
                </p>
                <textarea
                  value={scratch}
                  onChange={(event) => setScratch(event.target.value)}
                  placeholder="Nothing yet — switch to Dictate and start talking."
                  className="mt-2 h-40 w-full resize-none rounded-lg border border-hairline bg-[rgb(var(--bg-base)/0.55)] p-2.5 text-[11px] leading-relaxed text-ink outline-none focus:border-[rgb(var(--accent)/0.5)]"
                />
                <div className="mt-2 flex gap-1.5">
                  <button
                    type="button"
                    disabled={!scratch.trim()}
                    onClick={async () => {
                      const ok = await copyToClipboard(scratch);
                      toast[ok ? 'success' : 'error'](ok ? 'Copied' : 'Copy failed');
                    }}
                    className="btn-ghost h-8 flex-1 text-[10.5px]"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                  <button
                    type="button"
                    disabled={!scratch.trim()}
                    onClick={() => {
                      const blob = new Blob([scratch], { type: 'text/markdown' });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = `sparkpad-notes-${Date.now()}.md`;
                      link.click();
                      setTimeout(() => URL.revokeObjectURL(url), 3000);
                    }}
                    className="btn-ghost h-8 flex-1 text-[10.5px]"
                  >
                    <Download className="h-3 w-3" /> .md
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-surface)/0.6)] p-4">
                <h2 className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                  <Sparkles className="h-3 w-3 text-spark" /> Starters
                </h2>
                <div className="mt-2 space-y-1.5">
                  {STARTERS.map((starter) => (
                    <button
                      key={starter.label}
                      type="button"
                      onClick={() => setScratch(starter.text)}
                      className="w-full rounded-lg border border-hairline/70 bg-[rgb(var(--bg-panel)/0.6)] px-2.5 py-2 text-left text-[10.5px] text-muted transition hover:border-[rgb(var(--accent)/0.35)] hover:text-ink"
                    >
                      {starter.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[10px] leading-relaxed text-muted">
                Audio never leaves this device when using the system voice. With an AI key, narration
                text is sent to the provider for synthesis; recordings are transcribed and the audio
                is discarded — only the transcript is stored.
              </p>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
