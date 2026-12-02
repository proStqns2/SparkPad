// ─────────────────────────────────────────────────────────────────────────────
// problems.mjs — curated interview problem bank used by the interviewer's
// "Push to workspace" action. Each problem ships a prompt, difficulty, tags,
// worked hints, and a canonical starter solution per language.
// ─────────────────────────────────────────────────────────────────────────────

import { EXTRA_PROBLEMS_A } from './problems-extra-a.mjs';
import { EXTRA_PROBLEMS_B } from './problems-extra-b.mjs';

const sol = {
  python: (body) => `# SparkPad · Problem\n${body}\n`,
  typescript: (body) => `// SparkPad · Problem\n${body}\n`,
};

const BASE_PROBLEMS = [
  {
    id: 'valid-parentheses',
    title: 'Valid Parentheses',
    difficulty: 'Easy',
    tags: ['Stack', 'String'],
    estimatedMinutes: 12,
    statement: `Given a string \`s\` containing just the characters \`'('\`, \`')'\`, \`'{'\`, \`'}'\`, \`'['\` and \`']'\`, determine if the input string is valid.

An input string is valid if:
1. Open brackets must be closed by the same type of brackets.
2. Open brackets must be closed in the correct order.
3. Every close bracket has a corresponding open bracket of the same type.

### Example 1
\`\`\`
Input:  s = "()[]{}"
Output: true
\`\`\`

### Example 2
\`\`\`
Input:  s = "(]"
Output: false
\`\`\`

### Constraints
- \`1 <= s.length <= 10^4\`
- \`s\` consists of parentheses and brackets only.`,
    hints: [
      'A stack is the natural fit: push every opener, pop on every closer.',
      'If you ever pop and find a mismatched type, return false immediately.',
      'At the end the stack must be empty — otherwise there are unclosed openers.',
    ],
    boilerplate: {
      python: `class Solution:
    def isValid(self, s: str) -> bool:
        # Your solution here
        pass


if __name__ == "__main__":
    cases = ["()[]{}", "(]", "{[]}", "([)]", ""]
    for case in cases:
        print(repr(case), "->", Solution().isValid(case))
`,
      typescript: `function isValid(s: string): boolean {
  // Your solution here
  return false;
}

const cases = ['()[]{}', '(]', '{[]}', '([)]', ''];
for (const c of cases) console.log(JSON.stringify(c), '->', isValid(c));
`,
      java: `import java.util.*;

public class Main {
    public static boolean isValid(String s) {
        // Your solution here
        return false;
    }

    public static void main(String[] args) {
        String[] cases = {"()[]{}", "(]", "{[]}", "([)]", ""};
        for (String c : cases) System.out.println(c + " -> " + isValid(c));
    }
}
`,
      cpp: `#include <bits/stdc++.h>
using namespace std;

bool isValid(const string &s) {
    // Your solution here
    return false;
}

int main() {
    vector<string> cases = {"()[]{}", "(]", "{[]}", "([)]", ""};
    for (auto &c : cases) cout << c << " -> " << (isValid(c) ? "true" : "false") << "\\n";
}
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n) time · O(n) space',
  },
  {
    id: 'merge-intervals',
    title: 'Merge Intervals',
    difficulty: 'Medium',
    tags: ['Sorting', 'Arrays', 'Intervals'],
    estimatedMinutes: 25,
    statement: `Given an array of \`intervals\` where \`intervals[i] = [start_i, end_i]\`, merge all overlapping intervals and return an array of the non-overlapping intervals that cover all the intervals in the input.

### Example 1
\`\`\`
Input:  intervals = [[1,3],[2,6],[8,10],[15,18]]
Output: [[1,6],[8,10],[15,18]]
\`\`\`

### Example 2
\`\`\`
Input:  intervals = [[1,4],[4,5]]
Output: [[1,5]]
\`\`\`

### Constraints
- \`1 <= intervals.length <= 10^4\`
- \`intervals[i].length == 2\`
- \`0 <= start_i <= end_i <= 10^4\``,
    hints: [
      'Sort by start time first — after that, overlaps form a single sweep.',
      'Track `current` and only append to the output when the next start is strictly greater than `current` end.',
      'Touching intervals (end == start) still merge.',
    ],
    boilerplate: {
      python: `def merge(intervals: list[list[int]]) -> list[list[int]]:
    # Your solution here
    return intervals


if __name__ == "__main__":
    print(merge([[1, 3], [2, 6], [8, 10], [15, 18]]))
    print(merge([[1, 4], [4, 5]]))
`,
      typescript: `function merge(intervals: number[][]): number[][] {
  // Your solution here
  return intervals;
}

console.log(merge([[1, 3], [2, 6], [8, 10], [15, 18]]));
console.log(merge([[1, 4], [4, 5]]));
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n log n) time · O(n) space',
  },
  {
    id: 'lru-cache',
    title: 'LRU Cache',
    difficulty: 'Medium',
    tags: ['Design', 'Hash Map', 'Linked List'],
    estimatedMinutes: 35,
    statement: `Design a data structure that follows the constraints of a **Least Recently Used (LRU) cache**.

Implement the \`LRUCache\` class:
- \`LRUCache(int capacity)\` initialise the cache with a positive size \`capacity\`.
- \`int get(int key)\` return the value of the \`key\` if it exists, otherwise \`-1\`.
- \`void put(int key, int value)\` update or insert the value. If the number of keys exceeds \`capacity\`, evict the **least recently used** key.

\`get\` and \`put\` must each run in **O(1)** average time complexity.

### Example
\`\`\`
LRUCache cache = new LRUCache(2);
cache.put(1, 1);
cache.put(2, 2);
cache.get(1);    // 1
cache.put(3, 3); // evicts key 2
cache.get(2);    // -1
\`\`\``,
    hints: [
      'Combine a hash map with a doubly linked list: the map gives O(1) lookup, the list gives O(1) recency updates.',
      'Move a node to the head on every access; evict from the tail.',
      'Sentinel head/tail nodes remove almost every null check.',
    ],
    boilerplate: {
      python: `class LRUCache:
    def __init__(self, capacity: int):
        self.capacity = capacity
        # Your solution here

    def get(self, key: int) -> int:
        return -1

    def put(self, key: int, value: int) -> None:
        pass


if __name__ == "__main__":
    cache = LRUCache(2)
    cache.put(1, 1)
    cache.put(2, 2)
    print(cache.get(1))
    cache.put(3, 3)
    print(cache.get(2))
`,
      typescript: `class LRUCache {
  private capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    // Your solution here
  }

  get(key: number): number {
    return -1;
  }

  put(key: number, value: number): void {
    // Your solution here
  }
}

const cache = new LRUCache(2);
cache.put(1, 1);
cache.put(2, 2);
console.log(cache.get(1));
cache.put(3, 3);
console.log(cache.get(2));
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(1) per operation',
  },
  {
    id: 'two-sum',
    title: 'Two Sum',
    difficulty: 'Easy',
    tags: ['Hash Map', 'Arrays'],
    estimatedMinutes: 10,
    statement: `Given an array of integers \`nums\` and an integer \`target\`, return indices of the two numbers such that they add up to \`target\`.

You may assume that each input would have **exactly one solution**, and you may not use the same element twice.

### Example
\`\`\`
Input:  nums = [2,7,11,15], target = 9
Output: [0,1]
\`\`\`

### Constraints
- \`2 <= nums.length <= 10^4\`
- \`-10^9 <= nums[i] <= 10^9\``,
    hints: [
      'Brute force is O(n²); a hash map of seen values gets you to O(n).',
      'Store `value -> index` as you scan, and look for `target - nums[i]` before inserting.',
    ],
    boilerplate: {
      python: `def two_sum(nums: list[int], target: int) -> list[int]:
    # Your solution here
    return []


if __name__ == "__main__":
    print(two_sum([2, 7, 11, 15], 9))
    print(two_sum([3, 2, 4], 6))
`,
      typescript: `function twoSum(nums: number[], target: number): number[] {
  // Your solution here
  return [];
}

console.log(twoSum([2, 7, 11, 15], 9));
console.log(twoSum([3, 2, 4], 6));
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n) time · O(n) space',
  },
  {
    id: 'binary-tree-level-order',
    title: 'Binary Tree Level Order Traversal',
    difficulty: 'Medium',
    tags: ['Trees', 'BFS'],
    estimatedMinutes: 20,
    statement: `Given the \`root\` of a binary tree, return the level order traversal of its nodes' values (i.e. from left to right, level by level).

### Example
\`\`\`
Input:  root = [3,9,20,null,null,15,7]
Output: [[3],[9,20],[15,7]]
\`\`\``,
    hints: [
      'Breadth-first search with a queue, processing one full level per iteration.',
      'Capture `queue.length` at the start of each level; that is exactly the level size.',
    ],
    boilerplate: {
      python: `from collections import deque


class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val, self.left, self.right = val, left, right


def level_order(root) -> list[list[int]]:
    # Your solution here
    return []
`,
      typescript: `class TreeNode {
  val: number;
  left: TreeNode | null = null;
  right: TreeNode | null = null;
  constructor(val: number) {
    this.val = val;
  }
}

function levelOrder(root: TreeNode | null): number[][] {
  // Your solution here
  return [];
}
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n) time · O(n) space',
  },
  {
    id: 'rate-limiter',
    title: 'Design a Rate Limiter',
    difficulty: 'Hard',
    tags: ['System Design', 'Concurrency'],
    estimatedMinutes: 40,
    statement: `Implement a sliding-window rate limiter: \`allow(user_id, timestamp)\` returns \`True\` when the request is permitted.

Rules:
- At most \`limit\` requests per \`window\` seconds for a given user.
- Must run in amortised O(1) per call.
- Memory must be bounded per user (no unbounded event logs).

\`\`\`python
limiter = RateLimiter(limit=3, window=10)
assert limiter.allow("u1", 1.0)
assert limiter.allow("u1", 2.0)
assert limiter.allow("u1", 3.0)
assert not limiter.allow("u1", 4.0)   # 4th request inside the window
assert limiter.allow("u1", 11.5)      # window slid past the first request
\`\`\``,
    hints: [
      'Sliding window log with a per-user deque is correct; a token bucket is cheaper.',
      'For a bucket: refill `min(capacity, tokens + elapsed * rate)` on each call.',
      'Discuss clock skew and distributed storage — that is usually the follow-up.',
    ],
    boilerplate: {
      python: `from collections import defaultdict, deque


class RateLimiter:
    def __init__(self, limit: int, window: float):
        self.limit = limit
        self.window = window
        # Your solution here

    def allow(self, user_id: str, timestamp: float) -> bool:
        # Your solution here
        return True


if __name__ == "__main__":
    limiter = RateLimiter(limit=3, window=10)
    for ts in [1.0, 2.0, 3.0, 4.0, 11.5]:
        print(ts, limiter.allow("u1", ts))
`,
      typescript: `class RateLimiter {
  constructor(private limit: number, private window: number) {
    // Your solution here
  }

  allow(userId: string, timestamp: number): boolean {
    // Your solution here
    return true;
  }
}
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(1) amortised per call',
  },
  {
    id: 'word-ladder',
    title: 'Word Ladder',
    difficulty: 'Hard',
    tags: ['Graphs', 'BFS', 'Strings'],
    estimatedMinutes: 40,
    statement: `Given \`beginWord\`, \`endWord\` and a dictionary \`wordList\`, return the length of the shortest transformation sequence from \`beginWord\` to \`endWord\` such that:
- Only one letter may change per transformation.
- Every transformed word must exist in \`wordList\`.

Return \`0\` when no such sequence exists.

### Example
\`\`\`
Input: beginWord="hit", endWord="cog", wordList=["hot","dot","dog","lot","log","cog"]
Output: 5   # hit -> hot -> dot -> dog -> cog
\`\`\``,
    hints: [
      'Treat words as nodes in an implicit graph and BFS from the start word.',
      'Precompute wildcard buckets (`h*t`) once — checking 26ⁿ neighbours is too slow.',
      'Bidirectional BFS halves the search when the branching factor is high.',
    ],
    boilerplate: {
      python: `from collections import deque


def ladder_length(begin_word: str, end_word: str, word_list: list[str]) -> int:
    # Your solution here
    return 0


if __name__ == "__main__":
    print(ladder_length("hit", "cog", ["hot", "dot", "dog", "lot", "log", "cog"]))
`,
      typescript: `function ladderLength(beginWord: string, endWord: string, wordList: string[]): number {
  // Your solution here
  return 0;
}
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(N · L²) time',
  },
  {
    id: 'sql-fundamentals',
    title: 'SQL: Top Earners Per Department',
    difficulty: 'Medium',
    tags: ['SQL', 'Window Functions'],
    estimatedMinutes: 18,
    statement: `Given an \`employees\` table (\`id\`, \`name\`, \`department\`, \`salary\`) find, **per department**, the employee with the highest salary. Return \`department\`, \`name\`, \`salary\`.

Break ties by \`name\` ascending.

\`\`\`sql
CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  salary INTEGER NOT NULL
);
\`\`\``,
    hints: [
      'Window functions make this a one-liner: `ROW_NUMBER() OVER (PARTITION BY ... ORDER BY ...)`.',
      'A correlated subquery is the portable fallback.',
      'Use `RANK()` instead of `ROW_NUMBER()` when you want all ties returned.',
    ],
    boilerplate: {
      sql: `-- Your solution here.
SELECT department, name, salary
FROM employees
ORDER BY department, salary DESC;
`,
    },
    starterLanguage: 'sql',
    referenceComplexity: 'Single pass with a window function',
  },
];

/**
 * The full bank: the original curated eight plus the extended set. Consumers
 * that imported `PROBLEMS` keep working and simply see more problems.
 */
export const PROBLEMS = [...BASE_PROBLEMS, ...EXTRA_PROBLEMS_A, ...EXTRA_PROBLEMS_B];

export const PROBLEM_BY_ID = Object.fromEntries(PROBLEMS.map((p) => [p.id, p]));

/** Build a starter file for a problem in the requested language. */
export function problemBoilerplate(problem, languageId = 'python') {
  if (!problem) return '';
  const variants = problem.boilerplate || {};
  if (variants[languageId]) return variants[languageId];
  const fallback = variants[problem.starterLanguage] || Object.values(variants)[0] || '';
  return `// SparkPad · ${problem.title}\n// Starter shown in ${problem.starterLanguage}; port it to your language.\n\n${fallback}`;
}

export const DIFFICULTY_ORDER = { Easy: 0, Medium: 1, Hard: 2 };
export { sol };
