// validation.mjs — schema behaviour at the trust boundaries.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  v,
  ValidationError,
  formatIssues,
  issuesToFieldErrors,
  firstFieldErrors,
  serializeIssues,
  parseOr,
} from '../validation.mjs';

test('string schema: type, length and format rules', () => {
  const schema = v.string().trim().min(3).max(10);
  assert.equal(schema.parse('  hello  '), 'hello');
  assert.equal(schema.safeParse('ab').ok, false);
  assert.equal(schema.safeParse('x'.repeat(11)).ok, false);
  assert.equal(schema.safeParse(42).ok, false);

  assert.equal(v.string().email().parse('ada@example.com'), 'ada@example.com');
  assert.equal(v.string().email().safeParse('ada@').ok, false);
  assert.equal(v.string().uuid().safeParse('not-a-uuid').ok, false);
  assert.equal(v.string().slug().parse('hello-world'), 'hello-world');
  assert.equal(v.string().slug().safeParse('Hello World').ok, false);
  assert.equal(v.string().roomCode().parse('SPARK7Q'), 'SPARK7Q');
  assert.equal(v.string().roomCode().safeParse('sparks').ok, false);
});

test('number schema: int, bounds and multiples', () => {
  const schema = v.number().int().min(1).max(10);
  assert.equal(schema.parse(5), 5);
  assert.equal(schema.safeParse(5.5).ok, false);
  assert.equal(schema.safeParse(0).ok, false);
  assert.equal(schema.safeParse(11).ok, false);
  assert.equal(schema.safeParse(Number.NaN).ok, false);
  assert.equal(schema.safeParse(Number.POSITIVE_INFINITY).ok, false);
  assert.equal(v.number().multipleOf(5).parse(15), 15);
  assert.equal(v.number().multipleOf(5).safeParse(17).ok, false);
});

test('coercion turns query strings into typed values', () => {
  assert.equal(v.coerce.number().parse('42'), 42);
  assert.equal(v.coerce.number().parse('  7.5 '), 7.5);
  assert.equal(v.coerce.number().safeParse('abc').ok, false);
  assert.equal(v.coerce.boolean().parse('true'), true);
  assert.equal(v.coerce.boolean().parse('0'), false);
  assert.equal(v.coerce.boolean().safeParse('maybe').ok, false);
  assert.ok(v.coerce.date().parse('2026-01-02T03:04:05Z') instanceof Date);
});

test('optional, nullable, nullish and default', () => {
  const schema = v.object({
    a: v.string().optional(),
    b: v.string().nullable(),
    c: v.string().nullish(),
    d: v.number().default(7),
  });
  const parsed = schema.parse({ b: null });
  assert.deepEqual(parsed, { b: null, d: 7 });
  assert.equal('a' in parsed, false);
  assert.equal(schema.parse({ b: 'x', c: null, d: 1 }).c, null);
  assert.equal(schema.safeParse({}).ok, false, 'the non-optional nullable field b is still required');
});

test('object schema reports dotted paths and strips unknown keys by default', () => {
  const schema = v.object({ user: v.object({ email: v.string().email(), age: v.number().int() }) });
  const result = schema.safeParse({ user: { email: 'nope', age: 1.5 }, extra: true });
  assert.equal(result.ok, false);
  const paths = result.issues.map((issue) => issue.path);
  assert.deepEqual(paths.sort(), ['user.age', 'user.email']);
  assert.equal(schema.parse({ user: { email: 'a@b.co', age: 3 }, extra: 1 }).extra, undefined);
  assert.equal(schema.strict().safeParse({ user: { email: 'a@b.co', age: 3 }, extra: 1 }).ok, false);
  assert.equal(schema.passthrough().parse({ user: { email: 'a@b.co', age: 3 }, extra: 1 }).extra, 1);
});

test('partial, required, pick, omit, extend and merge', () => {
  const base = v.object({ a: v.string(), b: v.number(), c: v.boolean().optional() });
  assert.equal(base.partial().safeParse({}).ok, true);
  assert.equal(base.required().safeParse({}).ok, false);
  assert.deepEqual(Object.keys(base.pick(['a']).parse({ a: 'x', b: 1 })), ['a']);
  assert.deepEqual(Object.keys(base.omit(['a']).parse({ a: 'x', b: 1 })), ['b']);
  const extended = base.extend({ d: v.string() });
  assert.equal(extended.safeParse({ a: 'x', b: 1, d: 'y' }).ok, true);
  assert.equal(extended.merge(v.object({ e: v.number() })).keys.length, 5);
});

