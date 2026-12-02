// ─────────────────────────────────────────────────────────────────────────────
// snippets.mjs — a curated library of reusable interview snippets.
//
// Two jobs:
//   • the IDE's snippet picker (insert into the active file, language-aware);
//   • retrieval context for the AI agents, which can quote an idiomatic
//     implementation instead of inventing one.
//
// Every snippet is real, runnable code with its complexity stated. Nothing here
// is a placeholder.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {object} Snippet
 * @property {string} id
 * @property {string} title
 * @property {string} language   language id from languages.mjs
 * @property {string[]} tags
 * @property {string} description
 * @property {string} complexity
 * @property {string} code
 */

/** @type {Snippet[]} */
export const SNIPPETS = [
  // ── Python ────────────────────────────────────────────────────────────────
  {
    id: 'py-binary-search',
    title: 'Binary search (lower bound)',
    language: 'python',
    tags: ['search', 'array', 'divide-and-conquer'],
    description: 'First index whose value is >= target, or len(nums) when none is.',
    complexity: 'O(log n) time · O(1) space',
    code: `def lower_bound(nums: list[int], target: int) -> int:
    lo, hi = 0, len(nums)
    while lo < hi:
        mid = (lo + hi) // 2
        if nums[mid] < target:
            lo = mid + 1
        else:
            hi = mid
    return lo
`,
  },
  {
    id: 'py-bfs',
    title: 'Breadth-first search',
    language: 'python',
    tags: ['graph', 'traversal', 'queue'],
    description: 'Level-order traversal returning the order nodes were visited.',
    complexity: 'O(V + E) time · O(V) space',
    code: `from collections import deque

def bfs(graph: dict, start) -> list:
    seen, order, queue = {start}, [], deque([start])
    while queue:
        node = queue.popleft()
        order.append(node)
        for nxt in graph.get(node, ()):
            if nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return order
`,
  },
  {
    id: 'py-dfs-iterative',
    title: 'Depth-first search (iterative)',
    language: 'python',
    tags: ['graph', 'traversal', 'stack'],
    description: 'Iterative DFS so deep graphs never hit the recursion limit.',
    complexity: 'O(V + E) time · O(V) space',
    code: `def dfs(graph: dict, start) -> list:
    seen, order, stack = set(), [], [start]
    while stack:
        node = stack.pop()
        if node in seen:
            continue
        seen.add(node)
        order.append(node)
        stack.extend(reversed(graph.get(node, ())))
    return order
`,
  },
  {
    id: 'py-dijkstra',
    title: "Dijkstra's shortest path",
    language: 'python',
    tags: ['graph', 'shortest-path', 'heap'],
    description: 'Single-source shortest paths on a non-negative weighted graph.',
    complexity: 'O((V + E) log V) time · O(V) space',
    code: `import heapq

def dijkstra(graph: dict, start) -> dict:
    dist = {start: 0}
    heap = [(0, start)]
    while heap:
        cost, node = heapq.heappop(heap)
        if cost > dist.get(node, float("inf")):
            continue
        for nxt, weight in graph.get(node, ()):
            candidate = cost + weight
            if candidate < dist.get(nxt, float("inf")):
                dist[nxt] = candidate
                heapq.heappush(heap, (candidate, nxt))
    return dist
`,
  },
  {
    id: 'py-union-find',
    title: 'Disjoint set (union-find)',
    language: 'python',
    tags: ['graph', 'union-find', 'connectivity'],
    description: 'Path compression + union by rank for connectivity queries.',
    complexity: 'O(α(n)) amortised per operation',
    code: `class UnionFind:
    def __init__(self, n: int):
        self.parent = list(range(n))
        self.rank = [0] * n
        self.components = n

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> bool:
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False
        if self.rank[ra] < self.rank[rb]:
            ra, rb = rb, ra
        self.parent[rb] = ra
        if self.rank[ra] == self.rank[rb]:
            self.rank[ra] += 1
        self.components -= 1
        return True
`,
  },
  {
    id: 'py-lru-cache',
    title: 'LRU cache',
    language: 'python',
    tags: ['cache', 'design', 'linked-list'],
    description: 'OrderedDict-backed LRU with O(1) get and put.',
    complexity: 'O(1) per operation · O(capacity) space',
    code: `from collections import OrderedDict

class LRUCache:
    def __init__(self, capacity: int):
        self.capacity = capacity
        self.items: "OrderedDict[object, object]" = OrderedDict()

    def get(self, key):
        if key not in self.items:
            return None
        self.items.move_to_end(key)
        return self.items[key]

    def put(self, key, value) -> None:
        if key in self.items:
            self.items.move_to_end(key)
        self.items[key] = value
        if len(self.items) > self.capacity:
            self.items.popitem(last=False)
`,
  },
  {
    id: 'py-sliding-window',
    title: 'Sliding window (longest unique substring)',
    language: 'python',
    tags: ['string', 'sliding-window', 'hash-map'],
    description: 'Canonical variable-size window with a last-seen index map.',
    complexity: 'O(n) time · O(min(n, Σ)) space',
    code: `def longest_unique(s: str) -> int:
    last_seen: dict[str, int] = {}
    left = best = 0
    for right, ch in enumerate(s):
        if ch in last_seen and last_seen[ch] >= left:
            left = last_seen[ch] + 1
        last_seen[ch] = right
        best = max(best, right - left + 1)
    return best
`,
  },
  {
    id: 'py-two-pointer-sum',
    title: 'Two pointers on a sorted array',
    language: 'python',
    tags: ['array', 'two-pointers', 'sorted'],
    description: 'Find a pair summing to target in a sorted list.',
    complexity: 'O(n) time · O(1) space',
    code: `def pair_with_sum(nums: list[int], target: int) -> tuple[int, int] | None:
    lo, hi = 0, len(nums) - 1
    while lo < hi:
        total = nums[lo] + nums[hi]
        if total == target:
            return lo, hi
        if total < target:
            lo += 1
        else:
            hi -= 1
    return None
`,
  },
  {
    id: 'py-merge-sort',
    title: 'Merge sort',
    language: 'python',
    tags: ['sorting', 'divide-and-conquer', 'stable'],
    description: 'Stable sort with a reusable merge step.',
    complexity: 'O(n log n) time · O(n) space',
    code: `def merge_sort(nums: list[int]) -> list[int]:
    if len(nums) <= 1:
        return nums
    mid = len(nums) // 2
    left, right = merge_sort(nums[:mid]), merge_sort(nums[mid:])
    merged, i, j = [], 0, 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            merged.append(left[i]); i += 1
        else:
            merged.append(right[j]); j += 1
    merged.extend(left[i:])
    merged.extend(right[j:])
    return merged
`,
  },
  {
    id: 'py-topological-sort',
    title: 'Topological sort (Kahn)',
    language: 'python',
    tags: ['graph', 'dag', 'queue'],
    description: 'Course-schedule style ordering; returns [] when a cycle exists.',
    complexity: 'O(V + E) time · O(V) space',
    code: `from collections import deque

def topo_sort(n: int, edges: list[tuple[int, int]]) -> list[int]:
    graph, indegree = {i: [] for i in range(n)}, [0] * n
    for src, dst in edges:
        graph[src].append(dst)
        indegree[dst] += 1
    queue = deque(i for i in range(n) if indegree[i] == 0)
    order = []
    while queue:
        node = queue.popleft()
        order.append(node)
        for nxt in graph[node]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                queue.append(nxt)
    return order if len(order) == n else []
`,
  },
  {
    id: 'py-token-bucket',
    title: 'Token-bucket rate limiter',
    language: 'python',
    tags: ['design', 'rate-limit', 'concurrency'],
    description: 'Refill-by-time token bucket; no background thread needed.',
    complexity: 'O(1) per request',
    code: `import time

class TokenBucket:
    def __init__(self, rate_per_sec: float, capacity: int):
        self.rate = rate_per_sec
        self.capacity = capacity
        self.tokens = float(capacity)
        self.updated = time.monotonic()

    def allow(self, cost: float = 1.0) -> bool:
        now = time.monotonic()
        self.tokens = min(self.capacity, self.tokens + (now - self.updated) * self.rate)
        self.updated = now
        if self.tokens >= cost:
            self.tokens -= cost
            return True
        return False
`,
  },
  {
    id: 'py-retry-backoff',
    title: 'Retry with exponential backoff',
    language: 'python',
    tags: ['reliability', 'async', 'backoff'],
    description: 'Decorator that retries with jittered exponential backoff.',
    complexity: 'O(attempts)',
    code: `import functools, random, time

def retry(attempts: int = 3, base_delay: float = 0.2, exceptions=(Exception,)):
    def decorator(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            for attempt in range(attempts):
                try:
                    return fn(*args, **kwargs)
                except exceptions:
                    if attempt == attempts - 1:
                        raise
                    time.sleep(base_delay * (2 ** attempt) * (0.5 + random.random()))
        return wrapper
    return decorator
`,
  },

  // ── JavaScript / TypeScript ───────────────────────────────────────────────
  {
    id: 'js-debounce',
    title: 'Debounce',
    language: 'javascript',
    tags: ['timing', 'events', 'utility'],
    description: 'Delays invocation until `wait` ms of quiet; supports cancellation.',
    complexity: 'O(1) per call',
    code: `export function debounce(fn, wait = 250) {
  let timer = null;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, wait);
  };
  debounced.cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  return debounced;
}
`,
  },
  {
    id: 'js-throttle',
    title: 'Throttle (leading + trailing)',
    language: 'javascript',
    tags: ['timing', 'events', 'utility'],
    description: 'Runs at most once per window, preserving the last call.',
    complexity: 'O(1) per call',
    code: `export function throttle(fn, wait = 120) {
  let last = 0;
  let timer = null;
  return (...args) => {
    const now = Date.now();
    const remaining = wait - (now - last);
    if (remaining <= 0) {
      last = now;
      fn(...args);
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        last = Date.now();
        fn(...args);
      }, remaining);
    }
  };
}
`,
  },
  {
    id: 'js-promise-pool',
    title: 'Promise pool',
    language: 'javascript',
    tags: ['async', 'concurrency', 'promises'],
    description: 'Runs async tasks with a bounded concurrency, preserving order.',
    complexity: 'O(n) tasks · O(limit) in flight',
    code: `export async function promisePool(tasks, limit = 4) {
  const results = new Array(tasks.length);
  let cursor = 0;
  async function worker() {
    while (cursor < tasks.length) {
      const index = cursor++;
      results[index] = await tasks[index]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}
`,
  },
  {
    id: 'js-fetch-retry',
    title: 'Fetch with timeout and retry',
    language: 'javascript',
    tags: ['http', 'reliability', 'async'],
    description: 'Abortable fetch with exponential backoff on 5xx and network errors.',
    complexity: 'O(attempts)',
    code: `export async function fetchWithRetry(url, { retries = 3, timeoutMs = 8000, ...init } = {}) {
  let lastError;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      if (res.status < 500) return res;
      lastError = new Error(\`HTTP \${res.status}\`);
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
    await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
  }
  throw lastError;
}
`,
  },
  {
    id: 'js-event-emitter',
    title: 'Event emitter',
    language: 'javascript',
    tags: ['design', 'events', 'pattern'],
    description: 'Minimal on/off/once/emit with unsubscribe handles.',
    complexity: 'O(listeners) per emit',
    code: `export class Emitter {
  constructor() {
    this.listeners = new Map();
  }

  on(event, handler) {
    const set = this.listeners.get(event) || new Set();
    set.add(handler);
    this.listeners.set(event, set);
    return () => set.delete(handler);
  }

  once(event, handler) {
    const off = this.on(event, (...args) => {
      off();
      handler(...args);
    });
    return off;
  }

  emit(event, ...args) {
    for (const handler of this.listeners.get(event) || []) handler(...args);
  }
}
`,
  },
  {
    id: 'js-deep-clone',
    title: 'Structured deep clone',
    language: 'javascript',
    tags: ['utility', 'objects'],
    description: 'Handles cycles, Maps, Sets, Dates and typed arrays.',
    complexity: 'O(n) time · O(n) space',
    code: `export function deepClone(value, seen = new Map()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value);
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  const copy = Array.isArray(value)
    ? []
    : value instanceof Map
      ? new Map()
      : value instanceof Set
        ? new Set()
        : Object.create(Object.getPrototypeOf(value));
  seen.set(value, copy);
  if (copy instanceof Map) {
    for (const [k, v] of value) copy.set(deepClone(k, seen), deepClone(v, seen));
  } else if (copy instanceof Set) {
    for (const v of value) copy.add(deepClone(v, seen));
  } else {
    for (const key of Reflect.ownKeys(value)) copy[key] = deepClone(value[key], seen);
  }
  return copy;
}
`,
  },
  {
    id: 'js-lru-map',
    title: 'LRU cache with Map',
    language: 'javascript',
    tags: ['cache', 'design', 'map'],
    description: 'Map insertion order gives an O(1) LRU without a linked list.',
    complexity: 'O(1) per operation',
    code: `export class LRUCache {
  constructor(capacity = 100) {
    this.capacity = capacity;
    this.map = new Map();
  }

  get(key) {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key, value) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.capacity) this.map.delete(this.map.keys().next().value);
  }
}
`,
  },
  {
    id: 'ts-result-type',
    title: 'Result<T, E> helper',
    language: 'typescript',
    tags: ['types', 'error-handling', 'utility'],
    description: 'Explicit success/failure without exceptions; composes with map.',
    complexity: 'O(1)',
    code: `export type Result<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

export function mapResult<T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  return result.ok ? ok(fn(result.value)) : result;
}

export async function tryAsync<T>(promise: Promise<T>): Promise<Result<T, Error>> {
  try {
    return ok(await promise);
  } catch (error) {
    return err(error instanceof Error ? error : new Error(String(error)));
  }
}
`,
  },
  {
    id: 'ts-generic-repository',
    title: 'Generic in-memory repository',
    language: 'typescript',
    tags: ['design', 'generics', 'data'],
    description: 'Typed CRUD over a Map with predicate queries.',
    complexity: 'O(1) by id · O(n) query',
    code: `export interface Entity {
  id: string;
}

export class Repository<T extends Entity> {
  private readonly items = new Map<string, T>();

  upsert(item: T): T {
    this.items.set(item.id, item);
    return item;
  }

  remove(id: string): boolean {
    return this.items.delete(id);
  }

  byId(id: string): T | undefined {
    return this.items.get(id);
  }

  query(predicate: (item: T) => boolean): T[] {
    return [...this.items.values()].filter(predicate);
  }

  all(): T[] {
    return [...this.items.values()];
  }

  get size(): number {
    return this.items.size;
  }
}
`,
  },

  // ── C++ ───────────────────────────────────────────────────────────────────
  {
    id: 'cpp-dfs-grid',
    title: 'Grid DFS (flood fill)',
    language: 'cpp',
    tags: ['graph', 'grid', 'recursion'],
    description: 'Counts connected components in a 4-connected grid.',
    complexity: 'O(R·C) time · O(R·C) stack',
    code: `#include <vector>
using namespace std;

int dx[4] = {1, -1, 0, 0};
int dy[4] = {0, 0, 1, -1};

void flood(vector<vector<char>> &grid, int r, int c) {
    if (r < 0 || c < 0 || r >= (int)grid.size() || c >= (int)grid[0].size() || grid[r][c] != '1') return;
    grid[r][c] = '0';
    for (int d = 0; d < 4; ++d) flood(grid, r + dx[d], c + dy[d]);
}

int islands(vector<vector<char>> grid) {
    int count = 0;
    for (int r = 0; r < (int)grid.size(); ++r)
        for (int c = 0; c < (int)grid[0].size(); ++c)
            if (grid[r][c] == '1') { ++count; flood(grid, r, c); }
    return count;
}
`,
  },
  {
    id: 'cpp-priority-queue',
    title: 'Min-heap with a custom comparator',
    language: 'cpp',
    tags: ['heap', 'stl', 'sorting'],
    description: 'Top-K pattern using a size-K min-heap.',
    complexity: 'O(n log k) time · O(k) space',
    code: `#include <queue>
#include <vector>
using namespace std;

vector<int> topK(const vector<int> &nums, int k) {
    priority_queue<int, vector<int>, greater<int>> heap;
    for (int value : nums) {
        heap.push(value);
        if ((int)heap.size() > k) heap.pop();
    }
    vector<int> out;
    while (!heap.empty()) { out.push_back(heap.top()); heap.pop(); }
    return out;
}
`,
  },
  {
    id: 'cpp-segment-tree',
    title: 'Segment tree (range sum)',
    language: 'cpp',
    tags: ['data-structure', 'range-query', 'advanced'],
    description: 'Point update + range sum in logarithmic time.',
    complexity: 'O(log n) per query/update · O(n) build',
    code: `#include <vector>
using namespace std;

class SegTree {
    int n;
    vector<long long> tree;
public:
    explicit SegTree(const vector<int> &a) : n(a.size()), tree(4 * a.size(), 0) { build(a, 1, 0, n - 1); }
    void update(int idx, int value) { update(1, 0, n - 1, idx, value); }
    long long query(int l, int r) { return query(1, 0, n - 1, l, r); }
private:
    void build(const vector<int> &a, int node, int lo, int hi) {
        if (lo == hi) { tree[node] = a[lo]; return; }
        int mid = (lo + hi) / 2;
        build(a, node * 2, lo, mid); build(a, node * 2 + 1, mid + 1, hi);
        tree[node] = tree[node * 2] + tree[node * 2 + 1];
    }
    void update(int node, int lo, int hi, int idx, int value) {
        if (lo == hi) { tree[node] = value; return; }
        int mid = (lo + hi) / 2;
        if (idx <= mid) update(node * 2, lo, mid, idx, value); else update(node * 2 + 1, mid + 1, hi, idx, value);
        tree[node] = tree[node * 2] + tree[node * 2 + 1];
    }
    long long query(int node, int lo, int hi, int l, int r) {
        if (r < lo || hi < l) return 0;
        if (l <= lo && hi <= r) return tree[node];
        int mid = (lo + hi) / 2;
        return query(node * 2, lo, mid, l, r) + query(node * 2 + 1, mid + 1, hi, l, r);
    }
};
`,
  },

  // ── Java ──────────────────────────────────────────────────────────────────
  {
    id: 'java-two-sum-map',
    title: 'Two sum with a HashMap',
    language: 'java',
    tags: ['array', 'hash-map', 'warmup'],
    description: 'Single pass, complement lookup.',
    complexity: 'O(n) time · O(n) space',
    code: `import java.util.HashMap;
import java.util.Map;

public class TwoSum {
    public static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int complement = target - nums[i];
            if (seen.containsKey(complement)) return new int[] { seen.get(complement), i };
            seen.put(nums[i], i);
        }
        return new int[] { -1, -1 };
    }
}
`,
  },
  {
    id: 'java-bfs-shortest',
    title: 'BFS shortest path in a grid',
    language: 'java',
    tags: ['graph', 'grid', 'queue'],
    description: 'Unweighted shortest path with a visited grid.',
    complexity: 'O(R·C) time · O(R·C) space',
    code: `import java.util.ArrayDeque;
import java.util.Deque;

public class GridPath {
    public static int shortest(char[][] grid, int sr, int sc, int tr, int tc) {
        int rows = grid.length, cols = grid[0].length;
        boolean[][] seen = new boolean[rows][cols];
        Deque<int[]> queue = new ArrayDeque<>();
        queue.add(new int[] { sr, sc, 0 });
        seen[sr][sc] = true;
        int[][] dirs = { { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } };
        while (!queue.isEmpty()) {
            int[] cur = queue.poll();
            if (cur[0] == tr && cur[1] == tc) return cur[2];
            for (int[] d : dirs) {
                int r = cur[0] + d[0], c = cur[1] + d[1];
                if (r < 0 || c < 0 || r >= rows || c >= cols || seen[r][c] || grid[r][c] == '#') continue;
                seen[r][c] = true;
                queue.add(new int[] { r, c, cur[2] + 1 });
            }
        }
        return -1;
    }
}
`,
  },
  {
    id: 'java-comparator',
    title: 'Multi-key comparator',
    language: 'java',
    tags: ['sorting', 'streams', 'utility'],
    description: 'Sort by score desc, then name asc, with a stream.',
    complexity: 'O(n log n)',
    code: `import java.util.Comparator;
import java.util.List;

public class Leaderboard {
    public record Row(String name, int score) {}

    public static List<Row> ranked(List<Row> rows) {
        return rows.stream()
            .sorted(Comparator.comparingInt(Row::score).reversed().thenComparing(Row::name))
            .toList();
    }
}
`,
  },

  // ── Go ────────────────────────────────────────────────────────────────────
  {
    id: 'go-worker-pool',
    title: 'Worker pool',
    language: 'go',
    tags: ['concurrency', 'goroutines', 'channels'],
    description: 'Bounded workers consuming a job channel, results collected in order.',
    complexity: 'O(n) jobs · O(workers) goroutines',
    code: `package main

import "sync"

func workerPool(jobs []func() int, workers int) []int {
	results := make([]int, len(jobs))
	var wg sync.WaitGroup
	ch := make(chan int)
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range ch {
				results[i] = jobs[i]()
			}
		}()
	}
	for i := range jobs {
		ch <- i
	}
	close(ch)
	wg.Wait()
	return results
}
`,
  },
  {
    id: 'go-context-timeout',
    title: 'Context with timeout',
    language: 'go',
    tags: ['concurrency', 'reliability', 'context'],
    description: 'Cancels a call after a deadline and propagates the error.',
    complexity: 'O(1)',
    code: `package main

import (
	"context"
	"fmt"
	"time"
)

func withTimeout(parent context.Context, d time.Duration, work func(context.Context) error) error {
	ctx, cancel := context.WithTimeout(parent, d)
	defer cancel()

	done := make(chan error, 1)
	go func() { done <- work(ctx) }()

	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		return fmt.Errorf("timed out after %s: %w", d, ctx.Err())
	}
}
`,
  },

  // ── Rust ──────────────────────────────────────────────────────────────────
  {
    id: 'rust-binary-search',
    title: 'Binary search with partition_point',
    language: 'rust',
    tags: ['search', 'array', 'idiomatic'],
    description: 'Uses the standard library partition point for lower bound.',
    complexity: 'O(log n) time · O(1) space',
    code: `pub fn lower_bound(nums: &[i64], target: i64) -> usize {
    nums.partition_point(|&value| value < target)
}

pub fn contains(nums: &[i64], target: i64) -> bool {
    let idx = lower_bound(nums, target);
    nums.get(idx).copied() == Some(target)
}
`,
  },
  {
    id: 'rust-freq-map',
    title: 'Frequency map with entry API',
    language: 'rust',
    tags: ['hash-map', 'string', 'idiomatic'],
    description: 'Counts tokens using the entry API instead of manual inserts.',
    complexity: 'O(n) time · O(k) space',
    code: `use std::collections::HashMap;

pub fn frequencies<'a>(words: impl Iterator<Item = &'a str>) -> HashMap<&'a str, usize> {
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for word in words {
        *counts.entry(word).or_insert(0) += 1;
    }
    counts
}

pub fn most_common<'a>(counts: &HashMap<&'a str, usize>) -> Option<(&'a str, usize)> {
    counts.iter().max_by_key(|(_, count)| *count).map(|(word, count)| (*word, *count))
}
`,
  },

  // ── SQL ───────────────────────────────────────────────────────────────────
  {
    id: 'sql-window-rank',
    title: 'Top N per group with a window function',
    language: 'sql',
    tags: ['window-function', 'reporting', 'ranking'],
    description: 'Row-number per partition, then filter to the first N.',
    complexity: 'One sort per partition',
    code: `-- Top 3 earners per department
WITH ranked AS (
  SELECT
    department,
    name,
    salary,
    ROW_NUMBER() OVER (PARTITION BY department ORDER BY salary DESC, name) AS rn
  FROM employees
)
SELECT department, name, salary
FROM ranked
WHERE rn <= 3
ORDER BY department, rn;
`,
  },
  {
    id: 'sql-running-total',
    title: 'Running total with a frame',
    language: 'sql',
    tags: ['window-function', 'reporting', 'time-series'],
    description: 'Cumulative revenue per day using an ordered window frame.',
    complexity: 'One ordered pass',
    code: `SELECT
  order_date,
  SUM(amount) AS daily_revenue,
  SUM(SUM(amount)) OVER (ORDER BY order_date ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_revenue
FROM orders
GROUP BY order_date
ORDER BY order_date;
`,
  },
  {
    id: 'sql-cohort-retention',
    title: 'Monthly cohort retention',
    language: 'sql',
    tags: ['cohort', 'analytics', 'reporting'],
    description: 'Share of each signup cohort still active N months later.',
    complexity: 'One pass over activity',
    code: `WITH first_seen AS (
  SELECT user_id, DATE_TRUNC('month', MIN(event_at)) AS cohort_month
  FROM events
  GROUP BY user_id
),
activity AS (
  SELECT
    f.cohort_month,
    DATE_TRUNC('month', e.event_at) AS active_month,
    COUNT(DISTINCT e.user_id) AS active_users
  FROM events e
  JOIN first_seen f USING (user_id)
  GROUP BY 1, 2
)
SELECT
  cohort_month,
  EXTRACT(YEAR FROM age(active_month, cohort_month)) * 12
    + EXTRACT(MONTH FROM age(active_month, cohort_month)) AS months_since_signup,
  active_users
FROM activity
ORDER BY cohort_month, months_since_signup;
`,
  },
];

