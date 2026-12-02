// ─────────────────────────────────────────────────────────────────────────────
// problem-solutions.mjs — reference solutions and metadata that complete the
// problem bank.
//
// Two jobs:
//   • practice mode: the "Solution" tab shows an approach, the complexity and
//     a working implementation;
//   • the test suite runs every reference solution against its test cases, so a
//     wrong expected output in the bank fails CI instead of shipping.
//
// Solutions follow the same stdin → stdout contract as the boilerplates.
// ─────────────────────────────────────────────────────────────────────────────

/** Reference solutions keyed by problem id. */
export const REFERENCE_SOLUTIONS = {
  'longest-substring-without-repeating-characters': {
    approach: 'Sliding window with a last-seen index map. When a character repeats inside the window, jump the left edge past its previous occurrence.',
    complexity: 'O(n) time · O(min(n, Σ)) space',
    python: `import sys

def longest_unique(s: str) -> int:
    last_seen = {}
    left = best = 0
    for right, ch in enumerate(s):
        if ch in last_seen and last_seen[ch] >= left:
            left = last_seen[ch] + 1
        last_seen[ch] = right
        best = max(best, right - left + 1)
    return best

if __name__ == "__main__":
    print(longest_unique(sys.stdin.read().strip()))
`,
    javascript: `function longestUnique(s) {
  const lastSeen = new Map();
  let left = 0;
  let best = 0;
  for (let right = 0; right < s.length; right += 1) {
    const ch = s[right];
    if (lastSeen.has(ch) && lastSeen.get(ch) >= left) left = lastSeen.get(ch) + 1;
    lastSeen.set(ch, right);
    best = Math.max(best, right - left + 1);
  }
  return best;
}

process.stdout.write(String(longestUnique(require('fs').readFileSync(0, 'utf8').trim())));
`,
  },

  'group-anagrams': {
    approach: 'Bucket words by a canonical signature — the sorted letters — in one pass, then emit the buckets in first-appearance order.',
    complexity: 'O(n · k log k) time · O(n · k) space',
    python: `import sys
from collections import defaultdict

def group_anagrams(words):
    buckets = defaultdict(list)
    for word in words:
        buckets["".join(sorted(word))].append(word)
    return list(buckets.values())

if __name__ == "__main__":
    words = sys.stdin.read().split()
    for group in group_anagrams(words):
        print(" ".join(group))
`,
    javascript: `function groupAnagrams(words) {
  const buckets = new Map();
  for (const word of words) {
    const key = word.split('').sort().join('');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(word);
  }
  return [...buckets.values()];
}

const words = require('fs').readFileSync(0, 'utf8').split(/\\s+/).filter(Boolean);
process.stdout.write(groupAnagrams(words).map((group) => group.join(' ')).join('\\n'));
`,
  },

  'binary-search': {
    approach: 'Classic lower-bound loop: keep the answer inside [lo, hi) and halve until the range is empty.',
    complexity: 'O(log n) time · O(1) space',
    python: `import sys

def lower_bound(nums, target):
    lo, hi = 0, len(nums)
    while lo < hi:
        mid = (lo + hi) // 2
        if nums[mid] < target:
            lo = mid + 1
        else:
            hi = mid
    return lo if lo < len(nums) else -1

if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    nums = [int(x) for x in lines[0].split()] if lines and lines[0].strip() else []
    target = int(lines[1]) if len(lines) > 1 else 0
    print(lower_bound(nums, target))
`,
    javascript: `function lowerBound(nums, target) {
  let lo = 0;
  let hi = nums.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (nums[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo < nums.length ? lo : -1;
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const nums = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const target = Number(lines[1] || 0);
process.stdout.write(String(lowerBound(nums, target)));
`,
  },

  'flatten-nested-array': {
    approach: 'Explicit stack, children pushed in reverse so the leftmost element is processed first. Iterative to survive deep nesting.',
    complexity: 'O(n) time · O(depth) space',
    python: `import json
import sys

def flatten(items):
    out = []
    stack = [items]
    while stack:
        current = stack.pop()
        if isinstance(current, list):
            stack.extend(reversed(current))
        else:
            out.append(current)
    return out

if __name__ == "__main__":
    data = json.loads(sys.stdin.read() or "[]")
    print(" ".join(str(x) for x in flatten(data)))
`,
    javascript: `function flatten(items) {
  const out = [];
  const stack = [items];
  while (stack.length) {
    const current = stack.pop();
    if (Array.isArray(current)) {
      for (let i = current.length - 1; i >= 0; i -= 1) stack.push(current[i]);
    } else {
      out.push(current);
    }
  }
  return out;
}

const data = JSON.parse(require('fs').readFileSync(0, 'utf8') || '[]');
process.stdout.write(flatten(data).join(' '));
`,
  },

  'kth-largest-element': {
    approach: 'Size-k min-heap: push every value, pop when the heap exceeds k. The root is then the k-th largest.',
    complexity: 'O(n log k) time · O(k) space',
    python: `import heapq
import sys

def kth_largest(nums, k):
    heap = []
    for value in nums:
        heapq.heappush(heap, value)
        if len(heap) > k:
            heapq.heappop(heap)
    return heap[0] if heap else 0

if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    nums = [int(x) for x in lines[0].split()] if lines and lines[0].strip() else []
    k = int(lines[1]) if len(lines) > 1 else 1
    print(kth_largest(nums, k))
`,
    javascript: `function kthLargest(nums, k) {
  const heap = [];
  const push = (value) => {
    heap.push(value);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent] <= heap[i]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < heap.length && heap[l] < heap[smallest]) smallest = l;
        if (r < heap.length && heap[r] < heap[smallest]) smallest = r;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };
  for (const value of nums) {
    push(value);
    if (heap.length > k) pop();
  }
  return heap.length ? heap[0] : 0;
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const nums = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const k = Number(lines[1] || 1);
process.stdout.write(String(kthLargest(nums, k)));
`,
  },

  'number-of-islands': {
    approach: 'Scan for unvisited land; each one starts an island, and an iterative flood fill sinks it so it is never counted twice.',
    complexity: 'O(rows · cols) time · O(rows · cols) space',
    python: `import sys

def count_islands(grid):
    if not grid:
        return 0
    rows, cols = len(grid), len(grid[0])
    count = 0
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] != "1":
                continue
            count += 1
            stack = [(r, c)]
            grid[r][c] = "0"
            while stack:
                y, x = stack.pop()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < rows and 0 <= nx < cols and grid[ny][nx] == "1":
                        grid[ny][nx] = "0"
                        stack.append((ny, nx))
    return count

if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    rows, cols = (int(x) for x in lines[0].split())
    grid = [list(lines[1 + r].strip()) for r in range(rows)]
    print(count_islands(grid))
`,
    javascript: `function countIslands(grid) {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  let count = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (grid[r][c] !== '1') continue;
      count += 1;
      const stack = [[r, c]];
      grid[r][c] = '0';
      while (stack.length) {
        const [y, x] = stack.pop();
        for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ny = y + dy;
          const nx = x + dx;
          if (ny >= 0 && nx >= 0 && ny < rows && nx < cols && grid[ny][nx] === '1') {
            grid[ny][nx] = '0';
            stack.push([ny, nx]);
          }
        }
      }
    }
  }
  return count;
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const [rows] = lines[0].split(/\\s+/).map(Number);
const grid = [];
for (let r = 0; r < rows; r += 1) grid.push((lines[1 + r] || '').trim().split(''));
process.stdout.write(String(countIslands(grid)));
`,
  },

  'debounce-throttle': {
    approach: 'Debounce fires `wait` after the last call of a burst; a call at or before that instant cancels it. Throttle tracks the last fire time and fires when the gap reaches `wait`.',
    complexity: 'O(n) time · O(n) output',
    python: `import sys

def debounce(times, wait):
    if not times:
        return []
    fires = []
    for i, t in enumerate(times):
        is_last = i == len(times) - 1
        if is_last or times[i + 1] - t > wait:
            fires.append(t + wait)
    return fires

def throttle(times, wait):
    fires = []
    last = None
    for t in times:
        if last is None or t - last >= wait:
            fires.append(t)
            last = t
    return fires

if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    times = [int(x) for x in lines[0].split()] if lines and lines[0].strip() else []
    wait = int(lines[1]) if len(lines) > 1 else 0
    print(" ".join(str(t) for t in debounce(times, wait)))
    print(" ".join(str(t) for t in throttle(times, wait)))
`,
    javascript: `function debounce(times, wait) {
  const fires = [];
  for (let i = 0; i < times.length; i += 1) {
    const isLast = i === times.length - 1;
    if (isLast || times[i + 1] - times[i] > wait) fires.push(times[i] + wait);
  }
  return fires;
}

function throttle(times, wait) {
  const fires = [];
  let last = null;
  for (const t of times) {
    if (last === null || t - last >= wait) {
      fires.push(t);
      last = t;
    }
  }
  return fires;
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const times = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const wait = Number(lines[1] || 0);
console.log(debounce(times, wait).join(' '));
console.log(throttle(times, wait).join(' '));
`,
  },

  'promise-pool': {
    approach: 'Discrete-event simulation: keep the running tasks in a min-heap ordered by (finish time, index) and start the next task whenever a slot frees.',
    complexity: 'O(n log limit) time · O(limit) space',
    python: `import heapq
import sys

def completion_order(durations, limit):
    heap = []
    order = []
    cursor = 0
    now = 0
    while cursor < len(durations) or heap:
        while cursor < len(durations) and len(heap) < limit:
            heapq.heappush(heap, (now + durations[cursor], cursor))
            cursor += 1
        finish, index = heapq.heappop(heap)
        now = finish
        order.append(index)
    return order

if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    durations = [int(x) for x in lines[0].split()] if lines and lines[0].strip() else []
    limit = int(lines[1]) if len(lines) > 1 else 1
    print(" ".join(str(i) for i in completion_order(durations, limit)))
`,
    javascript: `function completionOrder(durations, limit) {
  const order = [];
  const running = [];
  let cursor = 0;
  let now = 0;
  while (cursor < durations.length || running.length) {
    while (cursor < durations.length && running.length < limit) {
      running.push({ finish: now + durations[cursor], index: cursor });
      cursor += 1;
    }
    running.sort((a, b) => a.finish - b.finish || a.index - b.index);
    const next = running.shift();
    now = next.finish;
    order.push(next.index);
  }
  return order;
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const durations = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const limit = Number(lines[1] || 1);
process.stdout.write(completionOrder(durations, limit).join(' '));
`,
  },

  'min-stack': {
    approach: 'Store (value, running minimum) pairs so every query is a lookup on the top frame.',
    complexity: 'O(1) per operation · O(n) space',
    python: `import sys

class MinStack:
    def __init__(self):
        self.frames = []

    def push(self, value):
        current_min = value if not self.frames else min(value, self.frames[-1][1])
        self.frames.append((value, current_min))

    def pop(self):
        if self.frames:
            self.frames.pop()

    def top(self):
        return self.frames[-1][0] if self.frames else None

    def get_min(self):
        return self.frames[-1][1] if self.frames else None

if __name__ == "__main__":
    stack = MinStack()
    out = []
    for line in sys.stdin.read().splitlines():
        parts = line.split()
        if not parts:
            continue
        if parts[0] == "push":
            stack.push(int(parts[1]))
        elif parts[0] == "pop":
            stack.pop()
        elif parts[0] == "top":
            value = stack.top()
            out.append("empty" if value is None else str(value))
        elif parts[0] == "min":
            value = stack.get_min()
            out.append("empty" if value is None else str(value))
    print("\\n".join(out))
`,
    javascript: `class MinStack {
  constructor() {
    this.frames = [];
  }
  push(value) {
    const currentMin = this.frames.length ? Math.min(value, this.frames[this.frames.length - 1][1]) : value;
    this.frames.push([value, currentMin]);
  }
  pop() {
    this.frames.pop();
  }
  top() {
    return this.frames.length ? this.frames[this.frames.length - 1][0] : null;
  }
  getMin() {
    return this.frames.length ? this.frames[this.frames.length - 1][1] : null;
  }
}

const stack = new MinStack();
const out = [];
for (const line of require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/)) {
  const parts = line.trim().split(/\\s+/);
  if (!parts[0]) continue;
  if (parts[0] === 'push') stack.push(Number(parts[1]));
  else if (parts[0] === 'pop') stack.pop();
  else if (parts[0] === 'top') out.push(stack.top() === null ? 'empty' : String(stack.top()));
  else if (parts[0] === 'min') out.push(stack.getMin() === null ? 'empty' : String(stack.getMin()));
}
process.stdout.write(out.join('\\n'));
`,
  },

  'serialize-binary-tree': {
    approach: 'Preorder traversal that writes `#` for every missing child; the null markers make the encoding unambiguous and trivially decodable.',
    complexity: 'O(n) time · O(n) space',
    python: `import json
import sys

class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right

def build(level):
    if not level or level[0] is None:
        return None
    root = TreeNode(level[0])
    queue, index = [root], 1
    while queue and index < len(level):
        node = queue.pop(0)
        if index < len(level) and level[index] is not None:
            node.left = TreeNode(level[index])
            queue.append(node.left)
        index += 1
        if index < len(level) and level[index] is not None:
            node.right = TreeNode(level[index])
            queue.append(node.right)
        index += 1
    return root

def serialize(root):
    out = []
    def walk(node):
        if node is None:
            out.append("#")
            return
        out.append(str(node.val))
        walk(node.left)
        walk(node.right)
    walk(root)
    return ",".join(out)

if __name__ == "__main__":
    level = json.loads(sys.stdin.read() or "[]")
    print(serialize(build(level)))
`,
    javascript: `class TreeNode {
  constructor(val, left = null, right = null) {
    this.val = val;
    this.left = left;
    this.right = right;
  }
}

function build(level) {
  if (!level.length || level[0] === null) return null;
  const root = new TreeNode(level[0]);
  const queue = [root];
  let index = 1;
  while (queue.length && index < level.length) {
    const node = queue.shift();
    if (index < level.length && level[index] !== null) {
      node.left = new TreeNode(level[index]);
      queue.push(node.left);
    }
    index += 1;
    if (index < level.length && level[index] !== null) {
      node.right = new TreeNode(level[index]);
      queue.push(node.right);
    }
    index += 1;
  }
  return root;
}

function serialize(root) {
  const out = [];
  const walk = (node) => {
    if (node === null) {
      out.push('#');
      return;
    }
    out.push(String(node.val));
    walk(node.left);
    walk(node.right);
  };
  walk(root);
  return out.join(',');
}

const level = JSON.parse(require('fs').readFileSync(0, 'utf8') || '[]');
process.stdout.write(serialize(build(level)));
`,
  },

  'top-earners-per-department': {
    approach: 'ROW_NUMBER() partitioned by department, ordered by salary desc then name, filtered to rn <= 3 in an outer query.',
    complexity: 'One sort per department',
    sql: `WITH ranked AS (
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
ORDER BY department, salary DESC, name;`,
  },

  'monthly-active-users': {
    approach: 'Truncate the timestamp to the month and count distinct users per bucket.',
    complexity: 'One pass with a distinct hash aggregate',
    sql: `SELECT
  DATE_TRUNC('month', event_at) AS month,
  COUNT(DISTINCT user_id) AS active_users
FROM events
GROUP BY 1
ORDER BY 1;`,
  },
};

