// ─────────────────────────────────────────────────────────────────────────────
// server/scaffolds.js — starter content for every new room.
//
// SparkPad executes one file per run, so a test file can't be imported by the
// solution. Instead each `test_cases.*` lists named stdin fixtures with their
// expected stdout: copy a fixture into the STDIN box, hit Run, compare. That
// keeps the workflow honest — the candidate drives real stdin/stdout — while
// still shipping the solution/test_cases/notes trio every interview expects.
// ─────────────────────────────────────────────────────────────────────────────

export const TEST_SCAFFOLDS = {
  python: `# test_cases.py — fixtures for solution.py
# Workflow: copy a case's INPUT into the STDIN box under the editor,
# press Cmd/Ctrl+Enter, then compare stdout with EXPECTED.

CASES = [
    {
        "name": "empty input",
        "input": "",
        "expected": "",
        "why": "must not hang or crash on empty stdin",
    },
    {
        "name": "single token",
        "input": "()",
        "expected": "True",
        "why": "smallest happy path",
    },
    {
        "name": "nested pairs",
        "input": "{[()]}",
        "expected": "True",
        "why": "ordering matters, not just counts",
    },
    {
        "name": "misordered",
        "input": "([)]",
        "expected": "False",
        "why": "the classic stack mistake",
    },
]

if __name__ == "__main__":
    for case in CASES:
        print(f"- {case['name']}: {case['why']}")
        print(f"  INPUT:    {case['input']!r}")
        print(f"  EXPECTED: {case['expected']!r}")
`,
  javascript: `// test_cases.js — fixtures for solution.js
// Workflow: copy a case's INPUT into the STDIN box under the editor,
// press Cmd/Ctrl+Enter, then compare stdout with EXPECTED.

const CASES = [
  { name: 'empty input', input: '', expected: '', why: 'must not hang on empty stdin' },
  { name: 'single token', input: '()', expected: 'true', why: 'smallest happy path' },
  { name: 'nested pairs', input: '{[()]}', expected: 'true', why: 'ordering matters' },
  { name: 'misordered', input: '([)]', expected: 'false', why: 'the classic stack mistake' },
];

for (const testCase of CASES) {
  console.log(\`- \${testCase.name}: \${testCase.why}\`);
  console.log(\`  INPUT:    \${JSON.stringify(testCase.input)}\`);
  console.log(\`  EXPECTED: \${JSON.stringify(testCase.expected)}\`);
}
`,
  cpp: `// test_cases.cpp — fixtures for solution.cpp
// Workflow: copy a case's INPUT into the STDIN box, press Cmd/Ctrl+Enter,
// then compare stdout with EXPECTED.

#include <iostream>
#include <string>
#include <vector>

struct Case {
  std::string name;
  std::string input;
  std::string expected;
};

int main() {
  std::vector<Case> cases = {
      {"empty input", "", ""},
      {"single token", "()", "true"},
      {"nested pairs", "{[()]}", "true"},
      {"misordered", "([)]", "false"},
  };

  for (const auto& c : cases) {
    std::cout << "- " << c.name << "\\n";
    std::cout << "  INPUT:    \\"" << c.input << "\\"\\n";
    std::cout << "  EXPECTED: \\"" << c.expected << "\\"\\n";
  }
  return 0;
}
`,
  java: `// TestCases.java — fixtures for Main.java
// Workflow: copy a case's INPUT into the STDIN box, press Cmd/Ctrl+Enter,
// then compare stdout with EXPECTED.

public class TestCases {
    public static void main(String[] args) {
        String[][] cases = {
            {"empty input", "", ""},
            {"single token", "()", "true"},
            {"nested pairs", "{[()]}", "true"},
            {"misordered", "([)]", "false"},
        };

        for (String[] c : cases) {
            System.out.println("- " + c[0]);
            System.out.println("  INPUT:    \\"" + c[1] + "\\"");
            System.out.println("  EXPECTED: \\"" + c[2] + "\\"");
        }
    }
}
`,
  go: `// test_cases.go — fixtures for solution.go
// Workflow: copy a case's INPUT into the STDIN box, press Cmd/Ctrl+Enter,
// then compare stdout with EXPECTED.
package main

import "fmt"

type testCase struct {
	name     string
	input    string
	expected string
}

func main() {
	cases := []testCase{
		{"empty input", "", ""},
		{"single token", "()", "true"},
		{"nested pairs", "{[()]}", "true"},
		{"misordered", "([)]", "false"},
	}

	for _, c := range cases {
		fmt.Printf("- %s\\n", c.name)
		fmt.Printf("  INPUT:    %q\\n", c.input)
		fmt.Printf("  EXPECTED: %q\\n", c.expected)
	}
}
`,
  rust: `// test_cases.rs — fixtures for solution.rs
// Workflow: copy a case's INPUT into the STDIN box, press Cmd/Ctrl+Enter,
// then compare stdout with EXPECTED.
struct Case {
    name: &'static str,
    input: &'static str,
    expected: &'static str,
}

fn main() {
    let cases = [
        Case { name: "empty input", input: "", expected: "" },
        Case { name: "single token", input: "()", expected: "true" },
        Case { name: "nested pairs", input: "{[()]}", expected: "true" },
        Case { name: "misordered", input: "([)]", expected: "false" },
    ];

    for c in cases.iter() {
        println!("- {}", c.name);
        println!("  INPUT:    {:?}", c.input);
        println!("  EXPECTED: {:?}", c.expected);
    }
}
`,
};

export const NOTES_TEMPLATE = `# Interview notes

## Problem
_(the interviewer pushes the statement automatically)_

## 1. Restate & clarify
- Input shape, size limits, duplicates, negatives?
- Return value vs mutate in place?
- What should happen on invalid input?

## 2. Approach
- Brute force first (state its complexity out loud).
- Data structure: ______ because ______.

## 3. Complexity
- Time:  O(?)
- Space: O(?)

## 4. Edge cases
- [ ] empty input
- [ ] single element
- [ ] all duplicates
- [ ] max size / overflow

## 5. Test plan
Paste each fixture from \`test_cases\` into STDIN and record the observed output:

| Case | Expected | Observed | Pass |
| ---- | -------- | -------- | ---- |
|      |          |          |      |

## Questions for the interviewer
-
`;

export default { TEST_SCAFFOLDS, NOTES_TEMPLATE };
