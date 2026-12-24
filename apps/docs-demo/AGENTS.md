# `apps/docs-demo`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `apps/docs-demo` | A page to try the document editors by hand: the deck editor, the report editor and a mock-up board, with their Data panel. Private, never published; no tests of its own. |

- **It is a host, not a library.** What belongs to any host (a document's shape, an editor, an export) goes in `packages/document`, `packages/runtime` or `packages/spec`; `src/main.tsx` only keeps state in the browser, wires the editors together and stands in for what a real host supplies.
- **Built once, then served**: `vite build` writes `dist`, and `serve.mjs` serves `local/` in front of `dist` on 127.0.0.1 and answers `/api/ask` by running the `claude` command of whoever runs it. It reads and keeps no key. There is no dev server with hot reload; rebuild and reload the page.
- **`local/` is not committed** (root `.gitignore`). It is for a deck of a person's own and its pictures, which may show things that must not be published. Never move files from it into `public/` or name them in a commit. `public/deck.json` is the sample and has only made-up numbers.
- **The "warehouse" is a stand-in**: `memoryDataSource` over the sample's tables and a made-up `stays_by_payer`, answering only `SELECT * FROM <table>`. It shows how `sources` and `runQuery` are passed to the editors; it is not a connection.
- The library packages are read from their built `dist`: after changing one, run `pnpm exec turbo run build --filter=@surfaces-ui/spec...` before building here.
