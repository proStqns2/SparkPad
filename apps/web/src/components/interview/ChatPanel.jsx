'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from '@/lib/motion';
import { SendHorizonal, Sparkles } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { cn, timeAgo } from '@/lib/utils';

const QUICK_REPLIES = ['Could you walk me through your approach?', 'Let’s test an edge case.', 'Take your time.'];

export function ChatPanel({ messages = [], onSend, onTyping, typingName, identity, role }) {
  const [draft, setDraft] = useState('');
  const listRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, typingName]);

  const submit = (event) => {
    event?.preventDefault?.();
    const body = draft.trim();
    if (!body) return;
    onSend?.(body);
    setDraft('');
  };

  const handleChange = (value) => {
    setDraft(value);
    const now = Date.now();
    if (now - lastTypingSent.current > 1200) {
      lastTypingSent.current = now;
      onTyping?.();
    }
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {}, 1600);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2.5">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
            <Sparkles className="h-4 w-4 text-muted/60" />
            <p className="text-[10.5px] text-muted">No messages yet — say hello.</p>
          </div>
        ) : (
          messages.map((message) => {
            if (message.kind === 'system') {
              return (
                <p key={message.id} className="text-center text-[9px] uppercase tracking-wide text-muted/70">
                  {message.body}
                </p>
              );
            }
            const mine = message.name === identity.name && message.role === role;
            return (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn('flex items-end gap-1.5', mine ? 'flex-row-reverse' : 'flex-row')}
              >
                {!mine ? <Avatar name={message.name} size={18} /> : null}
                <div className={cn('max-w-[80%]', mine && 'text-right')}>
                  {!mine ? (
                    <p className="mb-0.5 flex items-center gap-1 text-[8.5px] text-muted">
                      <span className="font-semibold text-ink/70">{message.name}</span>
                      <span className="uppercase">{message.role}</span>
                      <span>· {timeAgo(message.at)}</span>
                    </p>
                  ) : null}
                  <div
                    className={cn(
                      'rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed',
                      mine
                        ? 'bg-[rgb(var(--accent)/0.16)] text-ink'
                        : 'bg-[rgb(var(--bg-elevated)/0.85)] text-ink/90',
                    )}
                  >
                    {message.body}
                  </div>
                </div>
              </motion.div>
            );
          })
        )}

        <AnimatePresence>
          {typingName ? (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-1 text-[9px] text-muted"
            >
              <span className="flex gap-0.5">
                {[0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    className="h-1 w-1 rounded-full bg-muted"
                    animate={{ opacity: [0.3, 1, 0.3] }}
                    transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
                  />
                ))}
              </span>
              {typingName} is typing…
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="shrink-0 px-2.5 pb-2">
        <div className="mb-1.5 flex flex-wrap gap-1">
          {QUICK_REPLIES.map((reply) => (
            <button
              key={reply}
              type="button"
              onClick={() => onSend?.(reply)}
              className="rounded-full border border-hairline px-2 py-0.5 text-[8.5px] text-muted transition hover:border-[rgb(var(--accent)/0.4)] hover:text-ink"
            >
              {reply.length > 28 ? `${reply.slice(0, 26)}…` : reply}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex items-center gap-1.5">
          <input
            value={draft}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="Message the room…"
            maxLength={2000}
            className="h-8 min-w-0 flex-1 rounded-lg border border-hairline bg-[rgb(var(--bg-base)/0.6)] px-2.5 text-[11px] text-ink outline-none transition focus:border-[rgb(var(--accent)/0.5)]"
            aria-label="Chat message"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[rgb(var(--accent))] text-[#04140f] transition hover:brightness-110 disabled:opacity-40"
            aria-label="Send message"
          >
            <SendHorizonal className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}

export default ChatPanel;
