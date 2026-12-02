// ─────────────────────────────────────────────────────────────────────────────
// validation.mjs — a dependency-free schema validator shared by the engine
// (request bodies, query strings, socket payloads) and the browser (forms).
//
// It is deliberately small: the app needs runtime validation at trust
// boundaries and the same error shape in both tiers, not a second type system.
// The API mirrors the parts of Zod the app actually uses so the two are
// interchangeable if the project ever wants to swap.
//
//   const Room = v.object({ title: v.string().min(3), minutes: v.number().int().min(5) });
//   Room.parse(body)            // throws ValidationError
//   Room.safeParse(body)        // { ok, value } | { ok: false, issues }
//
// Every issue is `{ path, message, code, expected, received }` where `path` is a
// dotted string ("files.2.name"), which is what form error maps key on.
// ─────────────────────────────────────────────────────────────────────────────

const INVALID = Symbol('sparkpad.validation.invalid');

/** Thrown by `Schema#parse`. Carries the machine-readable issues. */
export class ValidationError extends Error {
  constructor(issues) {
    super(formatIssues(issues));
    this.name = 'ValidationError';
    this.issues = issues;
  }

  /** `{ "field.path": ["message"] }` — the shape forms render. */
  get fieldErrors() {
    return issuesToFieldErrors(this.issues);
  }
}

function issue(path, message, code, expected, received) {
  return { path, message, code, expected, received };
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  if (Number.isNaN(value)) return 'nan';
  return typeof value;
}

function joinPath(path, key) {
  if (!path) return String(key);
  return typeof key === 'number' ? `${path}.${key}` : `${path}.${key}`;
}

// ── Base ────────────────────────────────────────────────────────────────────

export class Schema {
  constructor() {
    this.description = '';
  }

  /** @abstract @returns the parsed value or INVALID (after pushing issues) */
  _parse(_value, _path, _issues) {
    throw new Error('Schema._parse is abstract');
  }

  parse(value) {
    const result = this.safeParse(value);
    if (!result.ok) throw new ValidationError(result.issues);
    return result.value;
  }

  safeParse(value) {
    const issues = [];
    const parsed = this._parse(value, '', issues);
    if (issues.length || parsed === INVALID) return { ok: false, issues };
    return { ok: true, value: parsed };
  }

  /** True when the value satisfies the schema. */
  is(value) {
    return this.safeParse(value).ok;
  }

  optional() {
    return new OptionalSchema(this);
  }

  nullable() {
    return new NullableSchema(this);
  }

  nullish() {
    return new NullableSchema(new OptionalSchema(this));
  }

  default(value) {
    return new DefaultSchema(this, value);
  }

  /** Add a predicate the parsed value must satisfy. */
  refine(check, message = 'Invalid value', code = 'custom') {
    return new RefineSchema(this, check, message, code);
  }

  /** Map the parsed value. Runs only when the inner schema succeeded. */
  transform(fn) {
    return new TransformSchema(this, fn);
  }

  describe(text) {
    this.description = text;
    return this;
  }

  /** Human-readable description of the accepted shape, for docs and forms. */
  toJSONSchema() {
    return { description: this.description || undefined };
  }
}

class OptionalSchema extends Schema {
  constructor(inner) {
    super();
    this.inner = inner;
  }

  _parse(value, path, issues) {
    if (value === undefined) return undefined;
    return this.inner._parse(value, path, issues);
  }

  toJSONSchema() {
    return { ...this.inner.toJSONSchema(), nullable: true };
  }
}

class NullableSchema extends Schema {
  constructor(inner) {
    super();
    this.inner = inner;
  }

  _parse(value, path, issues) {
    if (value === null) return null;
    return this.inner._parse(value, path, issues);
  }

  toJSONSchema() {
    return { ...this.inner.toJSONSchema(), nullable: true };
  }
}

class DefaultSchema extends Schema {
  constructor(inner, fallback) {
    super();
    this.inner = inner;
    this.fallback = fallback;
  }

  _parse(value, path, issues) {
    if (value === undefined) {
      const fallback = typeof this.fallback === 'function' ? this.fallback() : this.fallback;
      return this.inner._parse(fallback, path, issues);
    }
    return this.inner._parse(value, path, issues);
  }

