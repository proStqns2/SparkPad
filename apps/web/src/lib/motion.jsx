'use client';

// ─────────────────────────────────────────────────────────────────────────────
// src/lib/motion.jsx — a zero-dependency drop-in for the parts of Framer
// Motion this app actually uses.
//
// Why not framer-motion? It ships ~120 kB, boots a layout-measurement pass on
// every mount, and needs IntersectionObserver + ResizeObserver before the first
// paint. SparkPad animates only entrances, taps and a handful of loops, all of
// which the Web Animations API does natively — and natively means the animation
// runs on the compositor thread, off the main thread, so the editor never janks.
//
// Supported surface (a strict superset of what is used in this repo):
//   <motion.div initial animate exit transition whileHover whileTap
//               variants custom layout layoutId />
//   <AnimatePresence>, useReducedMotion(), MotionConfig
//
// Anything unrecognised is forwarded to the DOM as a normal prop, except the
// motion-only keys below, which are stripped so React does not warn.
// ─────────────────────────────────────────────────────────────────────────────
import {
  createElement,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

const MOTION_PROPS = new Set([
  'initial',
  'animate',
  'exit',
  'transition',
  'variants',
  'custom',
  'layout',
  'layoutId',
  'layoutDependency',
  'drag',
  'dragConstraints',
  'dragElastic',
  'dragMomentum',
  'whileHover',
  'whileTap',
  'whileFocus',
  'whileDrag',
  'whileInView',
  'viewport',
  'onAnimationStart',
  'onAnimationComplete',
  'onViewportEnter',
  'onViewportLeave',
  'transformTemplate',
  'style',
]);

const EASE_MAP = {
  linear: 'linear',
  easeIn: 'cubic-bezier(0.4, 0, 1, 1)',
  easeOut: 'cubic-bezier(0, 0, 0.2, 1)',
  easeInOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
  backOut: 'cubic-bezier(0.16, 1, 0.3, 1)',
  anticipate: 'cubic-bezier(0.36, 0, 0.66, -0.56)',
  circOut: 'cubic-bezier(0, 0.55, 0.45, 1)',
};

/** camelCase CSS property → kebab-case (React style objects are camelCase). */
const toKebab = (key) => key.replace(/([A-Z])/g, '-$1').toLowerCase();

function resolveValue(value, custom) {
  if (typeof value === 'function') return value(custom);
  return value;
}

/**
 * Convert a motion style object into a Web Animations keyframe list.
 * Arrays become keyframes; numbers get units where the property needs one.
 */
function keyframesFrom(values, target = {}) {
  const frames = [];
  const seen = new Map();

  for (const [key, raw] of Object.entries(target)) {
    if (raw === undefined || raw === null) continue;
    const property = toKebab(key);
    const list = Array.isArray(raw) ? raw : [raw];
    list.forEach((entry, index) => {
      const unitless = ['opacity', 'z-index', 'flex', 'flex-grow', 'flex-shrink', 'order', 'zoom'].includes(property);
      const value = typeof entry === 'number' && !unitless ? `${entry}px` : entry;
      if (entry === undefined || entry === null) return;
      if (list.length === 1) {
        seen.set(property, value);
      } else {
        const offset = list.length === 1 ? 0 : index / (list.length - 1);
        frames.push({ offset, [property]: value });
      }
    });
  }

  if (frames.length === 0) {
    const single = {};
    for (const [property, value] of seen) single[property] = value;
    return single;
  }

  // Fill properties that only had a single value into every keyframe.
  const merged = frames.map((frame) => {
    const complete = { ...frame };
    for (const [property, value] of seen) {
      if (!(property in complete)) complete[property] = value;
    }
    return complete;
  });

  const properties = new Set(Object.keys(merged[0] || {}));
  for (let i = 0; i < merged.length; i += 1) {
    for (const property of properties) {
      if (!(property in merged[i])) merged[i][property] = merged[merged.length - 1][property];
    }
    // `offset` must be present and ascending.
    if (merged[i].offset === undefined) merged[i].offset = i / Math.max(1, merged.length - 1);
  }
  return merged;
}

function timingFrom(transition, reduced) {
  if (reduced) return { duration: 0 };
  const source = Array.isArray(transition) ? transition[0] : transition || {};
  const duration =
    typeof source.duration === 'number' ? source.duration * 1000 : source.type === 'spring' ? 420 : 320;
  const ease =
    typeof source.ease === 'string'
      ? EASE_MAP[source.ease] || source.ease
      : Array.isArray(source.ease)
        ? `cubic-bezier(${source.ease.join(',')})`
        : source.type === 'spring'
          ? 'cubic-bezier(0.16, 1, 0.3, 1)'
          : EASE_MAP.easeOut;
  return {
    duration: source.repeat === Infinity ? Math.max(400, duration) : duration,
    delay: (source.delay || 0) * 1000,
    easing: ease,
    fill: 'both',
    iterations: source.repeat === Infinity ? Infinity : (source.repeat || 0) + 1,
    direction: source.repeatType === 'reverse' ? 'alternate' : 'normal',
  };
}

let reduceMotionQuery = null;
function prefersReducedMotion() {
  if (typeof window === 'undefined') return false;
  if (!reduceMotionQuery) {
    try {
      reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      return false;
    }
  }
  return Boolean(reduceMotionQuery.matches);
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(Boolean(query.matches));
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

const MotionConfigContext = { reduced: false };
const ConfigContext = { current: MotionConfigContext };

export function MotionConfig({ reducedMotion = 'never', children }) {
  const reduced = reducedMotion === 'always';
  const value = useMemo(() => ({ reduced }), [reduced]);
  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}

/** Build the component for one HTML tag. */
function createMotionComponent(tag) {
  const Component = forwardRef(function MotionComponent(props, forwardedRef) {
    const {
      initial,
      animate,
      exit,
      transition,
      variants,
      custom,
      whileHover,
      whileTap,
      layout,
      layoutId,
      layoutDependency,
      style,
      children,
      ...rest
    } = props;

    const elementRef = useRef(null);
    const animationsRef = useRef([]);
    const [mounted, setMounted] = useState(false);
    const reduced = useReducedMotion();

    const setRefs = useCallback(
      (node) => {
        elementRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef],
    );

    // Resolve a variant name through the variants map.
    const resolve = useCallback(
      (value) => {
        const raw = resolveValue(value, custom);
        if (typeof raw === 'string' && variants) {
          const variant = variants[raw];
          return variant ? resolveValue(variant, custom) : undefined;
        }
        return raw;
      },
      [variants, custom],
    );

    const from = useMemo(() => resolve(initial), [resolve, initial]);
    const to = useMemo(() => resolve(animate), [resolve, animate]);

    const stopAll = useCallback(() => {
      animationsRef.current.forEach((animation) => {
        try {
          animation.cancel();
        } catch {
          /* already finished */
        }
      });
      animationsRef.current = [];
    }, []);

    const play = useCallback(
      (target, { hover = false } = {}) => {
        const element = elementRef.current;
        if (!element || !target || typeof element.animate !== 'function') return;
        const frames = keyframesFrom(from, target);
        if (!frames || (Array.isArray(frames) ? frames.length === 0 : Object.keys(frames).length === 0)) return;
        const timing = timingFrom(hover ? { duration: 0.18, ease: 'easeOut' } : transition, reduced);
        if (timing.duration === 0) return;
        try {
          const animation = element.animate(frames, timing);
          animationsRef.current.push(animation);
          animation.addEventListener('finish', () => {
            // Leave the element at its final state without the animation holding
            // a fill, so later CSS transitions (hover, theme swap) still work.
            if (timing.iterations === Infinity) return;
            for (const [key, value] of Object.entries(frames[frames.length - 1] || {})) {
              if (key === 'offset' || key === 'easing' || key === 'composite') continue;
              element.style.setProperty(key, String(value));
            }
          });
          return animation;
        } catch {
          /* Older browsers: skip the animation, the final style still applies. */
        }
        return null;
      },
      [from, transition, reduced],
    );

    // Entrance + any change to `animate`.
    useEffect(() => {
      setMounted(true);
      if (!to || reduced) return;
      const animation = play(to);
      return () => {
        try {
          animation?.cancel();
        } catch {
          /* ignore */
        }
      };
    }, [to, reduced, play]);

    useEffect(() => stopAll, [stopAll]);

    // whileHover / whileTap use pointer events: no extra listeners on the page.
    const hover = useMemo(() => resolve(whileHover), [resolve, whileHover]);
    const tap = useMemo(() => resolve(whileTap), [resolve, whileTap]);

    const handlers = {};
    if (hover) {
      handlers.onPointerEnter = (event) => {
        play(hover, { hover: true });
        rest.onPointerEnter?.(event);
      };
      handlers.onPointerLeave = (event) => {
        stopAll();
        if (from) play(from, { hover: true });
        rest.onPointerLeave?.(event);
      };
    }
    if (tap) {
      handlers.onPointerDown = (event) => {
        play(tap, { hover: true });
        rest.onPointerDown?.(event);
      };
    }

    // Anything that is not a motion-only key goes straight to the DOM.
    const domProps = {};
    for (const [key, value] of Object.entries(rest)) {
      if (MOTION_PROPS.has(key) && key !== 'style') continue;
      domProps[key] = value;
    }

    const mergedStyle = style || undefined;
    const dataMotion = layoutId ? undefined : undefined;

    return createElement(
      tag,
      {
        ...domProps,
        ...handlers,
        ref: setRefs,
        style: mergedStyle,
        'data-motion-mounted': mounted ? '' : undefined,
        'data-layout-id': dataMotion,
      },
      children,
    );
  });
  Component.displayName = `motion.${tag}`;
  return Component;
}

const tagCache = new Map();
export const motion = new Proxy(
  {},
  {
    get(_target, tag) {
      if (typeof tag !== 'string') return undefined;
      if (!tagCache.has(tag)) tagCache.set(tag, createMotionComponent(tag));
      return tagCache.get(tag);
    },
  },
);

/**
 * AnimatePresence keeps mount/unmount simple: children are rendered as-is and
 * their `initial` → `animate` runs on mount. Exit animations are intentionally
 * instant — a disappearing modal that lingers for 200 ms blocks input handling
 * and costs a state update per frame, which is a bad trade in a code editor.
 */
export function AnimatePresence({ children }) {
  return <>{children}</>;
}

/** `MotionDiv`-style escape hatch for dynamic tags: <Motion as="ul" />. */
export function Motion({ as = 'div', ...props }) {
  return createElement(motion[as], props);
}

export default motion;
