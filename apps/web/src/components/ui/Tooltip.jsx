'use client';

import { useId, useState } from 'react';
import { AnimatePresence, motion } from '@/lib/motion';

/** Lightweight hover/focus tooltip (no dependency, keyboard accessible). */
export function Tooltip({ label, children, side = 'top', delay = 120, className = '' }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  let timer = null;

  const show = () => {
    timer = setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    if (timer) clearTimeout(timer);
    setOpen(false);
  };

  const positions = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  };

  return (
    <span
      className={`relative inline-flex ${className}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={() => setOpen(true)}
      onBlur={hide}
    >
      <span aria-describedby={open ? id : undefined} className="inline-flex">
        {children}
      </span>
      <AnimatePresence>
        {open && label ? (
          <motion.span
            id={id}
            role="tooltip"
            initial={{ opacity: 0, y: side === 'top' ? 4 : -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.14 }}
            className={`pointer-events-none absolute z-[120] whitespace-nowrap rounded-md border border-hairline bg-[rgb(var(--bg-panel)/0.97)] px-2 py-1 text-[11px] font-medium text-ink shadow-panel ${positions[side]}`}
          >
            {label}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </span>
  );
}

export default Tooltip;