  toJSONSchema() {
    return { ...this.inner.toJSONSchema(), default: this.fallback };
  }
}

class RefineSchema extends Schema {
  constructor(inner, check, message, code) {
    super();
    this.inner = inner;
    this.check = check;
    this.message = message;
    this.code = code;
  }

  _parse(value, path, issues) {
    const parsed = this.inner._parse(value, path, issues);
    if (parsed === INVALID) return INVALID;
    let ok = false;
    try {
      ok = Boolean(this.check(parsed));
    } catch (error) {
      issues.push(issue(path, error?.message || this.message, this.code));
      return INVALID;
    }
    if (!ok) {
      issues.push(issue(path, this.message, this.code));
      return INVALID;
    }
    return parsed;
  }
}

class TransformSchema extends Schema {
  constructor(inner, fn) {
    super();
    this.inner = inner;
    this.fn = fn;
  }

  _parse(value, path, issues) {
    const parsed = this.inner._parse(value, path, issues);
    if (parsed === INVALID) return INVALID;
    try {
      return this.fn(parsed);
    } catch (error) {
      issues.push(issue(path, error?.message || 'Transform failed', 'transform'));
      return INVALID;
    }
  }
}

// ── Primitives ──────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ROOM_CODE_RE = /^[A-Z0-9]{4,12}$/;
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

export class StringSchema extends Schema {
  constructor({ coerce = false } = {}) {
    super();
    this.coerce = coerce;
    this.transforms = [];
    this.rules = [];
  }

  _parse(value, path, issues) {
    let text = value;
    if (this.coerce && typeof text !== 'string') {
      if (typeof text === 'number' || typeof text === 'boolean' || text instanceof Date) text = String(text);
    }
    if (typeof text !== 'string') {
      issues.push(issue(path, 'Expected a string', 'invalid_type', 'string', typeOf(value)));
      return INVALID;
    }
    try {
      for (const transform of this.transforms) text = transform(text);
    } catch (error) {
      issues.push(issue(path, error?.message || 'String transform failed', 'transform'));
      return INVALID;
    }
    for (const rule of this.rules) {
      const result = rule(text, path);
      if (result === undefined) continue;
      if (typeof result === 'string') {
        issues.push(issue(path, result, 'invalid_string'));
        return INVALID;
      }
      text = result;
    }
    return text;
  }

  _add(rule) {
    this.rules.push(rule);
    return this;
  }

  trim() {
    this.transforms.push((text) => text.trim());
    return this;
  }

  toLowerCase() {
    this.transforms.push((text) => text.toLowerCase());
    return this;
  }

  toUpperCase() {
    this.transforms.push((text) => text.toUpperCase());
    return this;
  }

  min(n, message) {
    return this._add((text, path) =>
      text.length >= n ? undefined : message || `Must be at least ${n} character${n === 1 ? '' : 's'}`,
    );
  }

  max(n, message) {
    return this._add((text, path) =>
      text.length <= n ? undefined : message || `Must be at most ${n} character${n === 1 ? '' : 's'}`,
    );
  }

  length(n, message) {
    return this._add((text) => (text.length === n ? undefined : message || `Must be exactly ${n} characters`));
  }

  nonempty(message = 'Required') {
    return this._add((text) => (text.length > 0 ? undefined : message));
  }

  regex(pattern, message = 'Invalid format') {
    return this._add((text) => (pattern.test(text) ? undefined : message));
  }

  email(message = 'Enter a valid email address') {
    return this._add((text) => (EMAIL_RE.test(text) ? undefined : message));
  }

  url(message = 'Enter a valid http(s) URL') {
    return this._add((text) => (URL_RE.test(text) ? undefined : message));
  }

  uuid(message = 'Expected a UUID') {
    return this._add((text) => (UUID_RE.test(text) ? undefined : message));
  }

  slug(message = 'Use lowercase letters, numbers and dashes') {
    return this._add((text) => (SLUG_RE.test(text) ? undefined : message));
  }

  roomCode(message = 'Room codes are 4–12 letters or digits') {
    return this._add((text) => (ROOM_CODE_RE.test(text) ? undefined : message));
  }

