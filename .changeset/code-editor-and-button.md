---
"@surfaces-ui/components": minor
---

Editing code:

- `CodeEditor`: one editor for SQL, Python, Go, JavaScript, TypeScript, JSX, TSX, HTML, CSS, JSON, Markdown and YAML, each loaded only when used, with completion, folding, bracket matching, search and replace (Cmd/Ctrl+F), run on Cmd/Ctrl+Enter, format on Shift+Alt+F, and `problems` marked where they are. JSON is checked as it is typed. `codeLanguageOf` tells the language from a file's name.
- `SqlEditor` is the same editor: it gains search and replace, folding, format on Shift+Alt+F (`formatSql`, through sql-formatter; Teradata is laid out as standard SQL), `problems` beside `error`, and Teradata's and DuckDB's own words for highlighting and completion (`QUALIFY`, `ZEROIFNULL`, `READ_PARQUET`, `SUMMARIZE` and the rest). A schema's columns may carry a `type` and a `description`, shown in the completion list; `useSqlSchema(sourceId, { details: true })` reads them from the source.
- `formatSql(code, dialect)` and `formatJson(code)` for formatting outside an editor.

A label or link drawn as a button (`.sf-button` on anything but a `button`) now centres its words, as a button does; a file picker's label had them at the top.
