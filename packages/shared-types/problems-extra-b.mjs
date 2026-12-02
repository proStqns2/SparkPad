// ─────────────────────────────────────────────────────────────────────────────
// problems-extra-b.mjs — JavaScript, SQL and design problems.
//
// The timing problems are modelled as deterministic simulations rather than
// real timers, so their test cases are stable under a judge: a candidate who
// understands the semantics can pass every case without racing the clock.
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Array<object>} */
export const EXTRA_PROBLEMS_B = [
  {
    id: 'debounce-throttle',
    title: 'Debounce and Throttle (simulation)',
    difficulty: 'Medium',
    tags: ['JavaScript', 'Timing', 'Simulation'],
    companies: ['Stripe', 'Vercel', 'Atlassian'],
    estimatedMinutes: 20,
    statement: `Implement the scheduling semantics of \`debounce\` and \`throttle\` as pure functions of a call timeline, so they can be reasoned about and tested without real timers.

Input: a list of call timestamps in milliseconds (non-decreasing) and a \`wait\` in milliseconds.

- **debounce(times, wait)** fires once, \`wait\` ms after the last call of a burst. A call that arrives before or exactly at that fire time cancels it and restarts the wait.
- **throttle(times, wait)** fires on the first call of a window, then at most once per \`wait\` ms: a call at time \`t\` fires immediately when \`t - lastFire >= wait\`.

Print two lines: the debounce fire times, then the throttle fire times, each as space-separated integers. Print an empty line when there are none.

### Example
\`\`\`
Input:
0 100 200 1000
300

Output:
500
0 1000
\`\`\`
Debounce: the burst at 0/100/200 fires at 500. Throttle: fires at 0, the calls at 100 and 200 are inside the window, 1000 is \`>= 300\` after the last fire, so it fires.

### Constraints
- \`0 <= times.length <= 10^5\`
- \`times\` is sorted in non-decreasing order.
- \`1 <= wait <= 10^6\``,
    hints: [
      'Debounce only ever fires for the final call of a burst — you can compute it from the gaps between calls.',
      'Throttle needs the last fire time, not the last call time.',
      'Equal timestamps are separate calls, not one call.',
    ],
    followUps: [
      'How do you implement the real versions with `setTimeout` and cancellation?',
      'What does a leading-and-trailing throttle change?',
    ],
    boilerplate: {
      python: `import sys


def debounce(times: list[int], wait: int) -> list[int]:
    # Your solution here
    return []


def throttle(times: list[int], wait: int) -> list[int]:
    # Your solution here
    return []


if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    times = [int(x) for x in lines[0].split()] if lines and lines[0].strip() else []
    wait = int(lines[1]) if len(lines) > 1 else 0
    print(" ".join(str(t) for t in debounce(times, wait)))
    print(" ".join(str(t) for t in throttle(times, wait)))
`,
      typescript: `function debounce(times: number[], wait: number): number[] {
  // Your solution here
  return [];
}

function throttle(times: number[], wait: number): number[] {
  // Your solution here
  return [];
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const times = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const wait = Number(lines[1] || 0);
process.stdout.write(debounce(times, wait).join(' ') + '\\n');
process.stdout.write(throttle(times, wait).join(' ') + '\\n');
`,
      javascript: `function debounce(times, wait) {
  // Your solution here
  return [];
}

function throttle(times, wait) {
  // Your solution here
  return [];
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const times = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const wait = Number(lines[1] || 0);
console.log(debounce(times, wait).join(' '));
console.log(throttle(times, wait).join(' '));
`,
    },
    starterLanguage: 'javascript',
    referenceComplexity: 'O(n) time · O(n) output',
    testCases: [
      { id: 'sample-1', name: 'Sample', stdin: '0 100 200 1000\n300', expectedStdout: '500 1300\n0 1000', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-empty', name: 'No calls', stdin: '\n100', expectedStdout: '\n', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Two empty lines.' },
      { id: 'edge-single', name: 'Single call', stdin: '42\n10', expectedStdout: '52\n42', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-1', name: 'Hidden · exact boundary', stdin: '0 100\n100', expectedStdout: '200\n0 100', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Throttle fires at 100 because 100 - 0 >= wait.' },
      { id: 'hidden-2', name: 'Hidden · two bursts', stdin: '0 10 20 500 510\n50', expectedStdout: '70 560\n0 500', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Debounce fires once per burst.' },
      { id: 'hidden-3', name: 'Hidden · equal timestamps', stdin: '5 5 5\n10', expectedStdout: '15\n5', hidden: true, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Three calls at the same instant.' },
    ],
  },
  {
    id: 'promise-pool',
    title: 'Promise Pool (concurrency simulation)',
    difficulty: 'Medium',
    tags: ['JavaScript', 'Async', 'Concurrency'],
    companies: ['Netflix', 'Shopify', 'Datadog'],
    estimatedMinutes: 25,
    statement: `Given a list of task durations (ms) and a concurrency \`limit\`, simulate running the tasks through a pool that starts tasks in order and never has more than \`limit\` running at once.

A task starts as soon as a slot is free. When several tasks become eligible at the same instant, the one that appears earlier in the input starts first. Print the completion order: the index of each task (0-based) in the order it finished, space-separated.

### Example
\`\`\`
Input:
100 50 200 10
2

Output: 1 0 3 2
\`\`\`
Task 0 and 1 start at t=0. Task 1 finishes at 50, so task 2 starts; task 0 finishes at 100, so task 3 starts. Completion order: 1 (50), 0 (100), 3 (110), 2 (250).

### Constraints
- \`1 <= durations.length <= 10^5\`
- \`1 <= limit <= durations.length\`
- \`0 <= durations[i] <= 10^6\``,
    hints: [
      'A min-heap of (finishTime, index) is the whole simulation.',
      'Ties: finish time first, then input order — that is what "earlier in the input starts first" means.',
      'Do not simulate in wall-clock time; it is a discrete-event problem.',
    ],
    followUps: [
      'How do you write the real `promisePool` with `async`/`await`?',
      'How would you add cancellation and retry to the pool?',
    ],
    boilerplate: {
      python: `import sys


def completion_order(durations: list[int], limit: int) -> list[int]:
    # Your solution here
    return []


if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    durations = [int(x) for x in lines[0].split()] if lines and lines[0].strip() else []
    limit = int(lines[1]) if len(lines) > 1 else 1
    print(" ".join(str(i) for i in completion_order(durations, limit)))
`,
      typescript: `function completionOrder(durations: number[], limit: number): number[] {
  // Your solution here
  return [];
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const durations = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const limit = Number(lines[1] || 1);
process.stdout.write(completionOrder(durations, limit).join(' '));
`,
      javascript: `function completionOrder(durations, limit) {
  // Your solution here
  return [];
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const durations = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const limit = Number(lines[1] || 1);
console.log(completionOrder(durations, limit).join(' '));
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n log limit) time · O(limit) space',
    testCases: [
      { id: 'sample-1', name: 'Sample', stdin: '100 50 200 10\n2', expectedStdout: '1 0 3 2', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-serial', name: 'Limit 1', stdin: '5 1 3\n1', expectedStdout: '0 1 2', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Strictly serial: completion order equals input order.' },
      { id: 'edge-unlimited', name: 'Limit >= n', stdin: '5 1 3\n5', expectedStdout: '1 2 0', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'All start at 0; order by duration, then index.' },
      { id: 'hidden-1', name: 'Hidden · ties', stdin: '10 10 10 10\n2', expectedStdout: '0 1 2 3', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Equal finish times break by input order.' },
      { id: 'hidden-2', name: 'Hidden · zero durations', stdin: '0 0 5\n2', expectedStdout: '0 1 2', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-3', name: 'Hidden · one long task', stdin: '1000 1 1 1\n2', expectedStdout: '1 2 3 0', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
    ],
  },
  {
    id: 'min-stack',
    title: 'Min Stack',
    difficulty: 'Easy',
    tags: ['Design', 'Stack', 'Data Structure'],
    companies: ['Amazon', 'Bloomberg', 'Walmart'],
    estimatedMinutes: 15,
    statement: `Design a stack that supports \`push\`, \`pop\`, \`top\` and \`getMin\` — all in O(1) time.

Input is a list of commands, one per line:
- \`push X\` — push integer \`X\`
- \`pop\` — remove the top element
- \`top\` — print the top element
- \`min\` — print the minimum element currently in the stack

Print one line per \`top\` or \`min\` command. Print \`empty\` for \`top\`/\`min\`/\`pop\` on an empty stack.

### Example
\`\`\`
Input:
push 3
push 5
min
push 2
min
pop
top
min

Output:
3
2
5
3
\`\`\`

### Constraints
- Up to 10^5 commands.
- Values fit in a 32-bit signed integer.`,
    hints: [
      'Store the running minimum alongside each value.',
      'A second stack of minima works too, and makes `pop` easy to reason about.',
      'Handle the empty stack explicitly — it is the usual failure.',
    ],
    followUps: [
      'How would you extend this to `getMax` as well?',
      'What is the memory overhead of your approach?',
    ],
    boilerplate: {
      python: `import sys


class MinStack:
    def __init__(self):
        # Your solution here
        pass

    def push(self, value: int) -> None: ...
    def pop(self) -> None: ...
    def top(self) -> int | None: ...
    def get_min(self) -> int | None: ...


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
      typescript: `class MinStack {
  // Your solution here
  push(value: number): void {}
  pop(): void {}
  top(): number | null { return null; }
  getMin(): number | null { return null; }
}

const stack = new MinStack();
const out: string[] = [];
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
    starterLanguage: 'python',
    referenceComplexity: 'O(1) per operation · O(n) space',
    testCases: [
      { id: 'sample-1', name: 'Sample', stdin: 'push 3\npush 5\nmin\npush 2\nmin\npop\ntop\nmin', expectedStdout: '3\n2\n5\n3', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-empty', name: 'Empty stack', stdin: 'top\nmin\npop', expectedStdout: 'empty\nempty', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'pop on empty prints nothing.' },
      { id: 'edge-negatives', name: 'Negatives', stdin: 'push -1\npush -5\nmin\npop\nmin', expectedStdout: '-5\n-1', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-1', name: 'Hidden · duplicates', stdin: 'push 1\npush 1\npop\nmin', expectedStdout: '1', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-2', name: 'Hidden · drain', stdin: 'push 4\npush 2\npop\npop\nmin\npush 9\ntop', expectedStdout: 'empty\n9', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-3', name: 'Hidden · ascending', stdin: 'push 1\npush 2\npush 3\nmin\ntop', expectedStdout: '1\n3', hidden: true, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
    ],
  },
  {
    id: 'serialize-binary-tree',
    title: 'Serialize and Deserialize a Binary Tree',
    difficulty: 'Hard',
    tags: ['Trees', 'Design', 'DFS'],
    companies: ['Google', 'LinkedIn', 'Microsoft'],
    estimatedMinutes: 35,
    statement: `Serialize a binary tree to a string and deserialize it back.

Input is the tree in level order, where \`null\` marks a missing child, for example \`[1, 2, 3, null, null, 4, 5]\`.

Output the preorder serialization where a missing child is written as \`#\`, values are comma-separated and the trailing nulls are trimmed. For the example the answer is \`1,2,#,#,3,4,#,#,5,#,#\`.

Your implementation must round-trip: deserializing the output must rebuild the same tree.

### Constraints
- \`0 <= nodes <= 10^4\`
- \`-1000 <= node.val <= 1000\`
- The tree is not necessarily balanced.`,
    hints: [
      'Preorder with explicit null markers is unambiguous — that is why it is the classic answer.',
      'Deserialize with an iterator over the tokens and a recursive builder.',
      'An empty tree is the empty string; decide that up front.',
    ],
    followUps: [
      'How would you make the format compact (BFS/level order without trailing nulls)?',
      'What breaks if the tree has duplicate values?',
    ],
    boilerplate: {
      python: `import json
import sys


class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right


def build(level: list) -> TreeNode | None:
    """Build a tree from a level-order list with None markers."""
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


def serialize(root: TreeNode | None) -> str:
    # Your solution here
    return ""


if __name__ == "__main__":
    level = json.loads(sys.stdin.read() or "[]")
    print(serialize(build(level)))
`,
      typescript: `class TreeNode {
  constructor(
    public val: number,
    public left: TreeNode | null = null,
    public right: TreeNode | null = null,
  ) {}
}

function build(level: (number | null)[]): TreeNode | null {
  if (!level.length || level[0] === null) return null;
  const root = new TreeNode(level[0] as number);
  const queue: TreeNode[] = [root];
  let index = 1;
  while (queue.length && index < level.length) {
    const node = queue.shift() as TreeNode;
    if (index < level.length && level[index] !== null) {
      node.left = new TreeNode(level[index] as number);
      queue.push(node.left);
    }
    index += 1;
    if (index < level.length && level[index] !== null) {
      node.right = new TreeNode(level[index] as number);
      queue.push(node.right);
    }
    index += 1;
  }
  return root;
}

function serialize(root: TreeNode | null): string {
  // Your solution here
  return '';
}

const level = JSON.parse(require('fs').readFileSync(0, 'utf8') || '[]');
process.stdout.write(serialize(build(level)));
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n) time · O(n) space',
    testCases: [
      { id: 'sample-1', name: 'Sample', stdin: '[1, 2, 3, null, null, 4, 5]', expectedStdout: '1,2,#,#,3,4,#,#,5,#,#', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-empty', name: 'Empty tree', stdin: '[]', expectedStdout: '#', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'The preorder encoding for an empty tree is the null sentinel.' },
      { id: 'edge-single', name: 'Single node', stdin: '[7]', expectedStdout: '7,#,#', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-1', name: 'Hidden · left chain', stdin: '[1, 2, null, 3]', expectedStdout: '1,2,3,#,#,#,#', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-2', name: 'Hidden · negatives', stdin: '[-1, -2, -3]', expectedStdout: '-1,-2,#,#,-3,#,#', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-3', name: 'Hidden · right only', stdin: '[1, null, 2, null, 3]', expectedStdout: '1,#,2,#,3,#,#', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
    ],
  },
  {
    id: 'top-earners-per-department',
    title: 'Top Earners per Department',
    difficulty: 'Medium',
    tags: ['SQL', 'Window Functions', 'Reporting'],
    companies: ['Oracle', 'Salesforce', 'PayPal'],
    estimatedMinutes: 20,
    statement: `Given an \`employees\` table, return the three highest-paid employees in each department.

### Schema
\`\`\`sql
CREATE TABLE employees (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  department TEXT NOT NULL,
  salary     INTEGER NOT NULL
);
\`\`\`

### Expected columns
\`department\`, \`name\`, \`sal\` — ordered by \`department\` ascending, then \`salary\` descending, then \`name\` ascending.

### Example
| id | name  | department | salary |
|----|-------|------------|--------|
| 1  | Ada   | eng        | 120000 |
| 2  | Linus | eng        | 115000 |
| 3  | Grace | eng        | 110000 |
| 4  | Ken   | eng        | 90000  |
| 5  | Mary  | sales      | 95000  |

Expected: Ada, Linus, Grace from eng; Mary from sales.

### Notes
- Ties on salary must be broken by name so the result is deterministic.
- A department with fewer than three employees returns all of them.`,
    hints: [
      '`ROW_NUMBER() OVER (PARTITION BY department ORDER BY salary DESC, name)` gives a per-department rank.',
      'Window functions cannot appear in `WHERE`; filter in an outer query or a CTE.',
      '`RANK()` returns all ties; `ROW_NUMBER()` returns exactly N rows — the question asks for three.',
    ],
    followUps: [
      'How would you return every employee tied for third?',
      'What index would make this query cheap on a large table?',
    ],
    boilerplate: {
      sql: `-- Top 3 earners per department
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
ORDER BY department, salary DESC, name;
`,
    },
    starterLanguage: 'sql',
    referenceComplexity: 'One sort per department',
    schema: `CREATE TABLE employees (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  department TEXT NOT NULL,
  salary     INTEGER NOT NULL
);`,
    sampleRows: [
      { id: 1, name: 'Ada', department: 'eng', salary: 120000 },
      { id: 2, name: 'Linus', department: 'eng', salary: 115000 },
      { id: 3, name: 'Grace', department: 'eng', salary: 110000 },
      { id: 4, name: 'Ken', department: 'eng', salary: 90000 },
      { id: 5, name: 'Mary', department: 'sales', salary: 95000 },
    ],
    testCases: [],
  },
  {
    id: 'monthly-active-users',
    title: 'Monthly Active Users',
    difficulty: 'Medium',
    tags: ['SQL', 'Aggregation', 'Analytics'],
    companies: ['Spotify', 'Pinterest', 'Airbnb'],
    estimatedMinutes: 20,
    statement: `Given an \`events\` table of user activity, compute the number of distinct active users per month.

### Schema
\`\`\`sql
CREATE TABLE events (
  id       INTEGER PRIMARY KEY,
  user_id  INTEGER NOT NULL,
  event_at TIMESTAMP NOT NULL
);
\`\`\`

### Expected columns
\`month\` (the first day of the month) and \`active_users\` — ordered by \`month\` ascending.

### Notes
- A user who triggers ten events in a month counts once.
- Months with no activity must not appear.
- The dialect is PostgreSQL; \`DATE_TRUNC('month', event_at)\` is available.`,
    hints: [
      '`COUNT(DISTINCT user_id)` is the core of it.',
      'Group by the truncated month, not by the raw timestamp.',
      'Truncating first lets the planner use a functional index.',
    ],
    followUps: [
      'How would you compute month-over-month growth in the same query?',
      'How would you turn this into a cohort retention table?',
    ],
    boilerplate: {
      sql: `-- Monthly active users
SELECT
  DATE_TRUNC('month', event_at) AS month,
  COUNT(DISTINCT user_id) AS active_users
FROM events
GROUP BY 1
ORDER BY 1;
`,
    },
    starterLanguage: 'sql',
    referenceComplexity: 'One pass with a distinct hash aggregate',
    schema: `CREATE TABLE events (
  id       INTEGER PRIMARY KEY,
  user_id  INTEGER NOT NULL,
  event_at TIMESTAMP NOT NULL
);`,
    sampleRows: [
      { id: 1, user_id: 1, event_at: '2026-01-03 10:00:00' },
      { id: 2, user_id: 1, event_at: '2026-01-09 11:00:00' },
      { id: 3, user_id: 2, event_at: '2026-01-20 09:00:00' },
      { id: 4, user_id: 3, event_at: '2026-02-02 14:00:00' },
    ],
    testCases: [],
  },
];

export default EXTRA_PROBLEMS_B;
