# `apps/recipes`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `apps/recipes` | Recipes: each folder is `recipe.md`, the source it shows and a test. `pnpm docs:gen` writes `docs/recipes`, splicing the tested source in at each `{{file: x}}` line. A recipe is not done until its test passes. |

- **A recipe may have a page of its own** to be seen in a browser: `index.html`, `main.tsx` and a `vite.config.ts` in its folder, served with `pnpm --filter @surfaces-ui/recipes exec vite src/<recipe>`. `generate-app` has one (`Page.tsx`: the scripted model's three apps, what `write_app` told it each time, and the kept app running), and `apps/e2e/tests/generate-app.spec.ts` drives it in Chromium. A page with a scripted model says on the page that it is scripted. `generate-app/retail.test.ts` starts the dev server on the seeds and checks the `create-surfaces` template's `app.json` against the retail sample with `validateAppData`.
