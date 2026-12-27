import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from "@codemirror/commands";
import { HighlightStyle, bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { type Diagnostic, lintKeymap, setDiagnostics } from "@codemirror/lint";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState, type Extension, Prec } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers, placeholder as placeholderText } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { type RefObject, useEffect, useRef, useState } from "react";
import type { AssistChange, EditorAssist, EditorAssistContext } from "./assist.js";
import { CHECK_PAUSE, editorChecks } from "./checks.js";
import { type Ghost, ghostSuggestions } from "./ghost.js";
import { undo } from "@codemirror/commands";

/** A problem to mark in an editor's text: from a failed query, a linter, a model's review. Positions are 1-based. */
export interface EditorProblem {
  message: string;
  /** The line; 0 or missing marks the whole first line. */
  line?: number;
  column?: number;
  /** Where the problem ends; missing marks the word at `column`. */
  endLine?: number;
  endColumn?: number;
  /** Defaults to "error". */
  severity?: "error" | "warning" | "info";
}

// CodeMirror's search panel in sentence case, as every control in the library is.
const SEARCH_WORDS = EditorState.phrases.of({
  Find: "Find",
  Replace: "Replace",
  next: "Next",
  previous: "Previous",
  all: "All",
  "match case": "Match case",
  regexp: "Regular expression",
  "by word": "Whole word",
  replace: "Replace",
  "replace all": "Replace all",
  close: "Close",
  "Go to line": "Go to line",
  go: "Go",
});

// A text put in whole is an undo step of its own. Without this the editor joins it to what was typed in the half second
// before it, and undoing a format throws away the typing too.
const ALONE = isolateHistory.of("full");

