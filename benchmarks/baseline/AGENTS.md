# Page benchmark harness

Builds the same page from the same brief and rows as Surfaces UI components, as HTML, and as HTML with Surfaces tags, then draws, checks and reports each. [README.md](README.md) has every flag and what is measured.

- **A real run spends money.** It needs a budget the person running it approved (`BUDGET_USD` or `--budget`). `run --fake` spends nothing.
- **Never committed:** `fixtures/` (rows pulled from a real system), `results/`, `.work/` and `.logs/`. Invented rows are in `fixtures-synthetic/`.
- **Tests are `pnpm bench:test`, not `test`.** They start Chromium and, for the docs tool, the `claude` command, so the repository's `pnpm test` and CI leave them out. `pnpm typecheck` covers the harness in CI.
- **No hand edits to a scored page.** A fault the harness finds in the library is fixed in the library, and the pages are built again.
- **Three layers, reported apart:** the floor (defects, accessibility), performance and cost (output tokens, seconds and dollars, apart from input), and customization (adherence to a team's own rules, `examples/house-style`). A judge's preference is none of the three.
- One harness process per label at a time; a finished call is never made twice.
- **The choice set (`--set choice`, `src/choice.ts`) is scored on which component was chosen**, read from the surface (`CheckContext.components`), and on what a small catalog says it cannot show. A brief there never names its answer (`choice.test.ts` holds it to that); a new one comes with its other way, so one habit cannot pass both. It has no tables of its own (`choice-tables.ts` names the earlier sets' it reads).
