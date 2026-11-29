'use client';

// ─────────────────────────────────────────────────────────────────────────────
// CodeEditor — the Monaco surface.
//
// Responsibilities
//   • Define the SparkPad editor themes (obsidian + spark)
//   • Push local edits into the collaborative client (debounced per keystroke
//     batch, but the OT op itself is computed from the exact previous doc)
//   • Apply remote documents without stealing the caret or re-triggering sync
//   • Render remote carets/selections as decorations with name badges
//   • Expose an imperative handle (focus, format, insert, getValue, reveal)
// ─────────────────────────────────────────────────────────────────────────────
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { ensureMonaco } from '@/lib/monacoSetup';
import { useTheme } from '@/context/ThemeContext';
import { colorFromString } from '@/lib/utils';

const OBSIDIAN_THEME = {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '5c6b80', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'c792ea' },
    { token: 'string', foreground: 'a5e6a0' },
    { token: 'number', foreground: 'f8c26b' },
    { token: 'type', foreground: '82aaff' },
    { token: 'function', foreground: '82aaff' },
    { token: 'variable', foreground: 'd6deeb' },
    { token: 'delimiter', foreground: '8b98ad' },
    { token: 'tag', foreground: 'ff8fa3' },
    { token: 'attribute.name', foreground: 'ffb703' },
  ],
  colors: {
    'editor.background': '#00000000',
    'editor.foreground': '#d6deeb',
    'editorLineNumber.foreground': '#3a4457',
    'editorLineNumber.activeForeground': '#8b98ad',
    'editorCursor.foreground': '#00f5d4',
    'editor.selectionBackground': '#00f5d426',
    'editor.inactiveSelectionBackground': '#00f5d414',
    'editor.lineHighlightBackground': '#ffffff06',
    'editorIndentGuide.background1': '#ffffff0d',
    'editorIndentGuide.activeBackground1': '#00f5d440',
    'editorWidget.background': '#0f121a',
    'editorWidget.border': '#262c3a',
    'editorSuggestWidget.background': '#0f121a',
    'editorSuggestWidget.selectedBackground': '#00f5d41f',
    'editorHoverWidget.background': '#0f121a',
    'editorBracketMatch.background': '#00f5d41f',
    'editorBracketMatch.border': '#00f5d466',
    'editorGutter.background': '#00000000',
    'minimap.background': '#000000aa',
    'scrollbarSlider.background': '#262c3a99',
    'scrollbarSlider.hoverBackground': '#00f5d455',
  },
};

const SPARK_THEME = {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6b7fa3', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'c58bff' },
    { token: 'string', foreground: '7ff5d8' },
    { token: 'number', foreground: 'ffb703' },
    { token: 'type', foreground: '8ecbff' },
    { token: 'function', foreground: '8ecbff' },
    { token: 'variable', foreground: 'e9f5ff' },
    { token: 'delimiter', foreground: '829cbe' },
    { token: 'tag', foreground: 'ff9db3' },
    { token: 'attribute.name', foreground: '00f5d4' },
  ],
  colors: {
    'editor.background': '#00000000',
    'editor.foreground': '#e9f5ff',
    'editorLineNumber.foreground': '#2b4570',
    'editorLineNumber.activeForeground': '#00f5d4',
    'editorCursor.foreground': '#00f5d4',
    'editor.selectionBackground': '#00f5d433',
    'editor.inactiveSelectionBackground': '#7b2cbf22',
    'editor.lineHighlightBackground': '#00f5d40a',
    'editorIndentGuide.background1': '#23385c55',
    'editorIndentGuide.activeBackground1': '#00f5d466',
    'editorWidget.background': '#080c18',
    'editorWidget.border': '#23385c',
    'editorSuggestWidget.background': '#080c18',
    'editorSuggestWidget.selectedBackground': '#00f5d41f',
    'editorHoverWidget.background': '#080c18',
    'editorBracketMatch.background': '#7b2cbf33',
    'editorBracketMatch.border': '#00f5d488',
    'editorGutter.background': '#00000000',
    'minimap.background': '#050811cc',
    'scrollbarSlider.background': '#23385c99',
    'scrollbarSlider.hoverBackground': '#00f5d455',
    'editorOverviewRuler.border': '#00000000',
  },
};