/**
 * Extra metadata for the original eight problems: where they are asked and
 * what to follow up with. Kept separate so the original bank file stays the
 * single source of truth for statements and boilerplates.
 */
export const PROBLEM_EXTRAS = {
  'valid-parentheses': {
    companies: ['Google', 'Amazon', 'Bloomberg'],
    followUps: ['What if the input can contain other characters?', 'How would you validate an entire source file with this?'],
  },
  'merge-intervals': {
    companies: ['Meta', 'Salesforce', 'Uber'],
    followUps: ['What if intervals arrive as a stream?', 'How would you find the total covered length?'],
  },
  'lru-cache': {
    companies: ['Amazon', 'Microsoft', 'Netflix'],
    followUps: ['How do you make it thread-safe?', 'How would you shard it across processes?'],
  },
  'two-sum': {
    companies: ['Google', 'Apple', 'Adobe'],
    followUps: ['What if the array is sorted?', 'How do you return every pair rather than one?'],
  },
  'binary-tree-level-order': {
    companies: ['LinkedIn', 'Amazon', 'Microsoft'],
    followUps: ['How do you return each level as a separate list?', 'What changes for an n-ary tree?'],
  },
  'rate-limiter': {
    companies: ['Stripe', 'Cloudflare', 'Datadog'],
    followUps: ['How do you make it distributed?', 'What is the difference between fixed window, sliding log and token bucket?'],
  },
  'word-ladder': {
    companies: ['Google', 'Amazon', 'Snap'],
    followUps: ['How do you return the actual path?', 'What is bidirectional BFS and why is it faster?'],
  },
  'sql-fundamentals': {
    companies: ['Oracle', 'Airbnb', 'Spotify'],
    followUps: ['When would you prefer a correlated subquery over a window function?', 'How do you test SQL in CI?'],
  },
};

export default REFERENCE_SOLUTIONS;
