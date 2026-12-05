# `packages/create-surfaces`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `packages/create-surfaces` | `npx create-surfaces <dir>`: writes a Vite app whose screens are all one document, `src/app.json` (a dashboard, orders that open each order, the order's page, and the chat as a `chat` slot), and one shell, `src/main.tsx` (`AppView` with `useHashLocation`, the chat over `connectAgent` in the slot; it checks `app.json` with `validateApp` when it starts, and while developing with `validateAppData` against the server, naming in the console a source, table or column that is not there; `apps/recipes/src/generate-app/retail.test.ts` holds that the template's `app.json` passes against the retail sample). Keep it that way: a new screen goes in `app.json`, not in a `.tsx` file (the test holds that `src` has only the shell), and a `surfaces.config.ts` (seeds, `anthropicAgent` when `ANTHROPIC_API_KEY` is set). It installs the released packages from npm; `--from-repo <checkout>` packs a checkout's packages into `vendor/` instead, to try changes that are not released yet. |
