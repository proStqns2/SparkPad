'use client';

// ─────────────────────────────────────────────────────────────────────────────
// Whiteboard — vector stroke system-design canvas.
//
// Strokes are sent as { tool, color, width, points[] } and replayed everywhere,
// so the drawing stays crisp at any size and a late joiner sees the full board.
// Includes pen/eraser, colour + width pickers, shapes-inspired grid, undo and a
// PNG export for the interview record.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from '@/lib/motion';
import {
  Download,
  Eraser,
  Grid3x3,
  MousePointer2,
  Pencil,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { cn, colorFromString, randomId } from '@/lib/utils';

const PALETTE = ['#00f5d4', '#7b2cbf', '#ffb703', '#ff5c6c', '#66d9ff', '#e7ecf5'];

export function Whiteboard({
  open,
  onClose,
  strokes = [],
  onStroke,
  onClear,
  onUndo,
  identity = { name: 'You' },
  readOnly = false,
  className = '',
}) {
  const { isSpark } = useTheme();
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const drawingRef = useRef(null);
  const dprRef = useRef(1);

  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState(PALETTE[0]);
  const [width, setWidth] = useState(3);
  const [showGrid, setShowGrid] = useState(true);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [livePreview, setLivePreview] = useState([]);

  // ── Canvas sizing (DPR aware) ─────────────────────────────────────────────
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return undefined;
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setSize({ width: Math.max(200, rect.width), height: Math.max(160, rect.height) });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [open]);

  const drawStroke = useCallback(
    (ctx, stroke) => {
      if (!stroke?.points?.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = stroke.width || 3;
      ctx.strokeStyle = stroke.color || '#00f5d4';
      if (stroke.tool === 'erase') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = (stroke.width || 3) * 3;
      }
      ctx.beginPath();
      const [first, ...rest] = stroke.points;
      ctx.moveTo(first[0], first[1]);
      if (rest.length === 0) {
        // A single tap renders as a dot.
        ctx.lineTo(first[0] + 0.01, first[1]);
      }
      for (const point of rest) ctx.lineTo(point[0], point[1]);
      ctx.stroke();
      ctx.restore();
    },
    [],
  );

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    dprRef.current = dpr;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    for (const stroke of strokes) drawStroke(ctx, stroke);
    for (const stroke of livePreview) drawStroke(ctx, stroke);
  }, [size, strokes, livePreview, drawStroke]);

  useEffect(() => {
    render();
  }, [render]);

  // ── Pointer handling ──────────────────────────────────────────────────────
  const pointFromEvent = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const x = (event.clientX ?? event.touches?.[0]?.clientX ?? 0) - rect.left;
    const y = (event.clientY ?? event.touches?.[0]?.clientY ?? 0) - rect.top;
    return [Math.round(x), Math.round(y)];
  };

  const start = (event) => {
    if (readOnly) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const stroke = {
      id: randomId(6),
      tool,
      color: tool === 'erase' ? '#000000' : color,
      width,
      points: [pointFromEvent(event)],
      author: identity.name,
    };
    drawingRef.current = stroke;
    setLivePreview([stroke]);
  };

  const move = (event) => {
    if (!drawingRef.current) return;
    const point = pointFromEvent(event);
    const points = drawingRef.current.points;
    const last = points[points.length - 1];
    // Skip sub-pixel moves to keep the payload small.
    if (Math.abs(point[0] - last[0]) < 1.5 && Math.abs(point[1] - last[1]) < 1.5) return;
    drawingRef.current = { ...drawingRef.current, points: [...points, point] };
    setLivePreview([drawingRef.current]);
  };

  const end = () => {
    const stroke = drawingRef.current;
    drawingRef.current = null;
    setLivePreview([]);
    if (stroke && stroke.points.length > 0) {
      // Thin out very dense strokes before sending (halves bytes, keeps shape).
      const simplified = stroke.points.filter((_, index) => index % 2 === 0 || index === stroke.points.length - 1);
      onStroke?.({ ...stroke, points: simplified });
    }
  };

  const clear = () => {
    if (readOnly) return;
    onClear?.();
  };

  const exportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Paint an opaque background so the export is readable outside the app.
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext('2d');
    ctx.fillStyle = isSpark ? '#050811' : '#090b11';
    ctx.fillRect(0, 0, out.width, out.height);
    if (showGrid) {
      ctx.strokeStyle = isSpark ? 'rgba(0,245,212,0.12)' : 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      const step = 24 * dprRef.current;
      for (let x = 0; x < out.width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, out.height);
        ctx.stroke();
      }
      for (let y = 0; y < out.height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(out.width, y);
        ctx.stroke();
      }
    }
    ctx.drawImage(canvas, 0, 0);
    const link = document.createElement('a');
    link.download = `whiteboard-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
  };

  const contributors = useMemo(() => {
    const map = new Map();
    for (const stroke of strokes) {
      if (!stroke.author) continue;
      map.set(stroke.author, (map.get(stroke.author) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  }, [strokes]);

  if (!open) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={cn('absolute inset-0 z-30 flex flex-col bg-[rgb(var(--bg-panel)/0.98)] backdrop-blur-xl', className)}
      role="dialog"
      aria-label="System design whiteboard"
    >
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-hairline/70 px-3">
        <Pencil className="h-3.5 w-3.5 text-spark" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Whiteboard</span>
        <span className="chip-muted">{strokes.length} strokes</span>
        {contributors.length ? (
          <span className="hidden items-center gap-1 sm:flex">
            {contributors.map(([author]) => (
              <span
                key={author}
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: colorFromString(author).solid }}
                title={author}
              />
            ))}
          </span>
        ) : null}

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={exportPng}
            className="flex items-center gap-1 rounded-md border border-hairline px-2 py-1 text-[10px] text-muted transition hover:text-ink"
          >
            <Download className="h-3 w-3" /> PNG
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted transition hover:bg-white/5 hover:text-ink"
            aria-label="Close whiteboard"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-hairline/60 px-3 py-2">
        <div className="flex items-center gap-0.5 rounded-lg border border-hairline p-0.5">
          {[
            { id: 'pen', icon: Pencil, label: 'Pen' },
            { id: 'erase', icon: Eraser, label: 'Eraser' },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setTool(option.id)}
              className={cn(
                'rounded px-1.5 py-1 transition',
                tool === option.id ? 'bg-[rgb(var(--accent)/0.15)] text-spark' : 'text-muted hover:text-ink',
              )}
              aria-pressed={tool === option.id}
              aria-label={option.label}
              title={option.label}
            >
              <option.icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-hairline p-1">
          {PALETTE.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => {
                setColor(swatch);
                setTool('pen');
              }}
              className={cn(
                'h-4 w-4 rounded-full transition',
                color === swatch && tool === 'pen' ? 'ring-2 ring-white/70 ring-offset-1 ring-offset-[rgb(var(--bg-panel))]' : 'opacity-70 hover:opacity-100',
              )}
              style={{ background: swatch }}
              aria-label={`Colour ${swatch}`}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-hairline px-2 py-1">
          <input
            type="range"
            min={1}
            max={16}
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
            className="w-16"
            aria-label="Stroke width"
          />
          <span className="w-5 text-center font-mono text-[9px] text-muted">{width}</span>
        </div>

        <button
          type="button"
          onClick={() => setShowGrid((v) => !v)}
          className={cn(
            'rounded-md border p-1 transition',
            showGrid ? 'border-[rgb(var(--accent)/0.4)] text-spark' : 'border-hairline text-muted',
          )}
          aria-pressed={showGrid}
          aria-label="Toggle grid"
          title="Toggle grid"
        >
          <Grid3x3 className="h-3.5 w-3.5" />
        </button>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={readOnly || strokes.length === 0}
            className="flex items-center gap-1 rounded-md border border-hairline px-2 py-1 text-[10px] text-muted transition hover:text-ink disabled:opacity-40"
          >
            <Undo2 className="h-3 w-3" /> Undo
          </button>
          <button
            type="button"
            onClick={clear}
            disabled={readOnly || strokes.length === 0}
            className="flex items-center gap-1 rounded-md border border-danger/30 bg-danger/10 px-2 py-1 text-[10px] text-danger transition hover:bg-danger/20 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" /> Clear
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div ref={containerRef} className="relative min-h-0 flex-1">
        {showGrid ? (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: isSpark
                ? 'linear-gradient(rgb(0 245 212 / 0.07) 1px, transparent 1px), linear-gradient(90deg, rgb(123 44 191 / 0.07) 1px, transparent 1px)'
                : 'linear-gradient(rgb(255 255 255 / 0.04) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.04) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />
        ) : null}

        <canvas
          ref={canvasRef}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          onPointerCancel={end}
          className={cn('absolute inset-0 touch-none', readOnly ? 'cursor-not-allowed' : 'cursor-crosshair')}
          aria-label="Drawing canvas"
          role="img"
        />

        {strokes.length === 0 && livePreview.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center">
            <MousePointer2 className="h-5 w-5 text-muted/60" />
            <p className="text-[11px] font-medium text-muted">Sketch the system design here</p>
            <p className="max-w-[260px] text-[9.5px] leading-relaxed text-muted/70">
              Load balancers, queues, caches — draw boxes and arrows; every stroke syncs live to the other side.
            </p>
          </div>
        ) : null}
      </div>

      <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-hairline/60 px-3 text-[9px] text-muted">
        <span>{size.width}×{size.height}</span>
        <span>tool: {tool}</span>
        <span>author: {identity.name}</span>
        <span className="ml-auto">{readOnly ? 'read only' : 'synced live'}</span>
      </footer>
    </motion.div>
  );
}

export default Whiteboard;
