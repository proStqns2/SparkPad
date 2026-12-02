// Cross-runtime helpers used in the browser and the Node engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  noop,
  identity,
  compose,
  pipe,
  clamp,
  lerp,
  remap,
  range,
  chunk,
  unique,
  groupBy,
  sortBy,
  pick,
  omit,
  deepEqual,
  deepClone,
  deepMerge,
  get,
  set,
  hashString,
  slugify,
  uid,
  uuid,
  safeJsonParse,
  debounce,
  throttle,
  memoize,
  sleep,
  retry,
  withTimeout,
  shuffle,
  randomChoice,
  fuzzyIncludes,
  formatBytes,
  formatDuration,
  truncateMiddle,
  isPlainObject,
  tryAsync,
} from '../fn.mjs';

test('small math, collection and object helpers are deterministic', () => {
  assert.equal(noop(), undefined);
  assert.equal(identity('x'), 'x');
  assert.equal(compose((x) => x + 1, (x) => x * 2)(3), 7);
  assert.equal(pipe((x) => x * 2, (x) => x + 1)(3), 7);
  assert.equal(clamp(9, 0, 5), 5);
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.equal(remap(5, 0, 10, 0, 100), 50);
  assert.deepEqual(range(1, 5), [1, 2, 3, 4]);
  assert.deepEqual(range(5, 0, -2), [5, 3, 1]);
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(unique([1, 1, 2]), [1, 2]);
  assert.deepEqual(unique([{ id: 1 }, { id: 1 }, { id: 2 }], 'id').map((x) => x.id), [1, 2]);
  assert.equal(groupBy([{ k: 'a' }, { k: 'b' }, { k: 'a' }], 'k').get('a').length, 2);
  assert.deepEqual(sortBy([{ n: 2 }, { n: 1 }], 'n').map((x) => x.n), [1, 2]);
  assert.deepEqual(pick({ a: 1, b: 2 }, ['b']), { b: 2 });
  assert.deepEqual(omit({ a: 1, b: 2 }, ['a']), { b: 2 });
});

test('deep equality, cloning, merge and safe dotted paths handle cycles and collections', () => {
  const shared = { value: 1 };
  const cyclic = { shared, list: [shared] };
  cyclic.self = cyclic;
  const clone = deepClone(cyclic);
  assert.notEqual(clone, cyclic);
  assert.equal(clone.self, clone);
  assert.equal(clone.shared, clone.list[0]);
  assert.equal(deepEqual({ a: [1, 2] }, { a: [1, 2] }), true);
  assert.equal(deepEqual(new Set([1, 2]), new Set([1, 2])), true);
  assert.equal(deepEqual(new Map([['x', 1]]), new Map([['x', 1]])), true);

  const map = new Map([['x', { count: 1 }]]);
  const mapClone = deepClone(map);
  assert.notEqual(mapClone, map);
  assert.notEqual(mapClone.get('x'), map.get('x'));
  const merged = deepMerge({ a: { x: 1 }, list: [1] }, { a: { y: 2 }, list: [2] });
  assert.deepEqual(merged, { a: { x: 1, y: 2 }, list: [2] });

  const obj = {};
  set(obj, 'a.b.0.value', 3);
  assert.equal(get(obj, 'a.b.0.value'), 3);
  assert.equal(get(obj, 'a.missing', 'fallback'), 'fallback');
});

test('ids, hashes, parsing, search and formatters have stable output', () => {
  assert.equal(hashString('stable'), hashString('stable'));
  assert.equal(slugify('Crème Brûlée / API'), 'creme-brulee-api');
  assert.equal(uid(20).length, 20);
  assert.match(uuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.deepEqual(safeJsonParse('{"ok":true}'), { ok: true });
  assert.equal(safeJsonParse('{bad', 9), 9);
  assert.equal(fuzzyIncludes('École', 'ecole'), true);
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatDuration(3725), '1h 02m 05s');
  assert.equal(truncateMiddle('abcdefghijklmnop', 9).length, 9);
  assert.equal(isPlainObject({}), true);
  assert.equal(isPlainObject([]), false);
  assert.equal(randomChoice([], () => 0), undefined);
  assert.deepEqual(shuffle([1, 2, 3], () => 0), [2, 3, 1]);
});

test('debounce, throttle, retry, timeout and tryAsync cover async control flow', async () => {
  const debouncedValues = [];
  const debounced = debounce((value) => debouncedValues.push(value), 15);
  debounced(1);
  debounced(2);
  await sleep(25);
  assert.deepEqual(debouncedValues, [2]);
  debounced(3);
  debounced.flush();
  assert.deepEqual(debouncedValues, [2, 3]);
  debounced(4);
  debounced.cancel();
  await sleep(20);
  assert.deepEqual(debouncedValues, [2, 3]);

  const calls = [];
  const throttled = throttle((value) => calls.push(value), 15);
  throttled('leading');
  throttled('trailing');
  await sleep(25);
  assert.deepEqual(calls, ['leading', 'trailing']);

  let tries = 0;
  const value = await retry(async () => {
    tries += 1;
    if (tries < 3) throw new Error('temporary');
    return 'ok';
  }, { attempts: 3, baseDelayMs: 0 });
  assert.equal(value, 'ok');
  assert.equal(tries, 3);
  assert.equal(await withTimeout(Promise.resolve(4), 50), 4);
  await assert.rejects(withTimeout(new Promise(() => {}), 5, 'late'), { name: 'TimeoutError', message: 'late' });
  assert.deepEqual(await tryAsync(async () => 8), [null, 8]);
  const [error, result] = await tryAsync(async () => { throw new Error('no'); });
  assert.equal(error.message, 'no');
  assert.equal(result, null);
});

test('memoize caches by key, evicts oldest and can be cleared', () => {
  let calls = 0;
  const fn = memoize((value) => { calls += 1; return value * 2; }, { max: 2 });
  assert.equal(fn(2), 4);
  assert.equal(fn(2), 4);
  assert.equal(calls, 1);
  fn(3);
  fn(4);
  fn(2);
  assert.equal(calls, 4, 'the oldest entry was evicted');
  fn.clear();
  fn(2);
  assert.equal(calls, 5);
});