  startsWith(prefix, message) {
    return this._add((text) => (text.startsWith(prefix) ? undefined : message || `Must start with "${prefix}"`));
  }

  oneOf(values, message) {
    const set = new Set(values);
    return this._add((text) => (set.has(text) ? undefined : message || `Must be one of: ${values.join(', ')}`));
  }

  toJSONSchema() {
    return { type: 'string', description: this.description || undefined };
  }
}

export class NumberSchema extends Schema {
  constructor({ coerce = false } = {}) {
    super();
    this.coerce = coerce;
    this.rules = [];
  }

  _parse(value, path, issues) {
    let num = value;
    if (this.coerce && typeof num === 'string' && num.trim() !== '') {
      const parsed = Number(num);
      if (!Number.isNaN(parsed)) num = parsed;
    }
    if (typeof num !== 'number' || !Number.isFinite(num)) {
      issues.push(issue(path, 'Expected a finite number', 'invalid_type', 'number', typeOf(value)));
      return INVALID;
    }
    for (const rule of this.rules) {
      const message = rule(num);
      if (message) {
        issues.push(issue(path, message, 'invalid_number'));
        return INVALID;
      }
    }
    return num;
  }

  _add(rule) {
    this.rules.push(rule);
    return this;
  }

  int(message = 'Must be a whole number') {
    return this._add((n) => (Number.isInteger(n) ? undefined : message));
  }

  min(n, message) {
    return this._add((v) => (v >= n ? undefined : message || `Must be at least ${n}`));
  }

  max(n, message) {
    return this._add((v) => (v <= n ? undefined : message || `Must be at most ${n}`));
  }

  positive(message = 'Must be greater than 0') {
    return this._add((v) => (v > 0 ? undefined : message));
  }

  nonnegative(message = 'Must be 0 or greater') {
    return this._add((v) => (v >= 0 ? undefined : message));
  }

  negative(message = 'Must be less than 0') {
    return this._add((v) => (v < 0 ? undefined : message));
  }

  multipleOf(step, message) {
    return this._add((v) => (Math.abs(v / step - Math.round(v / step)) < 1e-9 ? undefined : message || `Must be a multiple of ${step}`));
  }

  toJSONSchema() {
    return { type: 'number', description: this.description || undefined };
  }
}

export class BooleanSchema extends Schema {
  constructor({ coerce = false } = {}) {
    super();
    this.coerce = coerce;
  }

  _parse(value, path, issues) {
    if (typeof value === 'boolean') return value;
    if (this.coerce && typeof value === 'string') {
      if (/^(1|true|yes|on)$/i.test(value)) return true;
      if (/^(0|false|no|off|)$/i.test(value)) return false;
    }
    issues.push(issue(path, 'Expected true or false', 'invalid_type', 'boolean', typeOf(value)));
    return INVALID;
  }

  toJSONSchema() {
    return { type: 'boolean', description: this.description || undefined };
  }
}

export class DateSchema extends Schema {
  constructor({ coerce = false } = {}) {
    super();
    this.coerce = coerce;
    this.minDate = null;
    this.maxDate = null;
  }

  _parse(value, path, issues) {
    let date = value;
    if (this.coerce && !(date instanceof Date)) {
      if (typeof date === 'string' || typeof date === 'number') date = new Date(date);
    }
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
      issues.push(issue(path, 'Expected a valid date', 'invalid_type', 'date', typeOf(value)));
      return INVALID;
    }
    if (this.minDate && date < this.minDate) {
      issues.push(issue(path, this.minMessage || `Must be after ${this.minDate.toISOString()}`, 'too_small'));
      return INVALID;
    }
    if (this.maxDate && date > this.maxDate) {
      issues.push(issue(path, this.maxMessage || `Must be before ${this.maxDate.toISOString()}`, 'too_big'));
      return INVALID;
    }
    return date;
  }

  min(date, message) {
    this.minDate = date instanceof Date ? date : new Date(date);
    this.minMessage = message || '';
    return this;
  }

  max(date, message) {
    this.maxDate = date instanceof Date ? date : new Date(date);
    this.maxMessage = message || '';
    return this;
  }

  toJSONSchema() {
    return { type: 'string', format: 'date-time', description: this.description || undefined };
  }
}