// Language ids that Monaco ships but which need a friendly alias.
const MONACO_LANG = {
  python: 'python',
  cpp: 'cpp',
  c: 'c',
  java: 'java',
  javascript: 'javascript',
  typescript: 'typescript',
  go: 'go',
  rust: 'rust',
  sql: 'sql',
  html: 'html',
  bash: 'shell',
  markdown: 'markdown',
  plaintext: 'plaintext',
};

export const CodeEditor = forwardRef(function CodeEditor(
  {
    value,
    language = 'python',
    onChange,
    onCursor,
    filePath,
    remoteCursors = {},
    mySocketId,
    fontSize = 14,
    tabSize = 2,
    minimap = true,
    wordWrap = false,
    keybinding = 'standard',
    readOnly = false,
    onReady,
    className = '',
  },
  ref,
) {
  const { monacoTheme, isSpark } = useTheme();
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const decorationsRef = useRef(null);
  const applyingRemoteRef = useRef(false);
  const lastValueRef = useRef(value ?? '');
  const cursorTimerRef = useRef(null);
  const [monacoReady, setMonacoReady] = useState(false);

  // Load the bundled Monaco runtime before mounting the editor.
  useEffect(() => {
    let cancelled = false;
    ensureMonaco().then(() => {
      if (!cancelled) setMonacoReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // ── Theme registration ────────────────────────────────────────────────────
  const defineThemes = useCallback((monaco) => {
    monaco.editor.defineTheme('sparkpad-obsidian', OBSIDIAN_THEME);
    monaco.editor.defineTheme('sparkpad-spark', SPARK_THEME);
  }, []);

  const handleBeforeMount = useCallback(
    (monaco) => {
      defineThemes(monaco);
      monacoRef.current = monaco;

      // Snippet-ish helpers for the languages people actually use here.
      const { CompletionItemKind, CompletionItemInsertTextRule } = monaco.languages;
      const snippet = (label, insertText, documentation) => ({
        label,
        kind: CompletionItemKind.Snippet,
        insertText,
        insertTextRules: CompletionItemInsertTextRule.InsertAsSnippet,
        documentation,
      });

      monaco.languages.registerCompletionItemProvider('python', {
        provideCompletionItems: () => ({
          suggestions: [
            snippet('main', 'if __name__ == "__main__":\n\t${1:main()}', 'Script entrypoint'),
            snippet('readall', 'import sys\n\ndata = sys.stdin.read()', 'Read all stdin'),
            snippet('deque', 'from collections import deque', 'Import deque'),
            snippet('defaultdict', 'from collections import defaultdict', 'Import defaultdict'),
            snippet('heap', 'import heapq\nheapq.heapify(${1:items})', 'Heap helpers'),
          ],
        }),
      });

      monaco.languages.registerCompletionItemProvider('javascript', {
        provideCompletionItems: () => ({
          suggestions: [
            snippet('clog', 'console.log(${1:value});', 'console.log'),
            snippet('stdin', "let input = '';\nprocess.stdin.on('data', (d) => (input += d));\nprocess.stdin.on('end', () => {\n\t$1\n});", 'Read stdin in Node'),
            snippet('fn', 'function ${1:name}(${2:args}) {\n\t$0\n}', 'Function'),
          ],
        }),
      });

      monaco.languages.registerCompletionItemProvider('cpp', {
        provideCompletionItems: () => ({
          suggestions: [
            snippet('main', '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n\tios::sync_with_stdio(false);\n\tcin.tie(nullptr);\n\n\t$0\n\treturn 0;\n}', 'Competitive main'),
            snippet('fori', 'for (int i = 0; i < ${1:n}; ++i) {\n\t$0\n}', 'Indexed loop'),
          ],
        }),
      });
    },
    [defineThemes],
  );

  const handleMount = useCallback(
    (editor, monaco) => {
      editorRef.current = editor;
      decorationsRef.current = editor.createDecorationsCollection([]);

      // Keep the editor in sync if the *prop* changes from outside (problem
      // push, file switch, resync).
      editor.onDidChangeModelContent(() => {
        if (applyingRemoteRef.current) return;
        const next = editor.getValue();
        if (next === lastValueRef.current) return;
        lastValueRef.current = next;
        onChange?.(next);
      });

      editor.onDidChangeCursorSelection((event) => {
        if (!onCursor) return;
        clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = setTimeout(() => {
          const model = editor.getModel();
          onCursor({
            cursor: event.selection.getPosition(),
            selection: event.selection.isEmpty()
              ? null
              : { start: event.selection.getStartPosition(), end: event.selection.getEndPosition() },
            offset: model?.getOffsetAt(event.selection.getPosition()) ?? 0,
          });
        }, 60);
      });

      // ⌘/Ctrl+Enter is handled by the room shell, but we also expose it here
      // so the editor never swallows it.
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
        window.dispatchEvent(new CustomEvent('sparkpad:run'));
      });
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        window.dispatchEvent(new CustomEvent('sparkpad:save'));
      });

      onReady?.(editor, monaco);
    },
    [onChange, onCursor, onReady],
  );

  // ── Value prop (external updates) ─────────────────────────────────────────
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const current = editor.getValue();
    if (value == null || value === current) {
      lastValueRef.current = current;
      return;
    }
    applyingRemoteRef.current = true;
    const position = editor.getPosition();
    const scrollTop = editor.getScrollTop();
    editor.setValue(value);
    if (position) editor.setPosition(position);
    editor.setScrollTop(scrollTop);
    lastValueRef.current = value;
    // Release the guard on the next tick so Monaco's change event is ignored.
    setTimeout(() => {
      applyingRemoteRef.current = false;
    }, 0);
  }, [value, filePath]);

  // ── Remote cursors → decorations ──────────────────────────────────────────
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const collection = decorationsRef.current;
    if (!editor || !monaco || !collection) return;

    const decorations = [];
    for (const [socketId, cursor] of Object.entries(remoteCursors || {})) {
      if (!cursor || socketId === mySocketId) continue;
      const colors = colorFromString(cursor.name || socketId);
      const label = cursor.name || 'Guest';

      if (cursor.selection?.start && cursor.selection?.end) {
        decorations.push({
          range: new monaco.Range(
            cursor.selection.start.lineNumber,
            cursor.selection.start.column,
            cursor.selection.end.lineNumber,
            cursor.selection.end.column,
          ),
          options: {
            className: 'remote-selection',
            inlineClassName: 'remote-selection-inline',
            stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
            overviewRuler: {
              color: colors.solid,
              position: monaco.editor.OverviewRulerLane.Right,
            },
            zIndex: 3,
          },
        });
      }

      if (cursor.cursor?.lineNumber) {
        decorations.push({
          range: new monaco.Range(
            cursor.cursor.lineNumber,
            cursor.cursor.column,
            cursor.cursor.lineNumber,
            cursor.cursor.column,
          ),
          options: {
            className: 'remote-caret',
            beforeContentClassName: 'remote-caret-badge',
            after: {
              content: ` ${label} `,
              inlineClassName: 'remote-caret-label',
            },
            stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
            zIndex: 4,
          },
        });
      }
    }

    collection.set(decorations);
  }, [remoteCursors, mySocketId, filePath]);

  // ── Options that change live ──────────────────────────────────────────────
  useEffect(() => {
    editorRef.current?.updateOptions({
      fontSize,
      tabSize,
      minimap: { enabled: minimap, renderCharacters: false },
      wordWrap: wordWrap ? 'on' : 'off',
      readOnly,
      cursorBlinking: keybinding === 'vim' ? 'solid' : 'smooth',
      renderLineHighlight: 'all',
      smoothScrolling: true,
      padding: { top: 12, bottom: 40 },
    });
  }, [fontSize, tabSize, minimap, wordWrap, readOnly, keybinding]);

  // ── Themes ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (monacoRef.current) monacoRef.current.editor.setTheme(monacoTheme);
  }, [monacoTheme]);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => editorRef.current?.focus(),
      getValue: () => editorRef.current?.getValue() ?? '',
      setValue: (next) => {
        applyingRemoteRef.current = true;
        editorRef.current?.setValue(next);
        lastValueRef.current = next;
        setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 0);
      },
      insert: (text) => {
        const editor = editorRef.current;
        if (!editor) return;
        const selection = editor.getSelection();
        editor.executeEdits('sparkpad', [{ range: selection, text, forceMoveMarkers: true }]);
        editor.focus();
      },
      revealLine: (line) => editorRef.current?.revealLineInCenter(line),
      format: () => editorRef.current?.getAction('editor.action.formatDocument')?.run(),
      triggerSuggest: () => editorRef.current?.trigger('keyboard', 'editor.action.triggerSuggest', {}),
      commandPalette: () => editorRef.current?.getAction('editor.action.quickCommand')?.run(),
      getEditor: () => editorRef.current,
      getMonaco: () => monacoRef.current,
      setVim: () => {},
    }),
    [],
  );

  return (
    <div className={`relative h-full w-full ${className}`}>
      {!monacoReady ? (
        <div className="flex h-full items-center justify-center gap-2 text-xs text-muted">
          <span className="pulse-dot" /> Loading editor…
        </div>
      ) : (
      <Editor
        height="100%"
        theme={monacoTheme}
        language={MONACO_LANG[language] || 'plaintext'}
        path={filePath ? `file:///${filePath}` : undefined}
        defaultValue={value ?? ''}
        beforeMount={handleBeforeMount}
        onMount={handleMount}
        loading={
          <div className="flex h-full items-center justify-center gap-2 text-xs text-muted">
            <span className="pulse-dot" /> Loading Monaco…
          </div>
        }
        options={{
          fontSize,
          tabSize,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
          fontLigatures: true,
          minimap: { enabled: minimap, renderCharacters: false },
          wordWrap: wordWrap ? 'on' : 'off',
          lineNumbers: 'on',
          glyphMargin: false,
          folding: true,
          renderLineHighlight: 'all',
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
          bracketPairColorization: { enabled: true },
          guides: { bracketPairs: true, indentation: true },
          padding: { top: 12, bottom: 40 },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          readOnly,
          contextmenu: true,
          quickSuggestions: { other: true, comments: false, strings: false },
          suggestOnTriggerCharacters: true,
          acceptSuggestionOnEnter: 'on',
          tabCompletion: 'on',
          formatOnPaste: true,
          scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
          stickyScroll: { enabled: false },
          overviewRulerBorder: false,
          occurrencesHighlight: 'singleFile',
          renderWhitespace: 'selection',
          ...(isSpark ? { cursorWidth: 2 } : {}),
        }}
      />
      )}

      {/* Remote caret styling (Monaco decorations are plain class names). */}
      <style jsx global>{`
        .remote-caret {
          border-left: 2px solid var(--caret-color, rgb(var(--accent)));
        }
        .remote-caret-label {
          background: rgb(var(--accent) / 0.9);
          color: #04140f;
          border-radius: 3px;
          font-size: 9px;
          font-weight: 700;
          letter-spacing: 0.02em;
          padding: 1px 3px;
          margin-left: 1px;
        }
        .remote-selection-inline {
          background: rgb(var(--accent) / 0.18);
        }
      `}</style>
    </div>
  );
});

export default CodeEditor;
