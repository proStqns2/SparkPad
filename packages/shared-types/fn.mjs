// ─────────────────────────────────────────────────────────────────────────────
// fn.mjs — small, dependency-free helpers used by both tiers.
//
// Nothing here touches the DOM or Node APIs, so the same import works in the
// engine, in the browser bundle and in tests. Functions are total: bad input
// yields a defined fallback instead of a throw.
// ─────────────────────────────────────────────────────────────────────────────

export const noop = () => {};
export const identity = (value) => value;

/** Right-to-left composition: `compose(f, g)(x) === f(g(x))`. */
export function compose(...fns) {
  return (value) => fns.reduceRight((acc, fn) => fn(acc), value);
}

/** Left-to-right: `pipe(f, g)(x) === g(f(x))`. */
export function pipe(...fns) {
  return (value) => fns.reduce((acc, fn) => fn(acc), value);
}

export function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Map `value` from [inMin, inMax] to [outMin, outMax], clamped. */
export function remap(value, inMin, inMax, outMin, outMax) {
  if (inMax === inMin) return outMin;
  const t = clamp((value - inMin) / (inMax - inMin), 0, 1);
  return lerp(outMin, outMax, t);
}

export function range(start, end, step = 1) {
  const out = [];
  if (step === 0) return out;
  const count = Math.max(0, Math.ceil((end - start) / step));
  for (let i = 0; i < count; i += 1) out.push(start + i * step);
  return out;
}

export function chunk(items, size = 10) {
  if (size <= 0) return [];
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function unique(items, key) {
  if (!key) return [...new Set(items)];
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const id = typeof key === 'function' ? key(item) : item?.[key];
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

export function groupBy(items, key) {
  const out = new Map();
  for (const item of items) {
    const id = typeof key === 'function' ? key(item) : item?.[key];
    if (!out.has(id)) out.set(id, []);
    out.get(id).push(item);
  }
  return out;
}

export function sortBy(items, key, { direction = 'asc' } = {}) {
  const selector = typeof key === 'function' ? key : (item) => item?.[key];
  const factor = direction === 'desc' ? -1 : 1;
  return [...items].sort((a, b) => {
    const av = selector(a);
    const bv = selector(b);
    if (av === bv) return 0;
    if (av === undefined || av === null) return 1;
    if (bv === undefined || bv === null) return -1;
    return (av < bv ? -1 : 1) * factor;
  });
}

export function pick(source, keys) {
  const out = {};
  for (const key of keys) if (source && key in source) out[key] = source[key];
  return out;
}

export function omit(source, keys) {
  const drop = new Set(keys);
  const out = {};
  for (const [key, value] of Object.entries(source || {})) if (!drop.has(key)) out[key] = value;
  return out;
}

/** Deep structural equality. Handles Date, Map, Set, arrays and plain objects. */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof RegExp && b instanceof RegExp) return String(a) === String(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [key, value] of a) {
      if (!b.has(key) || !deepEqual(value, b.get(key))) return false;
    }
    return true;
  }
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const value of a) if (!b.has(value)) return false;
    return true;
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]));
}

/** Structured clone with cycle protection; functions and symbols are dropped. */
export function deepClone(value, seen = new Map()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (value instanceof Map) {
    const out = new Map();
    seen.set(value, out);
    for (const [key, entry] of value) out.set(deepClone(key, seen), deepClone(entry, seen));
    return out;
  }
  if (value instanceof Set) {
    const out = new Set();
    seen.set(value, out);
    for (const entry of value) out.add(deepClone(entry, seen));
    return out;
  }
  if (ArrayBuffer.isView(value)) return new value.constructor(value);
  if (value instanceof ArrayBuffer) return value.slice(0);
  const out = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
  seen.set(value, out);
  for (const [key, entry] of Object.entries(value)) out[key] = deepClone(entry, seen);
  return out;
}

/** Deep merge; arrays are replaced, plain objects merged, sources win. */
export function deepMerge(target, ...sources) {
  const out = deepClone(target || {});
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const [key, value] of Object.entries(source)) {
      if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
        out[key] = deepMerge(out[key] || {}, value);
      } else {
        out[key] = Array.isArray(value) ? [...value] : value;
      }
    }
  }
  return out;
}

/** Read a dotted path: `get(obj, 'a.b.0.c')`. */
export function get(source, path, fallback = undefined) {
  if (!source) return fallback;
  const segments = String(path).split('.');
  let cursor = source;
  for (const segment of segments) {
    if (cursor === null || cursor === undefined) return fallback;
    cursor = cursor[segment];
  }
  return cursor === undefined ? fallback : cursor;
}