export class LiteralSchema extends Schema {
  constructor(value) {
    super();
    this.value = value;
  }

  _parse(value, path, issues) {
    if (value !== this.value) {
      issues.push(issue(path, `Expected ${JSON.stringify(this.value)}`, 'invalid_literal', this.value, value));
      return INVALID;
    }
    return value;
  }

  toJSONSchema() {
    return { const: this.value, description: this.description || undefined };
  }
}

export class EnumSchema extends Schema {
  constructor(values) {
    super();
    if (!Array.isArray(values) || values.length === 0) throw new Error('v.enum() needs at least one value');
    this.values = [...values];
    this.set = new Set(values);
  }

  _parse(value, path, issues) {
    if (!this.set.has(value)) {
      issues.push(
        issue(path, `Must be one of: ${this.values.join(', ')}`, 'invalid_enum', this.values, value),
      );
      return INVALID;
    }
    return value;
  }

  /** `v.enum(['a','b']).options` — handy for building selects. */
  get options() {
    return [...this.values];
  }

  toJSONSchema() {
    return { enum: [...this.values], description: this.description || undefined };
  }
}

export class AnySchema extends Schema {
  _parse(value) {
    return value;
  }

  toJSONSchema() {
    return { description: this.description || undefined };
  }
}

export class UnknownSchema extends Schema {
  _parse(value, path, issues) {
    if (value === undefined) {
      issues.push(issue(path, 'Required', 'invalid_type', 'unknown', 'undefined'));
      return INVALID;
    }
    return value;
  }
}

export class InstanceSchema extends Schema {
  constructor(ctor, label = ctor?.name || 'instance') {
    super();
    this.ctor = ctor;
    this.label = label;
  }

  _parse(value, path, issues) {
    if (!(value instanceof this.ctor)) {
      issues.push(issue(path, `Expected a ${this.label}`, 'invalid_type', this.label, typeOf(value)));
      return INVALID;
    }
    return value;
  }
}

export class LazySchema extends Schema {
  constructor(factory) {
    super();
    this.factory = factory;
    this.resolved = null;
  }

  _parse(value, path, issues) {
    if (!this.resolved) this.resolved = this.factory();
    return this.resolved._parse(value, path, issues);
  }
}

// ── Composites ──────────────────────────────────────────────────────────────

export class ArraySchema extends Schema {
  constructor(item = new AnySchema()) {
    super();
    this.item = item;
    this.rules = [];
  }

  _parse(value, path, issues) {
    if (!Array.isArray(value)) {
      issues.push(issue(path, 'Expected an array', 'invalid_type', 'array', typeOf(value)));
      return INVALID;
    }
    for (const rule of this.rules) {
      const message = rule(value);
      if (message) {
        issues.push(issue(path, message, 'invalid_array'));
        return INVALID;
      }
    }
    const out = new Array(value.length);
    let failed = false;
    for (let i = 0; i < value.length; i += 1) {
      const parsed = this.item._parse(value[i], joinPath(path, i), issues);
      if (parsed === INVALID) failed = true;
      else out[i] = parsed;
    }
    return failed ? INVALID : out;
  }

  min(n, message) {
    this.rules.push((arr) => (arr.length >= n ? undefined : message || `Needs at least ${n} item${n === 1 ? '' : 's'}`));
    return this;
  }

  max(n, message) {
    this.rules.push((arr) => (arr.length <= n ? undefined : message || `Allows at most ${n} item${n === 1 ? '' : 's'}`));
    return this;
  }

  nonempty(message = 'Add at least one item') {
    return this.min(1, message);
  }

  unique(key, message = 'Items must be unique') {
    this.rules.push((arr) => {
      const seen = new Set();
      for (const entry of arr) {
        const id = key ? (typeof key === 'function' ? key(entry) : entry?.[key]) : entry;
        if (seen.has(id)) return message;
        seen.add(id);
      }
      return undefined;
    });
    return this;
  }

  toJSONSchema() {
    return { type: 'array', items: this.item.toJSONSchema(), description: this.description || undefined };
  }
}