// Every colour is a theme variable, so the editor follows ThemeProvider with no re-creation.
export const editorTheme = EditorView.theme({
  "&": { color: "var(--sf-color-text)", backgroundColor: "var(--sf-color-bg)", fontSize: "var(--sf-font-size)" },
  "&.cm-focused": { outline: "2px solid var(--sf-color-focus)", outlineOffset: "-1px" },
  ".cm-content": { fontFamily: "var(--sf-font-mono)", caretColor: "var(--sf-color-text)", padding: "var(--sf-space-2) 0" },
  ".cm-scroller": { fontFamily: "var(--sf-font-mono)", lineHeight: "1.6" },
  ".cm-gutters": { backgroundColor: "var(--sf-color-surface)", color: "var(--sf-color-muted)", border: "none" },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--sf-color-surface) 60%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--sf-color-text)" },
  ".cm-cursor": { borderLeftColor: "var(--sf-color-text)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--sf-color-accent-soft)",
  },
  ".cm-matchingBracket": { backgroundColor: "var(--sf-color-accent-soft)", outline: "1px solid var(--sf-color-border-strong)" },
  ".cm-selectionMatch": { backgroundColor: "color-mix(in srgb, var(--sf-color-accent-soft) 60%, transparent)" },
  ".cm-searchMatch": { backgroundColor: "var(--sf-color-accent-soft)", outline: "1px solid var(--sf-color-border-strong)" },
  ".cm-searchMatch-selected": { backgroundColor: "var(--sf-color-accent)", color: "var(--sf-color-on-accent)" },
  ".cm-placeholder": { color: "var(--sf-color-muted)" },
  ".cm-foldPlaceholder": { backgroundColor: "var(--sf-color-fill-2)", color: "var(--sf-color-muted)", border: "none", padding: "0 var(--sf-space-1)" },
  ".cm-panels": { backgroundColor: "var(--sf-color-surface)", color: "var(--sf-color-text)" },
  ".cm-panels-bottom": { borderTop: "1px solid var(--sf-color-border)" },
  ".cm-panels-top": { borderBottom: "1px solid var(--sf-color-border)" },
  ".cm-search": { padding: "var(--sf-space-2)", gap: "var(--sf-space-2)", fontSize: "var(--sf-font-size-sm)", fontFamily: "var(--sf-font)" },
  ".cm-search input, .cm-search button, .cm-search label": { fontSize: "var(--sf-font-size-sm)", margin: "0 var(--sf-space-1)" },
  ".cm-search label": { display: "inline-flex", alignItems: "center", gap: "var(--sf-space-1)", minHeight: "var(--sf-target-min)" },
  ".cm-panel.cm-search [name=close]": {
    minWidth: "var(--sf-target-min)",
    minHeight: "var(--sf-target-min)",
    color: "var(--sf-color-muted)",
    fontSize: "var(--sf-font-size)",
    borderRadius: "var(--sf-radius)",
  },
  ".cm-textfield": {
    backgroundColor: "var(--sf-color-bg)",
    color: "var(--sf-color-text)",
    border: "1px solid var(--sf-color-border-strong)",
    borderRadius: "var(--sf-radius)",
    minHeight: "var(--sf-target-min)",
  },
  ".cm-button": {
    backgroundImage: "none",
    backgroundColor: "var(--sf-color-fill-2)",
    color: "var(--sf-color-text)",
    border: "1px solid var(--sf-color-edge, transparent)",
    borderRadius: "var(--sf-radius)",
    minHeight: "var(--sf-target-min)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--sf-color-surface)",
    color: "var(--sf-color-text)",
    border: "1px solid var(--sf-color-border-strong)",
    borderRadius: "var(--sf-radius)",
    overflow: "hidden",
  },
  // A list or a message never runs wider than the window: a long row ends in an ellipsis and a long message wraps.
  ".cm-tooltip.cm-tooltip-autocomplete > ul": { maxWidth: "min(42rem, 90vw)" },
  ".cm-tooltip-autocomplete ul li": { overflow: "hidden", textOverflow: "ellipsis" },
  ".cm-tooltip-lint, .cm-tooltip-hover": { maxWidth: "min(36rem, 90vw)" },
  ".cm-diagnostic": { whiteSpace: "pre-wrap" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "var(--sf-color-accent)",
    color: "var(--sf-color-on-accent)",
  },
  ".cm-completionDetail": { color: "inherit", opacity: "0.75", fontStyle: "normal", marginLeft: "var(--sf-space-2)" },
  ".cm-completionInfo": { padding: "var(--sf-space-2)", maxWidth: "40ch" },
  ".cm-diagnostic-error": { borderLeftColor: "var(--sf-color-danger)" },
  ".cm-diagnostic-warning": { borderLeftColor: "var(--sf-color-warning)" },
  ".cm-lintRange-error": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--sf-color-danger)",
    textUnderlineOffset: "3px",
  },
  ".cm-lintRange-warning": {
    backgroundImage: "none",
    textDecoration: "underline wavy var(--sf-color-warning)",
    textUnderlineOffset: "3px",
  },
});

// The same theme tokens as every other code block (--sf-code-*), so the editor changes with the theme.
export const editorHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: "var(--sf-code-keyword)", fontWeight: "600" },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: "var(--sf-code-string)" },
  { tag: [tags.number], color: "var(--sf-code-number)" },
  { tag: [tags.bool, tags.null, tags.atom], color: "var(--sf-code-literal)" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "var(--sf-code-comment)", fontStyle: "italic" },
  { tag: [tags.typeName, tags.className, tags.standard(tags.name), tags.namespace], color: "var(--sf-code-type)" },
  { tag: [tags.function(tags.variableName), tags.function(tags.name), tags.function(tags.propertyName)], color: "var(--sf-code-function)" },
  { tag: [tags.propertyName, tags.special(tags.name), tags.attributeName], color: "var(--sf-code-property)" },
  { tag: [tags.tagName, tags.heading], color: "var(--sf-code-keyword)", fontWeight: "600" },
  { tag: [tags.link, tags.url], color: "var(--sf-code-string)", textDecoration: "underline" },
  { tag: [tags.emphasis], fontStyle: "italic" },
  { tag: [tags.strong], fontWeight: "600" },
  { tag: [tags.punctuation, tags.operator, tags.bracket, tags.angleBracket], color: "var(--sf-code-punctuation)" },
]);

