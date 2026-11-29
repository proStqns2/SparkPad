'use client';

// Pointer-driven split-pane sizing with persistence + keyboard support.
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * @param {object} args
 * @param {number} args.initial   starting size in px
 * @param {number} args.min
 * @param {number} args.max
 * @param {'x'|'y'} args.axis
 * @param {'start'|'end'} args.direction  which side grows when dragging right/down
 * @param {string} args.storageKey
 */
export function useResizable({ initial = 320, min = 160, max = 720, axis = 'x', direction = 'start', storageKey }) {
  const [size, setSize] = useState(initial);
  const draggingRef = useRef(false);
  const startRef = useRef({ pointer: 0, size: initial });
  const containerRef = useRef(null);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const stored = Number(window.localStorage.getItem(storageKey));
      if (Number.isFinite(stored) && stored >= min && stored <= max) setSize(stored);
    } catch {
      /* ignore */
    }
  }, [storageKey, min, max]);

  const persist = useCallback(
    (value) => {
      if (!storageKey) return;
      try {
        window.localStorage.setItem(storageKey, String(Math.round(value)));
      } catch {
        /* ignore */
      }
    },
    [storageKey],
  );

  const clamp = useCallback((value) => Math.max(min, Math.min(max, value)), [min, max]);

  const onPointerDown = useCallback(
    (event) => {
      event.preventDefault();
      draggingRef.current = true;
      startRef.current = {
        pointer: axis === 'x' ? event.clientX : event.clientY,
        size,
      };
      document.body.style.userSelect = 'none';
      document.body.style.cursor = axis === 'x' ? 'col-resize' : 'row-resize';
    },
    [axis, size],
  );

  useEffect(() => {
    const onMove = (event) => {
      if (!draggingRef.current) return;
      const delta = (axis === 'x' ? event.clientX : event.clientY) - startRef.current.pointer;
      const next = clamp(startRef.current.size + (direction === 'start' ? delta : -delta));
      setSize(next);
    };
    const onUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      setSize((current) => {
        persist(current);
        return current;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [axis, direction, clamp, persist]);

  const onKeyDown = useCallback(
    (event) => {
      const step = event.shiftKey ? 48 : 16;
      let next = null;
      if ((axis === 'x' && event.key === 'ArrowLeft') || (axis === 'y' && event.key === 'ArrowUp')) {
        next = size - (direction === 'start' ? step : -step);
      } else if ((axis === 'x' && event.key === 'ArrowRight') || (axis === 'y' && event.key === 'ArrowDown')) {
        next = size + (direction === 'start' ? step : -step);
      }
      if (next != null) {
        event.preventDefault();
        const clamped = clamp(next);
        setSize(clamped);
        persist(clamped);
      }
    },
    [axis, direction, size, clamp, persist],
  );

  const reset = useCallback(() => {
    setSize(clamp(initial));
    persist(initial);
  }, [initial, clamp, persist]);

  return { size, setSize, onPointerDown, onKeyDown, reset, containerRef };
}

export default useResizable;
