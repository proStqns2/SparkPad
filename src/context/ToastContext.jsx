'use client';

// Lightweight toast system with motion + auto-dismiss. Used for copy feedback,
// execution errors, connection drops and interview actions.
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AnimatePresence, motion } from '@/lib/motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

const ToastContext = createContext(null);

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const ACCENTS = {
  success: 'var(--success)',
  error: 'var(--danger)',
  warning: 'var(--warning)',
  info: 'var(--accent)',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (toast) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const entry = {
        id,
        kind: toast.kind || 'info',
        title: toast.title || '',
        description: toast.description,
        duration: toast.duration ?? 4200,
      };
      setToasts((prev) => [...prev.slice(-3), entry]);
      if (entry.duration > 0) {
        setTimeout(() => dismiss(id), entry.duration);
      }
      return id;
    },
    [dismiss],
  );

  const value = useMemo(
    () => ({
      push,
      dismiss,
      success: (title, description) => push({ kind: 'success', title, description }),
      error: (title, description) => push({ kind: 'error', title, description }),
      warning: (title, description) => push({ kind: 'warning', title, description }),
      info: (title, description) => push({ kind: 'info', title, description }),
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed bottom-5 right-5 z-[200] flex w-[min(92vw,380px)] flex-col gap-2.5"
        role="region"
        aria-live="polite"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const Icon = ICONS[toast.kind] || Info;
            return (
              <motion.div
                key={toast.id}
                layout
                initial={{ opacity: 0, x: 32, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 24, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                className="pointer-events-auto overflow-hidden rounded-xl border bg-[rgb(var(--bg-panel)/0.94)] p-3.5 shadow-panel backdrop-blur-xl"
                style={{ borderColor: `rgb(${ACCENTS[toast.kind]} / 0.35)` }}
              >
                <div className="flex items-start gap-3">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: `rgb(${ACCENTS[toast.kind]})` }} />
                  <div className="min-w-0 flex-1">
                    {toast.title ? (
                      <p className="text-sm font-semibold leading-snug text-ink">{toast.title}</p>
                    ) : null}
                    {toast.description ? (
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">{toast.description}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismiss(toast.id)}
                    className="rounded-md p-1 text-muted transition hover:bg-white/5 hover:text-ink"
                    aria-label="Dismiss notification"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

export default ToastContext;
