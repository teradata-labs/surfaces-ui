# `packages/components/src/editor`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `SqlEditor` / `useSqlSchema` | Writing SQL | `value`, `onChange`, `onRun`, `dialect`, `schema` (names, or `SqlColumn`s with `type` and `description`), `error`, `problems`, `format` |
| `CodeEditor` | Writing code in another language | `value`, `onChange`, `language` (`CodeLanguage`), `onRun`, `format`, `problems`, `lineNumbers` |
| `EditorAssist` (`assist` on both) | Agent help: suggestions, Fix, Explain | `complete`, `fix`, `explain`; `agentEditorAssist(backend)` in `@surfaces-ui/chat` |
| `formatSql` / `formatJson` | Formatting outside an editor | `formatSql(code, dialect)` is async |

## Rules

- **One editor.** `setup.ts` (`useCodeMirror`) is what both editors are: the theme, the keys, search, folding, completion, problems and format. A feature goes there, not into one of them. Every colour in it is an `--sf-*` variable, CodeMirror's own search panel included.
- **A language is loaded when an editor asks for it** (`languages.ts`, a dynamic import each), so a page with one SQL box carries no Python. `languageNames.ts` holds the names and `codeLanguageOf` and imports nothing, so it can be exported without CodeMirror.
- **Formatting is one change and never fights typing.** Shift+Alt+F formats the whole text; the result is applied only if nothing was typed meanwhile, as one transaction, so one undo takes it back. A formatter that throws is shown as a warning in the text at the place it names ("line 3 column 7"), never as an alert. SQL uses sql-formatter, loaded on first use; it has no Teradata, so Teradata is laid out as standard SQL and its own words are kept as written. Python, Go and the rest have no formatter in the browser: the host passes `format`.
- **SQL's dialects add words to the dialect they are closest to** (`sqlDialects.ts`): Teradata to standard SQL, DuckDB to PostgreSQL. lang-sql gives a dialect with its own `keywords` only those, and does not export standard SQL's, so ours are copied from it (`STANDARD_KEYWORDS`, `STANDARD_TYPES`); `editor.test.tsx` fails when lang-sql knows a standard word they lack.
- **An agent's help is offered, never applied.** `assist.ts` is the interface and imports no agent: the UI layer cannot (`check:boundaries`), so the adapter over an `AgentBackend` is `agentEditorAssist` in `@surfaces-ui/chat`. A suggestion (`ghost.ts`) is asked only after a pause in what a person typed (`input.type` or `delete`, never a format, a fix or a value set from outside), only at the end of a line or before closing brackets, and not while a completion list is open (`completionStatus` "active"; "pending" is after almost every key and does not count). Typing aborts the question; an answer is shown only if the text and cursor are as they were, greyed and `aria-hidden`, with the `AssistBar` saying it to screen readers. Tab takes it as one change. Fix is a diagnostic action on the host's problems (not on JSON's own linter), applied only if the text is unchanged since it was asked, as one change with "Undo the fix". Every answer shows who gave it.
- **The page script has none of this.** `packages/page` swaps `SqlEditor.js`, `CodeEditor.js` and `format.js` for `plain-editor.tsx`, which must export every name they do. A new export from one of them is added there too, or the page build fails.
- **Tests run in jsdom**, which has no layout: `editor.test.tsx` gives `Range` empty rectangles. Keys are sent as `keydown` with `keyCode`.