export class TupleSchema extends Schema {
  constructor(items) {
    super();
    this.items = items;
  }

  _parse(value, path, issues) {
    if (!Array.isArray(value)) {
      issues.push(issue(path, 'Expected an array', 'invalid_type', 'array', typeOf(value)));
      return INVALID;
    }
    if (value.length !== this.items.length) {
      issues.push(issue(path, `Expected exactly ${this.items.length} items`, 'invalid_tuple'));
      return INVALID;
    }
    const out = [];
    let failed = false;
    this.items.forEach((schema, index) => {
      const parsed = schema._parse(value[index], joinPath(path, index), issues);
      if (parsed === INVALID) failed = true;
      else out[index] = parsed;
    });
    return failed ? INVALID : out;
  }
}

export class ObjectSchema extends Schema {
  /**
   * @param {Record<string, Schema>} shape
   * @param {{ unknownKeys?: 'strip'|'strict'|'passthrough' }} [options]
   */
  constructor(shape, { unknownKeys = 'strip' } = {}) {
    super();
    this.shape = { ...shape };
    this.unknownKeys = unknownKeys;
  }

  _parse(value, path, issues) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      issues.push(issue(path, 'Expected an object', 'invalid_type', 'object', typeOf(value)));
      return INVALID;
    }
    const out = {};
    let failed = false;

    for (const [key, schema] of Object.entries(this.shape)) {
      const parsed = schema._parse(value[key], joinPath(path, key), issues);
      if (parsed === INVALID) failed = true;
      else if (parsed !== undefined) out[key] = parsed;
    }

    if (this.unknownKeys !== 'strip') {
      const known = new Set(Object.keys(this.shape));
      for (const key of Object.keys(value)) {
        if (known.has(key)) continue;
        if (this.unknownKeys === 'strict') {
          issues.push(issue(joinPath(path, key), 'Unexpected key', 'unrecognized_key'));
          failed = true;
        } else {
          out[key] = value[key];
        }
      }
    }

    return failed ? INVALID : out;
  }

  /** Every key optional. */
  partial() {
    const shape = {};
    for (const [key, schema] of Object.entries(this.shape)) shape[key] = schema.optional();
    return new ObjectSchema(shape, { unknownKeys: this.unknownKeys });
  }

  /** Every key required (turns optional fields required). */
  required() {
    const shape = {};
    for (const [key, schema] of Object.entries(this.shape)) {
      shape[key] = schema instanceof OptionalSchema ? schema.inner : schema;
    }
    return new ObjectSchema(shape, { unknownKeys: this.unknownKeys });
  }

  extend(shape) {
    return new ObjectSchema({ ...this.shape, ...shape }, { unknownKeys: this.unknownKeys });
  }

  merge(other) {
    return new ObjectSchema({ ...this.shape, ...other.shape }, { unknownKeys: this.unknownKeys });
  }

  pick(keys) {
    const shape = {};
    for (const key of keys) if (this.shape[key]) shape[key] = this.shape[key];
    return new ObjectSchema(shape, { unknownKeys: this.unknownKeys });
  }

  omit(keys) {
    const drop = new Set(keys);
    const shape = {};
    for (const [key, schema] of Object.entries(this.shape)) if (!drop.has(key)) shape[key] = schema;
    return new ObjectSchema(shape, { unknownKeys: this.unknownKeys });
  }

  strict() {
    return new ObjectSchema(this.shape, { unknownKeys: 'strict' });
  }

  passthrough() {
    return new ObjectSchema(this.shape, { unknownKeys: 'passthrough' });
  }

  /** The declared keys, in order. */
  get keys() {
    return Object.keys(this.shape);
  }

  toJSONSchema() {
    const properties = {};
    const required = [];
    for (const [key, schema] of Object.entries(this.shape)) {
      properties[key] = schema.toJSONSchema();
      if (!(schema instanceof OptionalSchema || schema instanceof DefaultSchema)) required.push(key);
    }
    return { type: 'object', properties, required, additionalProperties: this.unknownKeys === 'passthrough' };
  }
}

export class RecordSchema extends Schema {
  constructor(valueSchema = new AnySchema()) {
    super();
    this.valueSchema = valueSchema;
  }