/** Problems as CodeMirror diagnostics, each kept inside the text. */
export function diagnosticsOf(state: EditorState, problems: readonly EditorProblem[]): Diagnostic[] {
  const doc = state.doc;
  const at = (line: number | undefined, column: number | undefined) => {
    const l = doc.line(Math.max(1, Math.min(doc.lines, line || 1)));
    return line ? Math.min(l.to, l.from + Math.max(0, (column ?? 1) - 1)) : l.from;
  };
  return problems.map((problem) => {
    const from = at(problem.line, problem.column);
    let to: number;
    if (problem.endLine || problem.endColumn) to = Math.max(from, at(problem.endLine ?? problem.line, problem.endColumn));
    else if (!problem.line) to = doc.line(1).to;
    else to = Math.min(doc.lineAt(from).to, Math.max(from + 1, state.wordAt(from)?.to ?? from + 1));
    // A place at the end of a line (a parser that ran out of text) marks the last character, so it can be seen.
    const start = to <= from && from > doc.lineAt(from).from ? from - 1 : from;
    return { from: start, to: Math.max(to, from), severity: problem.severity ?? "error", message: problem.message };
  });
}

export interface EditorOptions {
  value: string;
  onChange(value: string): void;
  /** Cmd/Ctrl+Enter, with the selected text or all of it. */
  onRun?(text: string): void;
  /** Shift+Alt+F: the whole text, formatted. A throw is marked in the text, in its own words. */
  format?(text: string): string | Promise<string>;
  /** The language and anything that goes with it (completion, folding); may arrive later. Swapped in place. */
  language: Extension | Promise<Extension>;
  /** A key for `language`: it is reconfigured when this changes. */
  languageKey: string;
  readOnly: boolean;
  problems: readonly EditorProblem[];
  label: string;
  placeholder?: string;
  lineNumbers: boolean;
  /** Help from an agent or a service: suggestions as typed, a fix for a problem, an explanation. */
  assist?: EditorAssist;
  /** What the assist is told about the code besides the text. */
  assistContext: EditorAssistContext;
}

/** What the assist last did, said under the editor. */
export interface AssistNote {
  kind: "working" | "explained" | "fixed" | "written" | "declined" | "failed";
  text: string;
  by?: string;
}

/** The assist as the editor's own bar uses it. */
export interface AssistControls {
  note?: AssistNote;
  /** The suggestion on show, said for a screen reader with who wrote it. */
  suggestion?: { text: string; by?: string };
  explain?(): void;
  /** Writes or rewrites the text to what the person asked for in words. */
  write?(instruction: string): void;
  undoFix?(): void;
  dismiss(): void;
}

/**
 * One CodeMirror editor in `host`, made once and changed in place: the text when `value` changes from outside, the
 * language, read-only and the problems. What every editor here shares: history, search and replace (Cmd/Ctrl+F),
 * folding, bracket matching, completion, the theme's colours, run and format.
 */
