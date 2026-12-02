// ─────────────────────────────────────────────────────────────────────────────
// problems-extra-a.mjs — additional algorithm problems for the bank.
//
// Every problem here follows the stdin → stdout contract of the default
// language boilerplate (`solve(data) -> str`), so the shared test cases can be
// judged by the same runner that executes free-form code in the room. Hidden
// cases are marked `hidden: true`; the judge redacts their content for the
// candidate but counts them.
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Array<object>} */
export const EXTRA_PROBLEMS_A = [
  {
    id: 'longest-substring-without-repeating-characters',
    title: 'Longest Substring Without Repeating Characters',
    difficulty: 'Medium',
    tags: ['String', 'Sliding Window', 'Hash Map'],
    companies: ['Amazon', 'Google', 'Microsoft'],
    estimatedMinutes: 20,
    statement: `Given a string \`s\`, return the length of the longest substring that contains no repeated character.

A substring is a contiguous slice of \`s\`.

### Example 1
\`\`\`
Input:  abcabcbb
Output: 3
\`\`\`
The answer is \`"abc"\`, with length 3.

### Example 2
\`\`\`
Input:  pwwkew
Output: 3
\`\`\`
The answer is \`"wke"\`. Note that \`"pwke"\` is a subsequence, not a substring.

### Example 3
\`\`\`
Input:  bbbbb
Output: 1
\`\`\`

### Constraints
- \`0 <= s.length <= 5 * 10^4\`
- \`s\` consists of English letters, digits, symbols and spaces.`,
    hints: [
      'Keep a window [left, right] that never contains a duplicate.',
      'A map from character to its last seen index lets you jump `left` in one step.',
      'Update the best length after every character you add, not only when you shrink.',
    ],
    followUps: [
      'What changes if you must return the substring itself?',
      'How would you stream this over an unbounded input?',
    ],
    boilerplate: {
      python: `import sys


def longest_unique(s: str) -> int:
    # Your solution here
    return 0


if __name__ == "__main__":
    print(longest_unique(sys.stdin.read().strip()))
`,
      typescript: `function longestUnique(s: string): number {
  // Your solution here
  return 0;
}

const data = require('fs').readFileSync(0, 'utf8').trim();
process.stdout.write(String(longestUnique(data)));
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n) time · O(min(n, Σ)) space',
    testCases: [
      { id: 'sample-1', name: 'Sample 1', stdin: 'abcabcbb', expectedStdout: '3', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'The longest unique run is "abc".' },
      { id: 'sample-2', name: 'Sample 2', stdin: 'pwwkew', expectedStdout: '3', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '"wke" — "pwke" is not contiguous.' },
      { id: 'edge-empty', name: 'Empty string', stdin: '', expectedStdout: '0', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'No characters, so the answer is 0.' },
      { id: 'edge-single', name: 'Single character', stdin: 'a', expectedStdout: '1', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-repeats', name: 'All identical', stdin: 'bbbbb', expectedStdout: '1', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-1', name: 'Hidden · alphabet', stdin: 'abcdefghijklmnopqrstuvwxyz', expectedStdout: '26', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Every character is distinct.' },
      { id: 'hidden-2', name: 'Hidden · wrap-around', stdin: 'abba', expectedStdout: '2', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'A classic bug: jumping left backwards on the second "b".' },
      { id: 'hidden-3', name: 'Hidden · long', stdin: 'dvdf', expectedStdout: '3', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '"vdf".' },
    ],
  },
  {
    id: 'group-anagrams',
    title: 'Group Anagrams',
    difficulty: 'Medium',
    tags: ['String', 'Hash Map', 'Sorting'],
    companies: ['Uber', 'Bloomberg', 'Amazon'],
    estimatedMinutes: 20,
    statement: `Given a list of words, group the words that are anagrams of each other.

Two words are anagrams when they contain the same letters with the same counts.

Print one group per line. Within a group, print the words separated by a single space, in the order they appeared in the input. Print the groups in the order their first word appeared.

### Example
\`\`\`
Input:
eat tea tan ate nat bat

Output:
eat tea ate
tan nat
bat
\`\`\`

### Constraints
- \`1 <= words.length <= 10^4\`
- \`0 <= words[i].length <= 100\`
- Words contain lowercase English letters only.`,
    hints: [
      'Two anagrams share the same sorted-letter signature.',
      'A map from signature to the list of words gives the grouping in one pass.',
      'A 26-letter count vector is an O(n) signature if you want to avoid sorting each word.',
    ],
    followUps: [
      'How would you scale this to a list that does not fit in memory?',
      'What if the alphabet were Unicode rather than 26 letters?',
    ],
    boilerplate: {
      python: `import sys


def group_anagrams(words: list[str]) -> list[list[str]]:
    # Your solution here
    return []


if __name__ == "__main__":
    words = sys.stdin.read().split()
    for group in group_anagrams(words):
        print(" ".join(group))
`,
      typescript: `function groupAnagrams(words: string[]): string[][] {
  // Your solution here
  return [];
}

const words = require('fs').readFileSync(0, 'utf8').split(/\\s+/).filter(Boolean);
for (const group of groupAnagrams(words)) process.stdout.write(group.join(' ') + '\\n');
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n · k log k) time · O(n · k) space',
    testCases: [
      { id: 'sample-1', name: 'Sample', stdin: 'eat tea tan ate nat bat', expectedStdout: 'eat tea ate\ntan nat\nbat', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Three groups in first-appearance order.' },
      { id: 'edge-single', name: 'Single word', stdin: 'abc', expectedStdout: 'abc', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-empty-word', name: 'Empty word', stdin: 'a "" b', expectedStdout: 'a\n""\nb', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'The empty word forms its own group.' },
      { id: 'hidden-1', name: 'Hidden · duplicates', stdin: 'ab ba ab ba', expectedStdout: 'ab ba ab ba', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Identical words are anagrams of each other.' },
      { id: 'hidden-2', name: 'Hidden · different lengths', stdin: 'abcd dcb dcba xyz', expectedStdout: 'abcd dcba\ndcb\nxyz', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
    ],
  },
  {
    id: 'binary-search',
    title: 'Binary Search (first true)',
    difficulty: 'Easy',
    tags: ['Arrays', 'Search', 'Divide and Conquer'],
    companies: ['Microsoft', 'Apple', 'LinkedIn'],
    estimatedMinutes: 12,
    statement: `Given a sorted list of integers \`nums\` (ascending, duplicates allowed) and a \`target\`, return the smallest index \`i\` such that \`nums[i] >= target\`, or \`-1\` when no such index exists.

This is the "lower bound" query — the primitive behind \`bisect_left\`, \`lower_bound\` and every "first element that satisfies a predicate" search.

### Example 1
\`\`\`
Input:
1 3 3 5 8
4

Output: 3
\`\`\`

### Example 2
\`\`\`
Input:
1 3 3 5 8
9

Output: -1
\`\`\`

### Input format
The first line holds the numbers. The second line holds the target.

### Constraints
- \`0 <= nums.length <= 10^6\`
- \`nums\` is sorted in non-decreasing order.`,
    hints: [
      'Maintain the invariant: every index < lo is too small, every index >= hi is a candidate.',
      'Use `mid = lo + (hi - lo) // 2` to avoid overflow in fixed-width languages.',
      'With duplicates, do not return on the first hit — keep shrinking the right half.',
    ],
    followUps: [
      'How do you find the last index <= target with the same loop?',
      'What is the cost of searching a sorted linked list instead?',
    ],
    boilerplate: {
      python: `import sys


def lower_bound(nums: list[int], target: int) -> int:
    # Your solution here
    return -1


if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    nums = [int(x) for x in lines[0].split()] if lines and lines[0].strip() else []
    target = int(lines[1]) if len(lines) > 1 else 0
    print(lower_bound(nums, target))
`,
      typescript: `function lowerBound(nums: number[], target: number): number {
  // Your solution here
  return -1;
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const nums = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const target = Number(lines[1] || 0);
process.stdout.write(String(lowerBound(nums, target)));
`,
      cpp: `#include <bits/stdc++.h>
using namespace std;

int lowerBound(const vector<long long> &nums, long long target) {
    // Your solution here
    return -1;
}

int main() {
    string line;
    getline(cin, line);
    vector<long long> nums;
    stringstream ss(line);
    long long value;
    while (ss >> value) nums.push_back(value);
    long long target;
    cin >> target;
    cout << lowerBound(nums, target) << "\\n";
}
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(log n) time · O(1) space',
    testCases: [
      { id: 'sample-1', name: 'Sample 1', stdin: '1 3 3 5 8\n4', expectedStdout: '3', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'First value >= 4 is 5 at index 3.' },
      { id: 'sample-2', name: 'Sample 2', stdin: '1 3 3 5 8\n9', expectedStdout: '-1', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Nothing is >= 9.' },
      { id: 'edge-empty', name: 'Empty list', stdin: '\n1', expectedStdout: '-1', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-first', name: 'Target below all', stdin: '5 6 7\n1', expectedStdout: '0', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-1', name: 'Hidden · duplicates', stdin: '2 2 2 2 2\n2', expectedStdout: '0', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Must return the first of the run.' },
      { id: 'hidden-2', name: 'Hidden · exact end', stdin: '1 2 3 4 5\n5', expectedStdout: '4', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-3', name: 'Hidden · one element', stdin: '7\n7', expectedStdout: '0', hidden: true, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
    ],
  },
  {
    id: 'flatten-nested-array',
    title: 'Flatten a Nested Array',
    difficulty: 'Easy',
    tags: ['Arrays', 'Recursion', 'Debugging'],
    companies: ['Meta', 'Stripe'],
    estimatedMinutes: 15,
    statement: `Given a nested list of integers, return the flat list of integers in depth-first order.

The input is given as a JSON array where an element is either an integer or another array.

### Example
\`\`\`
Input:  [1, [2, [3, 4], 5], 6]
Output: 1 2 3 4 5 6
\`\`\`

### Constraints
- The nesting depth is at most 100.
- The total number of integers is at most 10^5.
- An empty array contributes nothing.`,
    hints: [
      'An explicit stack avoids the recursion limit on deep inputs.',
      'Push children in reverse order so the leftmost is popped first.',
      'Watch the empty-array case: it must not add anything.',
    ],
    followUps: [
      'How would you implement a generator that yields lazily?',
      'What is the maximum depth your implementation handles before it overflows?',
    ],
    boilerplate: {
      python: `import json
import sys


def flatten(items) -> list[int]:
    # Your solution here
    return []


if __name__ == "__main__":
    data = json.loads(sys.stdin.read() or "[]")
    print(" ".join(str(x) for x in flatten(data)))
`,
      typescript: `function flatten(items: any[]): number[] {
  // Your solution here
  return [];
}

const data = JSON.parse(require('fs').readFileSync(0, 'utf8') || '[]');
process.stdout.write(flatten(data).join(' '));
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n) time · O(depth) space',
    testCases: [
      { id: 'sample-1', name: 'Sample', stdin: '[1, [2, [3, 4], 5], 6]', expectedStdout: '1 2 3 4 5 6', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-empty', name: 'Empty', stdin: '[]', expectedStdout: '', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Print nothing.' },
      { id: 'edge-nested-empty', name: 'Nested empties', stdin: '[[], [[]], [1]]', expectedStdout: '1', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-1', name: 'Hidden · flat', stdin: '[1, 2, 3]', expectedStdout: '1 2 3', hidden: true, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-2', name: 'Hidden · deep', stdin: '[[[[[1]]]]]', expectedStdout: '1', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Five levels deep.' },
      { id: 'hidden-3', name: 'Hidden · negatives', stdin: '[-1, [-2, [3, -4]]]', expectedStdout: '-1 -2 3 -4', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
    ],
  },
  {
    id: 'kth-largest-element',
    title: 'Kth Largest Element',
    difficulty: 'Medium',
    tags: ['Heap', 'Quickselect', 'Sorting'],
    companies: ['Facebook', 'Amazon', 'ByteDance'],
    estimatedMinutes: 25,
    statement: `Given an unsorted list of integers and an integer \`k\`, return the \`k\`-th largest element.

\`k = 1\` is the maximum. Duplicates count separately: in \`[3, 3, 1]\` the 2nd largest is \`3\`.

### Example
\`\`\`
Input:
3 2 1 5 6 4
2

Output: 5
\`\`\`

### Constraints
- \`1 <= k <= nums.length <= 10^5\`
- \`-10^9 <= nums[i] <= 10^9\`

A full sort is accepted, but the follow-up asks for the heap and quickselect variants.`,
    hints: [
      'A size-k min-heap keeps the k largest seen so far; the heap root is the answer.',
      'Quickselect partitions around a pivot and recurses into one side only.',
      'Be careful with the k-th largest vs k-th smallest off-by-one.',
    ],
    followUps: [
      'What is the average and worst-case time of quickselect, and how do you avoid the worst case?',
      'How would you maintain the k-th largest of a stream?',
    ],
    boilerplate: {
      python: `import sys


def kth_largest(nums: list[int], k: int) -> int:
    # Your solution here
    return 0


if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    nums = [int(x) for x in lines[0].split()] if lines and lines[0].strip() else []
    k = int(lines[1]) if len(lines) > 1 else 1
    print(kth_largest(nums, k))
`,
      typescript: `function kthLargest(nums: number[], k: number): number {
  // Your solution here
  return 0;
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const nums = (lines[0] || '').trim() ? lines[0].trim().split(/\\s+/).map(Number) : [];
const k = Number(lines[1] || 1);
process.stdout.write(String(kthLargest(nums, k)));
`,
      java: `import java.util.*;

public class Main {
    public static int kthLargest(int[] nums, int k) {
        // Your solution here
        return 0;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String[] parts = sc.hasNextLine() ? sc.nextLine().trim().split("\\\\s+") : new String[0];
        int[] nums = new int[parts.length == 1 && parts[0].isEmpty() ? 0 : parts.length];
        for (int i = 0; i < nums.length; i++) nums[i] = Integer.parseInt(parts[i]);
        int k = sc.hasNextInt() ? sc.nextInt() : 1;
        System.out.println(kthLargest(nums, k));
    }
}
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(n log k) with a heap · O(n) average with quickselect',
    testCases: [
      { id: 'sample-1', name: 'Sample', stdin: '3 2 1 5 6 4\n2', expectedStdout: '5', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-single', name: 'Single element', stdin: '7\n1', expectedStdout: '7', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-duplicates', name: 'Duplicates', stdin: '3 3 1\n2', expectedStdout: '3', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Duplicates count separately.' },
      { id: 'hidden-1', name: 'Hidden · k equals n', stdin: '9 1 4 2\n4', expectedStdout: '1', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-2', name: 'Hidden · negatives', stdin: '-1 -5 -3\n2', expectedStdout: '-3', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-3', name: 'Hidden · all equal', stdin: '2 2 2 2\n3', expectedStdout: '2', hidden: true, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
    ],
  },
  {
    id: 'number-of-islands',
    title: 'Number of Islands',
    difficulty: 'Medium',
    tags: ['Graphs', 'DFS', 'BFS', 'Grid'],
    companies: ['Google', 'Amazon', 'Uber'],
    estimatedMinutes: 25,
    statement: `Given a grid of \`1\` (land) and \`0\` (water), count the number of islands.

An island is a group of land cells connected horizontally or vertically (not diagonally). The grid is surrounded by water.

### Example
\`\`\`
Input:
4 5
11000
11000
00100
00011

Output: 3
\`\`\`

### Input format
The first line holds \`rows\` and \`cols\`. The next \`rows\` lines hold the grid.

### Constraints
- \`1 <= rows, cols <= 300\`
- Each cell is \`0\` or \`1\`.`,
    hints: [
      'Every unvisited land cell starts exactly one island.',
      'Flood-fill from it (DFS or BFS) and mark cells as you go, so you never count them twice.',
      'Mutating the grid in place is the cheapest visited set; copy it if the caller needs the original.',
    ],
    followUps: [
      'How do you avoid a stack overflow on a 300×300 grid full of land?',
      'What changes if diagonal connections count?',
    ],
    boilerplate: {
      python: `import sys


def count_islands(grid: list[list[str]]) -> int:
    # Your solution here
    return 0


if __name__ == "__main__":
    lines = sys.stdin.read().splitlines()
    rows, cols = (int(x) for x in lines[0].split())
    grid = [list(lines[1 + r].strip()) for r in range(rows)]
    print(count_islands(grid))
`,
      typescript: `function countIslands(grid: string[][]): number {
  // Your solution here
  return 0;
}

const lines = require('fs').readFileSync(0, 'utf8').split(/\\r?\\n/);
const [rows, cols] = lines[0].split(/\\s+/).map(Number);
const grid: string[][] = [];
for (let r = 0; r < rows; r += 1) grid.push((lines[1 + r] || '').trim().split(''));
process.stdout.write(String(countIslands(grid)));
`,
      cpp: `#include <bits/stdc++.h>
using namespace std;

int countIslands(vector<string> grid) {
    // Your solution here
    return 0;
}

int main() {
    int rows, cols;
    cin >> rows >> cols;
    vector<string> grid(rows);
    for (int r = 0; r < rows; ++r) cin >> grid[r];
    cout << countIslands(grid) << "\\n";
}
`,
    },
    starterLanguage: 'python',
    referenceComplexity: 'O(rows · cols) time · O(rows · cols) worst-case stack',
    testCases: [
      { id: 'sample-1', name: 'Sample', stdin: '4 5\n11000\n11000\n00100\n00011', expectedStdout: '3', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-water', name: 'All water', stdin: '2 2\n00\n00', expectedStdout: '0', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'edge-land', name: 'All land', stdin: '2 2\n11\n11', expectedStdout: '1', hidden: false, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-1', name: 'Hidden · diagonal', stdin: '2 2\n10\n01', expectedStdout: '2', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: 'Diagonal cells are not connected.' },
      { id: 'hidden-2', name: 'Hidden · checkerboard', stdin: '3 3\n101\n010\n101', expectedStdout: '5', hidden: true, weight: 2, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
      { id: 'hidden-3', name: 'Hidden · single row', stdin: '1 6\n110011', expectedStdout: '2', hidden: true, weight: 1, timeoutMs: 5000, mode: 'trimmed', tolerance: 1e-6, explanation: '' },
    ],
  },
];

export default EXTRA_PROBLEMS_A;
