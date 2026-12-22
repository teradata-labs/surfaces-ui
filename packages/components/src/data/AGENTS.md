# `packages/components/src/data`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `DataSourceProvider` / `useDataSource` | Supplying the backend to everything below it (`useOptionalDataSource` for a component that can do without one) | `dataSource` |
| `useRowWindow` | Building your own windowed view over a query | `(dataSource, query, options)` |

## Rules

- Export with `exportCsv(dataSource, request)`: it streams the whole result from the backend, a batch at a time, so the file is not limited to the grid's window (the backend's row limit still applies and is reported). Never build an export from the rows a grid happens to hold. CSV text that a spreadsheet would run as a formula is defused in `csvField`; keep that.
- Column formats (`formats={{ amount: { kind: "currency" } }}`) change how a value is written, never the value: sorting, filtering and export use the real data. Dates and times are written readably in UTC (`date`, `datetime`, and `month` for monthly rows, "Mar 2026", which also reads "2026-03" text; `iso-date` and `iso-datetime` keep the ISO text; a column is never turned into months by itself, the grid's `onAdvice` tells the author instead); `text` and `badge` take `labels`.
- A column's `values` (`ValueMap`, `values.ts`) is the one shape for how its values are worded and coloured, read by `Chart`, a grid badge (`format: "badge"`, `values` in place of `labels` and `tones`) and `FilterSelect`; `readValueMap` drops what it cannot use and names why. A badge of a `color` slot draws a dot in `--sf-series-N` beside its words, so nothing new is needed for contrast: the words are the text colour and the series colours are tested at 3:1 on every pane.
- `codeWords` (`words.ts`) is the one rule for codes as words, used by the chart's, the grid's and the filter's `words`: letters, `_` and `-` only, each part in capitals or lower case, else untouched; a digit anywhere makes an id (left whole); a lone capitalised token of 3 letters or fewer stays (`NY`, `USD`) unless it is one of a few short English words that levels and states are written with (`LOW`, `MID`, `NEW`, `OFF`; `SHORT_WORDS`), so a column of severities reads alike; a fixed list of acronyms keeps capitals; `toLowerCase` only, never the viewer's locale. Display only; never put its result in a filter, a sort or an export. A `values` entry's `color` is a slot or a name from `VALUE_HUES`.
