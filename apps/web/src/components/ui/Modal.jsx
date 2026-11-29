'use client';

// Accessible animated modal: focus trap, escape to close, scroll lock, glass
// surface with HUD corners in Spark mode.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from '@/lib/motion';
import { X } from 'lucide-react';

export function Modal({ open, onClose, title, description, children, footer, size = 'md', closable = true }) {
  const panelRef = useRef(null);
  const previouslyFocused = useRef(null);

  const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-4xl', full: 'max-w-6xl' };

  useEffect(() => {
    if (!open) return undefined;

    previouslyFocused.current = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event) => {
      if (event.key === 'Escape' && closable) {
        onClose?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusables = panelRef.current?.querySelectorAll(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    // Focus the first field on open.
    const timer = setTimeout(() => {
      const target = panelRef.current?.querySelector('input, textarea, button');
      target?.focus?.();
    }, 60);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
      clearTimeout(timer);
      previouslyFocused.current?.focus?.();
    };
  }, [open, onClose, closable]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[150] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          role="presentation"
        >
          <div
            className="absolute inset-0 bg-[rgb(3_5_10/0.72)] backdrop-blur-md"
            onClick={() => closable && onClose?.()}
            aria-hidden
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            className={`hud-corners relative w-full ${widths[size]} overflow-hidden rounded-2xl border border-hairline/80 bg-[rgb(var(--bg-panel)/0.96)] shadow-glow`}
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          >
            {/* top hairline glow */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 h-px"
              style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--accent) / 0.85), transparent)' }}
            />

            {title || closable ? (
              <div className="flex items-start justify-between gap-4 px-6 pt-5">
                <div>
                  {title ? (
                    <h2 className="text-lg font-semibold tracking-tight text-ink" style={{ fontFamily: 'var(--font-display)' }}>
                      {title}
                    </h2>
                  ) : null}
                  {description ? <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p> : null}
                </div>
                {closable ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg p-1.5 text-muted transition hover:bg-white/5 hover:text-ink"
                    aria-label="Close dialog"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="px-6 py-4">{children}</div>

            {footer ? <div className="border-t border-hairline/70 bg-[rgb(var(--bg-base)/0.4)] px-6 py-3.5">{footer}</div> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

export default Modal;
