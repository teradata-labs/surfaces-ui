# `apps/recipes`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `apps/recipes` | Recipes: each folder is `recipe.md`, the source it shows and a test. `pnpm docs:gen` writes `docs/recipes`, splicing the tested source in at each `{{file: x}}` line. A recipe is not done until its test passes. |

- **A recipe may have a page of its own** to be seen in a browser: `index.html`, `main.tsx` and a `vite.config.ts` in its folder, served with `pnpm --filter @surfaces-ui/recipes exec vite src/<recipe>`. `generate-app` has one (`Page.tsx`: the scripted model's three apps, what `write_app` told it each time, and the kept app running), and `apps/e2e/tests/generate-app.spec.ts` drives it in Chromium. A page with a scripted model says on the page that it is scripted. `generate-app/retail.test.ts` starts the dev server on the seeds and checks the `create-surfaces` template's `app.json` against the retail sample with `validateAppData`.
- **The app recipes** (`storefront`, `compute-setup`, `mui-components`, `web-components`) are the worked examples of [docs/build-an-app.md](../../docs/build-an-app.md); change that page with them. Each has a page, a spec of the same name in `apps/e2e/tests` (all four served by one Vite server, `RECIPES_PORT`), and a `screenshots/` folder taken by that spec (`SURFACES_EVIDENCE_DIR=… pnpm e2e <recipe>`, then `convert in.png -resize 960x -dither None -colors 64 PNG8:out.png`; a phone shot is kept at 390 wide). `recipe.md` shows them as markdown images whose address starts `screenshots/`, which `docs:gen` links where they are, since it rewrites `docs/recipes` whole; a picture that is not there fails `docs:gen`.
- `web-components` reuses the MUI recipe's document, catalog and backend (`../mui-components/`) on purpose: a catalog says what a component takes, not how it is drawn. Change the desk there and both recipes follow. Its elements are written with no framework, so `elements.ts` imports nothing from Surfaces UI; `renderers.tsx` maps the runtime's approval request onto `<desk-confirm>`'s plain question. React 19 listens for a custom element's events by the prop's name after `on`, case kept: `ondesk-input` hears `desk-input`.
- **jsdom has no `HTMLDialogElement.showModal` or `close`**: an element that uses a `<dialog>` falls back to the `open` attribute when they are missing, and the browser spec checks the real modal.

## The app generation eval

`src/generate-app/eval` is the harness behind [docs/evals/app-generation.md](../../docs/evals/app-generation.md): `briefs.ts` (what a person asks for), `generate.ts` (one run through the recipe's own `appAgent`, counting every model call), `render.ts` (a kept app drawn in Chromium through `viewer/`, the shell `create-surfaces` writes without its chat), `report.ts` and `run.ts`. `pnpm eval:apps` runs `eval.live.test.ts`, which is skipped unless `SURFACES_EVAL_APPS=1` and a key are set; `eval.test.ts` always runs.

- **Counts come from the API's own messages.** The adapter's `usage` event adds cache reads into input, so `generate.ts` watches `client.beta.messages.stream` for each `finalMessage`. A model with no price in `pricing.ts` has no cost; never fill one in by guessing.
- **A figure is checked with a query the harness writes itself** (`figureSql`), never with the library's own rewriting, and as a double: a DECIMAL comes out of Arrow as its unscaled integer, which once made a right page look wrong by a factor of 100.
- **The budget stops new runs, not runs under way**, so a pass can end a few runs over; Fable's vague brief alone cost $2.41.
- Results (`docs/evals/app-generation/results/<label>.json` and `.md`) are committed; kept apps and screenshots (`apps/recipes/.eval`) are not. Commit a few screenshots by hand, at 960 pixels wide and 64 colours.
- The local Playwright (1.65) does not find the machine's Chromium in a cloud session: pass `SURFACES_EVAL_CHROMIUM=/opt/pw-browsers/chromium`.

## Conformance

A recipe that implements one of the library's interfaces (`own-datasource`, `own-operations`, `rest-datasource`) has a `conformance.test.ts` that runs `@surfaces-ui/data/conformance` on it, one test per check. `rest-datasource` was written by an agent given only `docs/adapters.md` and the suite, over the made-up API in `stockApi.ts`; do not make the API cleverer to suit the adapter, since what it cannot do (grouping) is the point.

## The retry eval

`src/retry-eval` is the harness behind [docs/evals/retry.md](../../docs/evals/retry.md) (what is tested, how to run it, how to read the report; record live results there). It checks Retry with real models: `run.ts` asks a question whose price check times out once (`evalTools`), presses Retry on the failed step as the chat does (a control with `about`, `resume`), and measures what the chat would show: the rerun drawn in place as attempt 2, the model's `revise_answer` matched exactly, loosely or not at all, and any text added instead of a correction. `retry.test.ts` runs it on a scripted model and always runs; `pnpm eval:retry` runs `retry.live.test.ts` on every backend whose variables are set (Claude, an OpenAI-compatible API, a local model, the test Loom; the file's head lists them), and is skipped otherwise. Reports go to `apps/recipes/.eval/retry/`, not committed. The figures the tools return are written for the eval, not queried, and the report says so. A cloud session's Claude key may be refused by the key's own organization ("Access restricted by network policy"), so the live run is for a person's own machine.