export function useCodeMirror(host: RefObject<HTMLDivElement | null>, options: EditorOptions) {
  const view = useRef<EditorView | undefined>(undefined);
  const language = useRef(new Compartment());
  const editable = useRef(new Compartment());
  const formatted = useRef<EditorProblem | undefined>(undefined);
  const [note, setNote] = useState<AssistNote>();
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const asking = useRef<AbortController | undefined>(undefined);
  const fixedAt = useRef<string | undefined>(undefined);
  // What the language's own checks found in the text as it now is; cleared at each change until they run again.
  const checked = useRef<readonly Diagnostic[]>([]);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Handlers change every render; the editor reads the latest through a ref.
  const latest = useRef(options);
  latest.current = options;

  /** Asks the assist once, with what it said or why it failed under the editor; a second question stops the first. */
  const ask = <T,>(working: string, question: (signal: AbortSignal) => Promise<T>, done: (answer: T) => AssistNote | undefined) => {
    asking.current?.abort();
    const controller = new AbortController();
    asking.current = controller;
    setNote({ kind: "working", text: working });
    question(controller.signal).then(
      (answer) => !controller.signal.aborted && setNote(done(answer)),
      (error: unknown) => !controller.signal.aborted && setNote({ kind: "failed", text: `No answer came: ${error instanceof Error ? error.message : String(error)}` }),
    );
  };

  /** Puts the assist's new text in, as one change, once the person asked for it by pressing Fix or Write. */
  const put = (target: EditorView, kind: "fixed" | "written", working: string, question: (code: string, signal: AbortSignal) => Promise<AssistChange>) => {
    const code = target.state.doc.toString();
    const what = kind === "fixed" ? "the fix" : "it";
    ask(working, (signal) => question(code, signal), (answer) => {
      // An answer in words alone (it cannot be written from these tables) is still an answer, not a failure.
      if (answer.code === undefined) return { kind: "declined", text: answer.text || "Nothing was changed.", by: answer.by };
      // Only over the text it was asked about: what was typed meanwhile is never overwritten.
      if (target.state.doc.toString() !== code) return { kind: "failed", text: `The text changed while ${what} was asked for, so nothing was put in. Ask again.` };
      if (answer.code === code) return { kind, text: answer.text || "No change was needed.", by: answer.by };
      target.dispatch({ changes: { from: 0, to: code.length, insert: answer.code }, userEvent: kind === "fixed" ? "assist.fix" : "assist.write", annotations: ALONE });
      fixedAt.current = answer.code;
      return { kind, text: answer.text || (kind === "fixed" ? "Fixed." : "Written."), by: answer.by };
    });
  };

  const fix = (target: EditorView, problem: EditorProblem) => {
    const assist = latest.current.assist;
    if (assist?.fix) put(target, "fixed", "Asking for a fix…", (code, signal) => assist.fix!({ ...latest.current.assistContext, code, problem }, signal));
  };

  const mark = (target: EditorView) => {
    const fixable = latest.current.assist?.fix && !target.state.readOnly;
    const all = [...latest.current.problems, ...(formatted.current ? [formatted.current] : [])];
    const diagnostics = diagnosticsOf(target.state, all).map((diagnostic, at) =>
      fixable && at < latest.current.problems.length && diagnostic.severity !== "info" ? { ...diagnostic, actions: [{ name: "Fix", apply: (view: EditorView) => fix(view, all[at]!) }] } : diagnostic,
    );
    target.dispatch(setDiagnostics(target.state, [...diagnostics, ...checked.current]));
  };

  const check = (target: EditorView) => {
    if (checkTimer.current) clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(() => {
      checkTimer.current = undefined;
      if (view.current !== target) return;
      checked.current = target.state.facet(editorChecks).flatMap((run) => {
        try {
          return run(target);
        } catch {
          return []; // A check that breaks says nothing; the text is still edited.
        }
      });
      mark(target);
    }, CHECK_PAUSE);
  };

  useEffect(() => {
    if (!host.current) return;
    const run = (target: EditorView) => {
      const { from, to } = target.state.selection.main;
      latest.current.onRun?.(from === to ? target.state.doc.toString() : target.state.sliceDoc(from, to));
      return Boolean(latest.current.onRun);
    };
    const format = (target: EditorView) => {
      const formatter = latest.current.format;
      if (!formatter || target.state.readOnly) return false;
      const before = target.state.doc.toString();
      Promise.resolve()
        .then(() => formatter(before))
        .then(
          (after) => {
            formatted.current = undefined;
            // Only if nothing was typed meanwhile, and as one step, so one undo takes it back.
            if (target.state.doc.toString() === before && after !== before) target.dispatch({ changes: { from: 0, to: before.length, insert: after }, userEvent: "format", annotations: ALONE });
            mark(target);
          },
          (error: unknown) => {
            formatted.current = { message: `This could not be formatted: ${error instanceof Error ? error.message : String(error)}`, severity: "warning", ...positionIn(error) };
            mark(target);
          },
        );
      return true;
    };
    const created = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          latest.current.lineNumbers ? [lineNumbers(), foldGutter()] : [],
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          autocompletion(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          search({ top: true }),
          SEARCH_WORDS,
          syntaxHighlighting(editorHighlight),
          editorTheme,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": latest.current.label }),
          placeholderText(latest.current.placeholder ?? ""),
          Prec.highest(keymap.of([{ key: "Mod-Enter", run }, { key: "Shift-Alt-f", run: format }])),
          ghostSuggestions(() => ({ assist: latest.current.assist, context: latest.current.assistContext, onGhost: setGhost })),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, ...lintKeymap, indentWithTab]),
          language.current.of([]),
          editable.current.of([EditorState.readOnly.of(latest.current.readOnly), EditorView.editable.of(!latest.current.readOnly)]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              formatted.current = undefined;
              checked.current = [];
              check(update.view);
              // A fix can be undone from the bar only while the text is what the fix made.
              if (fixedAt.current !== undefined && update.state.doc.toString() !== fixedAt.current) fixedAt.current = undefined;
              latest.current.onChange(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    view.current = created;
    // Text taller or wider than the box scrolls: the box is then a stop of its own, so a keyboard reaches what lies out of view.
    const scroller = created.scrollDOM;
    const reach = () => {
      if (scroller.scrollHeight > scroller.clientHeight + 1 || scroller.scrollWidth > scroller.clientWidth + 1) scroller.tabIndex = 0;
      else scroller.tabIndex = -1;
    };
    const watch = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(reach);
    watch?.observe(scroller);
    watch?.observe(created.contentDOM);
    return () => {
      watch?.disconnect();
      asking.current?.abort();
      if (checkTimer.current) clearTimeout(checkTimer.current);
      created.destroy();
      view.current = undefined;
    };
    // The editor is made once; later changes are applied by the effects below.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const current = view.current;
    if (current && current.state.doc.toString() !== options.value) current.dispatch({ changes: { from: 0, to: current.state.doc.length, insert: options.value }, annotations: ALONE });
  }, [options.value]);

  useEffect(() => {
    let stale = false;
    Promise.resolve(options.language).then(
      (extension) => {
        if (stale || !view.current) return;
        view.current.dispatch({ effects: language.current.reconfigure(extension) });
        check(view.current);
      },
      () => undefined, // A language that cannot load leaves the text plain; it is still edited.
    );
    return () => void (stale = true);
  }, [options.languageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    view.current?.dispatch({ effects: editable.current.reconfigure([EditorState.readOnly.of(options.readOnly), EditorView.editable.of(!options.readOnly)]) });
  }, [options.readOnly]);

  const problemsKey = JSON.stringify(options.problems);
  useEffect(() => {
    if (view.current) mark(view.current);
  }, [problemsKey, options.value]); // eslint-disable-line react-hooks/exhaustive-deps

  const assist = options.assist;
  const controls: AssistControls = {
    note,
    ...(ghost ? { suggestion: { text: ghost.text, ...(ghost.by ? { by: ghost.by } : {}) } } : {}),
    dismiss: () => (asking.current?.abort(), setNote(undefined)),
    ...(assist?.explain
      ? {
          explain: () => {
            const current = view.current;
            if (!current) return;
            const { from, to } = current.state.selection.main;
            const code = current.state.doc.toString();
            const selected = from === to ? undefined : current.state.sliceDoc(from, to);
            ask(selected ? "Explaining the selected part…" : "Explaining…", (signal) => assist.explain!({ ...latest.current.assistContext, code, ...(selected ? { selected } : {}) }, signal), (answer) => ({ kind: "explained", text: answer.text, by: answer.by }));
          },
        }
      : {}),
    ...(assist?.write && !options.readOnly
      ? {
          write: (instruction: string) => {
            const current = view.current;
            if (current && instruction.trim()) put(current, "written", "Writing…", (code, signal) => assist.write!({ ...latest.current.assistContext, code, instruction: instruction.trim() }, signal));
          },
        }
      : {}),
    ...((note?.kind === "fixed" || note?.kind === "written") && fixedAt.current !== undefined
      ? {
          undoFix: () => {
            const current = view.current;
            if (current && current.state.doc.toString() === fixedAt.current) undo(current);
            fixedAt.current = undefined;
            setNote(undefined);
          },
        }
      : {}),
  };
  return { view, assist: controls };
}

/** Where a formatter's error says the problem is, when it says (sql-formatter: "line 3 column 7"). */
function positionIn(error: unknown): Pick<EditorProblem, "line" | "column"> {
  const text = error instanceof Error ? error.message : String(error);
  const found = /line (\d+) column (\d+)/i.exec(text);
  return found ? { line: Number(found[1]), column: Number(found[2]) } : {};
}