/** Write a dotted path, creating intermediate objects. Mutates `source`. */
export function set(source, path, value) {
  const segments = String(path).split('.');
  let cursor = source;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const segment = segments[i];
    if (typeof cursor[segment] !== 'object' || cursor[segment] === null) cursor[segment] = {};
    cursor = cursor[segment];
  }
  cursor[segments[segments.length - 1]] = value;
  return source;
}

/** Stable 32-bit FNV-1a hash; deterministic across processes. */
export function hashString(text) {
  let hash = 0x811c9dc5;
  const str = String(text ?? '');
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** URL-safe slug. */
export function slugify(value, { maxLength = 80 } = {}) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}

/** Collision-resistant short id. Uses Web Crypto when available. */
export function uid(length = 12) {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const cryptoObj = globalThis.crypto;
  const bytes = new Uint8Array(length);
  if (cryptoObj?.getRandomValues) cryptoObj.getRandomValues(bytes);
  else for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/** RFC-4122-shaped UUID (v4 bits) without depending on Node's crypto. */
export function uuid() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoObj?.getRandomValues) cryptoObj.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function safeJsonParse(text, fallback = null) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

/** Trailing-edge debounce with `.cancel()` and `.flush()`. */
export function debounce(fn, wait = 250) {
  let timer = null;
  let lastArgs = null;
  const debounced = (...args) => {
    lastArgs = args;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...lastArgs);
    }, wait);
  };
  debounced.cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  debounced.flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
      fn(...(lastArgs || []));
    }
  };
  return debounced;
}

/** Leading-edge throttle with a trailing call for the last invocation. */
export function throttle(fn, wait = 120) {
  let last = 0;
  let timer = null;
  let lastArgs = null;
  const throttled = (...args) => {
    const now = Date.now();
    lastArgs = args;
    const remaining = wait - (now - last);
    if (remaining <= 0) {
      last = now;
      fn(...args);
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        last = Date.now();
        fn(...(lastArgs || []));
      }, remaining);
    }
  };
  throttled.cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  return throttled;
}

export function memoize(fn, { key = (...args) => JSON.stringify(args), max = 200 } = {}) {
  const cache = new Map();
  const memoized = (...args) => {
    const id = key(...args);
    if (cache.has(id)) return cache.get(id);
    const value = fn(...args);
    cache.set(id, value);
    if (cache.size > max) cache.delete(cache.keys().next().value);
    return value;
  };
  memoized.clear = () => cache.clear();
  return memoized;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry an async function with exponential backoff and full jitter.
 * `shouldRetry(error, attempt)` can veto a retry (e.g. for 4xx responses).
 */
export async function retry(fn, { attempts = 3, baseDelayMs = 200, maxDelayMs = 4_000, shouldRetry = () => true, signal } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1 || !shouldRetry(error, attempt)) break;
      if (signal?.aborted) break;
      const ceiling = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      await sleep(Math.random() * ceiling);
    }
  }
  throw lastError;
}

/** Reject with a TimeoutError when `promise` takes longer than `ms`. */
export function withTimeout(promise, ms, message = 'Operation timed out') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(message);
      error.name = 'TimeoutError';
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Deterministic Fisher–Yates shuffle (accepts an optional rng for tests). */
export function shuffle(items, rng = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function randomChoice(items, rng = Math.random) {
  if (!items.length) return undefined;
  return items[Math.floor(rng() * items.length)];
}

/** Case- and accent-insensitive substring match used by every search box. */
export function fuzzyIncludes(haystack, needle) {
  const norm = (value) => String(value ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return norm(haystack).includes(norm(needle));
}

/** Format bytes as KB / MB with one decimal. */
export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  return `${(value / 1024 ** 3).toFixed(1)} GB`;
}

/** `formatDuration(3725)` → `1h 02m 05s`. */
export function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) return `${h}h ${pad(m)}m ${pad(s)}s`;
  if (m > 0) return `${m}m ${pad(s)}s`;
  return `${s}s`;
}

/** Truncate in the middle, keeping both ends readable (ids, paths). */
export function truncateMiddle(text, max = 24) {
  const str = String(text ?? '');
  if (str.length <= max) return str;
  const keep = Math.floor((max - 1) / 2);
  return `${str.slice(0, keep)}…${str.slice(-keep)}`;
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}

/** Run `fn` and return `[error, value]` instead of throwing. */
export async function tryAsync(fn) {
  try {
    return [null, await fn()];
  } catch (error) {
    return [error, null];
  }
}

export default {
  clamp,
  chunk,
  unique,
  groupBy,
  sortBy,
  deepEqual,
  deepClone,
  deepMerge,
  get,
  set,
  hashString,
  slugify,
  uid,
  uuid,
  debounce,
  throttle,
  memoize,
  retry,
  withTimeout,
};
