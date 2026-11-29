'use client';

// Thin wrapper that turns useResizable into a JSX splitter with an accessible
// handle (role="separator" + arrow keys + double-click to reset).
import { cn } from '@/lib/utils';

export function SplitPane({ resizable, axis = 'x', first, second, className = '' }) {
  const { size, onPointerDown, onKeyDown, reset } = resizable;

  if (axis === 'x') {
    return (
      <div className={cn('flex min-h-0 min-w-0 flex-1', className)}>
        <div className="min-h-0 min-w-0 shrink-0 overflow-hidden" style={{ width: size }}>
          {first}
        </div>
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-valuenow={Math.round(size)}
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
          onDoubleClick={reset}
          className="group relative w-[5px] shrink-0 cursor-col-resize touch-none bg-transparent transition hover:bg-[rgb(var(--accent)/0.18)] focus-visible:bg-[rgb(var(--accent)/0.2)]"
          title="Drag to resize · double-click to reset"
        >
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-hairline/70 transition group-hover:bg-[rgb(var(--accent)/0.6)]" />
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{second}</div>
      </div>
    );
  }

  return (
    <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', className)}>
      <div className="min-h-0 min-w-0 shrink-0 overflow-hidden" style={{ height: size }}>
        {first}
      </div>
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-valuenow={Math.round(size)}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onDoubleClick={reset}
        className="group relative h-[5px] shrink-0 cursor-row-resize touch-none transition hover:bg-[rgb(var(--accent)/0.18)]"
        title="Drag to resize · double-click to reset"
      >
        <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-hairline/70 transition group-hover:bg-[rgb(var(--accent)/0.6)]" />
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{second}</div>
    </div>
  );
}

export default SplitPane;