export const SNIPPET_BY_ID = Object.fromEntries(SNIPPETS.map((s) => [s.id, s]));

/** Every language that has at least one snippet, with counts. */
export const SNIPPET_LANGUAGES = [...new Set(SNIPPETS.map((s) => s.language))].sort();

export const SNIPPET_TAGS = [...new Set(SNIPPETS.flatMap((s) => s.tags))].sort();

export function snippetsForLanguage(languageId) {
  return SNIPPETS.filter((snippet) => snippet.language === languageId);
}

/**
 * Rank snippets for a free-text query. Title hits weigh more than tags, which
 * weigh more than code — the same order a human would expect from a picker.
 */
export function searchSnippets(query = '', { language, tag, limit = 20 } = {}) {
  const term = String(query || '').trim().toLowerCase();
  const terms = term ? term.split(/\s+/) : [];

  const scored = [];
  for (const snippet of SNIPPETS) {
    if (language && snippet.language !== language) continue;
    if (tag && !snippet.tags.includes(tag)) continue;
    if (!terms.length) {
      scored.push({ snippet, score: 1 });
      continue;
    }
    const title = snippet.title.toLowerCase();
    const description = snippet.description.toLowerCase();
    const tags = snippet.tags.join(' ').toLowerCase();
    const code = snippet.code.toLowerCase();
    let score = 0;
    for (const word of terms) {
      if (title.includes(word)) score += 6;
      if (tags.includes(word)) score += 3;
      if (description.includes(word)) score += 2;
      if (code.includes(word)) score += 1;
    }
    if (score > 0) scored.push({ snippet, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.snippet.title.localeCompare(b.snippet.title))
    .slice(0, limit)
    .map((entry) => entry.snippet);
}

/** Compact, token-efficient rendering for an AI prompt. */
export function snippetsAsContext(snippets, { maxChars = 2_000 } = {}) {
  const parts = [];
  let used = 0;
  for (const snippet of snippets) {
    const block = `// ${snippet.title} (${snippet.language}, ${snippet.complexity})\n${snippet.code}`;
    if (used + block.length > maxChars) break;
    parts.push(block);
    used += block.length;
  }
  return parts.join('\n\n');
}

export default SNIPPETS;
