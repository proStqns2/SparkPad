// ─────────────────────────────────────────────────────────────────────────────
// languages.mjs — single source of truth for languages, Monaco ids, Judge0 /
// Piston ids and starter boilerplates. Shared by the IDE (client) and the
// execution engine (server).
// ─────────────────────────────────────────────────────────────────────────────

export const LANGUAGES = [
  {
    id: 'python',
    label: 'Python 3',
    short: 'py',
    monaco: 'python',
    judge0Id: 71,
    piston: { language: 'python', version: '3.10.0' },
    extension: '.py',
    comment: '#',
    editable: true,
    tint: '#3776ab',
    boilerplate: `# SparkPad · Python 3
# Read stdin with input(), write answers with print().


def solve(data: str) -> str:
    """Return the answer for the given raw stdin payload."""
    lines = data.splitlines()
    # Your solution here.
    return "\\n".join(lines)


if __name__ == "__main__":
    import sys

    sys.stdout.write(solve(sys.stdin.read()))
`,
  },
  {
    id: 'cpp',
    label: 'C++ (17)',
    short: 'cpp',
    monaco: 'cpp',
    judge0Id: 54,
    piston: { language: 'c++', version: '10.2.0' },
    extension: '.cpp',
    comment: '//',
    editable: true,
    tint: '#00599c',
    boilerplate: `// SparkPad · C++17
#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    string line;
    while (getline(cin, line)) {
        // Your solution here.
        cout << line << "\\n";
    }
    return 0;
}
`,
  },
  {
    id: 'c',
    label: 'C (11)',
    short: 'c',
    monaco: 'c',
    judge0Id: 50,
    piston: { language: 'c', version: '10.2.0' },
    extension: '.c',
    comment: '//',
    editable: true,
    tint: '#a8b9cc',
    boilerplate: `// SparkPad · C11
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char *line = NULL;
    size_t cap = 0;
    ssize_t len;

    while ((len = getline(&line, &cap, stdin)) != -1) {
        // Your solution here.
        fputs(line, stdout);
    }

    free(line);
    return 0;
}
`,
  },
  {
    id: 'java',
    label: 'Java 17',
    short: 'java',
    monaco: 'java',
    judge0Id: 91,
    piston: { language: 'java', version: '15.0.2' },
    extension: '.java',
    comment: '//',
    editable: true,
    tint: '#b07219',
    boilerplate: `// SparkPad · Java 17
import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        StringBuilder out = new StringBuilder();
        String line;

        while ((line = reader.readLine()) != null) {
            // Your solution here.
            out.append(line).append('\\n');
        }

        System.out.print(out);
    }
}
`,
  },
  {
    id: 'javascript',
    label: 'JavaScript (Node)',
    short: 'js',
    monaco: 'javascript',
    judge0Id: 63,
    piston: { language: 'javascript', version: '18.15.0' },
    extension: '.js',
    comment: '//',
    editable: true,
    tint: '#f7df1e',
    boilerplate: `// SparkPad · Node.js
const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk));

process.stdin.on('end', () => {
  const input = Buffer.concat(chunks).toString('utf8');

  // Your solution here.
  const lines = input.split('\\n');
  process.stdout.write(lines.join('\\n'));
});
`,
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    short: 'ts',
    monaco: 'typescript',
    judge0Id: 74,
    piston: { language: 'typescript', version: '5.0.3' },
    extension: '.ts',
    comment: '//',
    editable: true,
    tint: '#3178c6',
    boilerplate: `// SparkPad · TypeScript
const chunks: Buffer[] = [];
process.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));

process.stdin.on('end', () => {
  const input: string = Buffer.concat(chunks).toString('utf8');

  // Your solution here.
  process.stdout.write(input);
});
`,
  },
  {
    id: 'go',
    label: 'Go',
    short: 'go',
    monaco: 'go',
    judge0Id: 95,
    piston: { language: 'go', version: '1.16.2' },
    extension: '.go',
    comment: '//',
    editable: true,
    tint: '#00add8',
    boilerplate: `// SparkPad · Go
package main

import (
	"bufio"
	"fmt"
	"os"
)

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 1024*1024), 1024*1024)

	for scanner.Scan() {
		line := scanner.Text()
		// Your solution here.
		fmt.Println(line)
	}
}
`,
  },
  {
    id: 'rust',
    label: 'Rust',
    short: 'rs',
    monaco: 'rust',
    judge0Id: 73,
    piston: { language: 'rust', version: '1.68.2' },
    extension: '.rs',
    comment: '//',
    editable: true,
    tint: '#dea584',
    boilerplate: `// SparkPad · Rust
use std::io::{self, Read};

fn solve(input: &str) -> String {
    // Your solution here.
    input.to_string()
}

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).expect("failed to read stdin");
    print!("{}", solve(&input));
}
`,
  },
  {
    id: 'sql',
    label: 'SQL',
    short: 'sql',
    monaco: 'sql',
    judge0Id: 82,
    piston: { language: 'sqlite3', version: '3.36.0' },
    extension: '.sql',
    comment: '--',
    editable: true,
    tint: '#e38c00',
    boilerplate: `-- SparkPad · SQL (SQLite)
-- Schema fixtures are available on the engine; write a single query below.

CREATE TABLE IF NOT EXISTS users (
  id     INTEGER PRIMARY KEY,
  name   TEXT NOT NULL,
  email  TEXT NOT NULL UNIQUE
);

-- Your solution here.
SELECT id, name, email FROM users ORDER BY id;
`,
  },
  {
    id: 'html',
    label: 'HTML / CSS',
    short: 'html',
    monaco: 'html',
    judge0Id: null,
    piston: null,
    extension: '.html',
    comment: '<!--',
    editable: true,
    preview: true,
    tint: '#e34c26',
    boilerplate: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SparkPad Preview</title>
    <style>
      :root { color-scheme: dark; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font-family: ui-sans-serif, system-ui, sans-serif;
        background: radial-gradient(circle at 30% 20%, #0b1020, #050811 60%);
        color: #e7ecf5;
      }
      .card {
        padding: 2.5rem 3rem;
        border-radius: 1.25rem;
        border: 1px solid rgba(0, 245, 212, 0.35);
        box-shadow: 0 0 60px -20px #00f5d4;
        text-align: center;
      }
      h1 { margin: 0 0 .5rem; letter-spacing: -0.02em; }
      p { margin: 0; color: #8b98ad; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Hello, SparkPad</h1>
      <p>Edit this file and press Run to preview it live.</p>
    </div>
  </body>
</html>
`,
  },
  {
    id: 'bash',
    label: 'Bash',
    short: 'sh',
    monaco: 'shell',
    judge0Id: 46,
    piston: { language: 'bash', version: '5.0.0' },
    extension: '.sh',
    comment: '#',
    editable: true,
    tint: '#89e051',
    boilerplate: `#!/usr/bin/env bash
# SparkPad · Bash
set -euo pipefail

while IFS= read -r line; do
  # Your solution here.
  echo "$line"
done
`,
  },
  {
    id: 'markdown',
    label: 'Notes (Markdown)',
    short: 'md',
    monaco: 'markdown',
    judge0Id: null,
    piston: null,
    extension: '.md',
    comment: '<!--',
    editable: true,
    tint: '#8b98ad',
    boilerplate: `# Interview notes

## Problem

## Approach

## Complexity

## Edge cases
`,
  },
  {
    id: 'plaintext',
    label: 'Plain text',
    short: 'txt',
    monaco: 'plaintext',
    judge0Id: null,
    piston: null,
    extension: '.txt',
    comment: '#',
    editable: true,
    tint: '#8b98ad',
    boilerplate: '',
  },
];

export const LANGUAGE_BY_ID = Object.fromEntries(LANGUAGES.map((l) => [l.id, l]));

/** Languages that can actually be executed (everything else is preview/notes). */
export const EXECUTABLE_LANGUAGES = LANGUAGES.filter((l) => l.judge0Id !== null);

export function getLanguage(id) {
  return LANGUAGE_BY_ID[id] || LANGUAGES[0];
}

export function languageByExtension(filename = '') {
  const ext = filename.includes('.') ? `.${filename.split('.').pop().toLowerCase()}` : '';
  return LANGUAGES.find((l) => l.extension === ext) || null;
}

export function boilerplateFor(id) {
  return getLanguage(id).boilerplate;
}

/** Map a Monaco language id back to our canonical language id. */
export function fromMonacoId(monacoId) {
  return LANGUAGES.find((l) => l.monaco === monacoId)?.id || 'plaintext';
}

export const DEFAULT_STARTER_FILES = [
  { name: 'solution.py', language: 'python', content: boilerplateFor('python') },
  { name: 'test_cases.py', language: 'python', content: testCaseTemplate() },
  { name: 'notes.md', language: 'markdown', content: boilerplateFor('markdown') },
];

function testCaseTemplate() {
  return `# Drop your own test cases here, then paste them into the "stdin" box.
# The engine feeds stdin verbatim to solution.py.

CASES = [
    ("", ""),
]

if __name__ == "__main__":
    import json
    import subprocess
    import sys

    for stdin_data, expected in CASES:
        proc = subprocess.run(
            [sys.executable, "solution.py"],
            input=stdin_data,
            capture_output=True,
            text=True,
        )
        got = proc.stdout.strip()
        status = "PASS" if got == expected.strip() else "FAIL"
        print(f"{status}: expected={expected!r} got={got!r}")
`;
}