  _parse(value, path, issues) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      issues.push(issue(path, 'Expected an object', 'invalid_type', 'object', typeOf(value)));
      return INVALID;
    }
    const out = {};
    let failed = false;
    for (const [key, entry] of Object.entries(value)) {
      const parsed = this.valueSchema._parse(entry, joinPath(path, key), issues);
      if (parsed === INVALID) failed = true;
      else out[key] = parsed;
    }
    return failed ? INVALID : out;
  }

  toJSONSchema() {
    return { type: 'object', additionalProperties: this.valueSchema.toJSONSchema() };
  }
}

export class UnionSchema extends Schema {
  constructor(options) {
    super();
    if (!Array.isArray(options) || options.length === 0) throw new Error('v.union() needs at least one option');
    this.options = options;
  }

  _parse(value, path, issues) {
    const attempts = [];
    for (const option of this.options) {
      const local = [];
      const parsed = option._parse(value, path, local);
      if (parsed !== INVALID && local.length === 0) return parsed;
      attempts.push(...local);
    }
    issues.push(
      issue(
        path,
        `Did not match any of ${this.options.length} allowed shapes`,
        'invalid_union',
        this.options.map((o) => o.toJSONSchema()),
        value,
      ),
    );
    return INVALID;
  }

  toJSONSchema() {
    return { anyOf: this.options.map((o) => o.toJSONSchema()) };
  }
}

// ── Factory ─────────────────────────────────────────────────────────────────

export const v = {
  string: (options) => new StringSchema(options),
  number: (options) => new NumberSchema(options),
  boolean: (options) => new BooleanSchema(options),
  date: (options) => new DateSchema(options),
  literal: (value) => new LiteralSchema(value),
  enum: (values) => new EnumSchema(values),
  array: (item) => new ArraySchema(item),
  tuple: (items) => new TupleSchema(items),
  object: (shape, options) => new ObjectSchema(shape, options),
  record: (value) => new RecordSchema(value),
  union: (options) => new UnionSchema(options),
  any: () => new AnySchema(),
  unknown: () => new UnknownSchema(),
  instance: (ctor, label) => new InstanceSchema(ctor, label),
  lazy: (factory) => new LazySchema(factory),

  /** Coercing variants for query strings and form data, where everything is text. */
  coerce: {
    string: () => new StringSchema({ coerce: true }),
    number: () => new NumberSchema({ coerce: true }),
    boolean: () => new BooleanSchema({ coerce: true }),
    date: () => new DateSchema({ coerce: true }),
  },
};

// ── Issue helpers ───────────────────────────────────────────────────────────

/** One line per issue: `"files.2.name: Expected a string (received number)"`. */
export function formatIssues(issues = []) {
  return issues
    .map((entry) => {
      const where = entry.path || '(root)';
      const got = entry.received === undefined ? '' : ` (received ${describeValue(entry.received)})`;
      return `${where}: ${entry.message}${got}`;
    })
    .join('; ');
}

function describeValue(value) {
  if (typeof value === 'string') return JSON.stringify(value.slice(0, 40));
  if (value && typeof value === 'object') return typeOf(value);
  return String(value);
}

/** `{ "a.b": ["message"], "a.c": ["message"] }` */
export function issuesToFieldErrors(issues = []) {
  const out = {};
  for (const entry of issues) {
    const key = entry.path || '_';
    if (!out[key]) out[key] = [];
    out[key].push(entry.message);
  }
  return out;
}

/** First message per field: `{ "a.b": "message" }` — what most forms show. */
export function firstFieldErrors(issues = []) {
  const out = {};
  for (const entry of issues) {
    const key = entry.path || '_';
    if (!(key in out)) out[key] = entry.message;
  }
  return out;
}

/** Stable, compact issue list for API responses. */
export function serializeIssues(issues = []) {
  return issues.map(({ path, message, code }) => ({ path, message, code }));
}

/** Validate `value` and return `fallback` when it does not match. */
export function parseOr(schema, value, fallback) {
  const result = schema.safeParse(value);
  return result.ok ? result.value : fallback;
}

export const VALIDATION_INVALID = INVALID;

export default v;