test('arrays: item validation, bounds and uniqueness', () => {
  const schema = v.array(v.number().int()).min(1).max(3).unique();
  assert.deepEqual(schema.parse([1, 2]), [1, 2]);
  assert.equal(schema.safeParse([]).ok, false);
  assert.equal(schema.safeParse([1, 2, 3, 4]).ok, false);
  assert.equal(schema.safeParse([1, 1]).ok, false);
  assert.equal(schema.safeParse([1, 'x']).ok, false);
  assert.equal(schema.safeParse([1, 1]).issues[0].path, '');
  assert.equal(v.array(v.number()).safeParse([1, 'x']).issues[0].path, '1');
  assert.equal(v.array(v.string()).unique('id').safeParse([{ id: 1 }, { id: 1 }]).ok, false);
});

test('enum, literal, union, record, tuple, lazy and instance', () => {
  assert.equal(v.enum(['a', 'b']).parse('a'), 'a');
  assert.equal(v.enum(['a', 'b']).safeParse('c').ok, false);
  assert.deepEqual(v.enum(['a', 'b']).options, ['a', 'b']);
  assert.equal(v.literal(3).parse(3), 3);
  assert.equal(v.literal(3).safeParse(4).ok, false);

  const union = v.union([v.string(), v.number()]);
  assert.equal(union.parse('x'), 'x');
  assert.equal(union.parse(1), 1);
  assert.equal(union.safeParse(true).ok, false);

  assert.deepEqual(v.record(v.number()).parse({ a: 1 }), { a: 1 });
  assert.equal(v.record(v.number()).safeParse({ a: 'x' }).ok, false);
  assert.deepEqual(v.tuple([v.string(), v.number()]).parse(['a', 1]), ['a', 1]);
  assert.equal(v.tuple([v.string(), v.number()]).safeParse(['a']).ok, false);

  const node = v.lazy(() => v.object({ value: v.number(), next: node.optional() }));
  assert.equal(node.parse({ value: 1, next: { value: 2 } }).next.value, 2);

  assert.ok(v.instance(Date).parse(new Date()) instanceof Date);
  assert.equal(v.instance(Date).safeParse('2020-01-01').ok, false);
});

test('refine and transform compose, and only run on valid input', () => {
  let calls = 0;
  const schema = v
    .string()
    .transform((value) => {
      calls += 1;
      return value.toUpperCase();
    })
    .refine((value) => value.startsWith('A'), 'Must start with A');
  assert.equal(schema.parse('abc'), 'ABC');
  assert.equal(schema.safeParse('bcd').ok, false);
  assert.equal(calls, 2, 'transform runs for the valid and the refined-out value, not for type errors');
  assert.equal(v.number().safeParse('x').ok, false);
});

test('parse throws ValidationError with field errors', () => {
  const schema = v.object({ name: v.string().min(2), age: v.number().int() });
  assert.throws(
    () => schema.parse({ name: 'a', age: 'x' }),
    (error) => {
      assert.ok(error instanceof ValidationError);
      assert.equal(error.fieldErrors.name.length, 1);
      assert.equal(error.fieldErrors.age.length, 1);
      assert.match(error.message, /name/);
      return true;
    },
  );
});

test('issue helpers format consistently', () => {
  const issues = [
    { path: 'a', message: 'one', code: 'x', received: 'str' },
    { path: 'a', message: 'two', code: 'x' },
    { path: '', message: 'root', code: 'x' },
  ];
  assert.match(formatIssues(issues), /a: one \(received "str"\); a: two; \(root\): root/);
  assert.deepEqual(issuesToFieldErrors(issues), { a: ['one', 'two'], _: ['root'] });
  assert.deepEqual(firstFieldErrors(issues), { a: 'one', _: 'root' });
  assert.deepEqual(serializeIssues(issues), [
    { path: 'a', message: 'one', code: 'x' },
    { path: 'a', message: 'two', code: 'x' },
    { path: '', message: 'root', code: 'x' },
  ]);
  assert.equal(parseOr(v.number(), 'x', 9), 9);
  assert.equal(parseOr(v.number(), 4, 9), 4);
});

test('toJSONSchema describes the accepted shape', () => {
  const schema = v.object({
    id: v.string().uuid(),
    role: v.enum(['a', 'b']),
    tags: v.array(v.string()).optional(),
  });
  const json = schema.toJSONSchema();
  assert.equal(json.type, 'object');
  assert.equal(json.properties.id.format, undefined);
  assert.deepEqual(json.properties.role.enum, ['a', 'b']);
  assert.deepEqual(json.required.sort(), ['id', 'role']);
  assert.equal(json.properties.tags.type, 'array');
});

test('is() is a boolean shorthand and safeParse never throws', () => {
  const schema = v.object({ n: v.number() });
  assert.equal(schema.is({ n: 1 }), true);
  assert.equal(schema.is({ n: 'x' }), false);
  assert.doesNotThrow(() => schema.safeParse(Symbol('x')));
  assert.doesNotThrow(() => schema.safeParse(undefined));
});
