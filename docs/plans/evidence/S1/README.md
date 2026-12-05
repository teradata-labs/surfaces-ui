# S1 evidence: operations, the contract and the server

What was run on 5 December 2026 for [operations.md](../../operations.md), step 1. There is no interface for operations yet, so the page here only prints what the server answers.

## How to run it again

```bash
pnpm build
pnpm serve                                # the repo's surfaces.config.ts, with its three sample operations
node docs/plans/evidence/S1/run.mjs       # SURFACES_CHROMIUM=/path/to/chromium when Playwright's own is not installed
```

`run.mjs` builds `page/` with Vite, opens it in Chromium at 1280 × 800 and 390 × 844 in light and dark, presses each button with Tab and Enter, runs axe (the WCAG 2.2 A and AA tags and target size, as `axeViolations` in `apps/e2e/tests/helpers.ts`) at four points, and writes the screenshots and `report.json`. It exits with an error on any axe violation, console error, sideways scroll or wrong focus order.

## What the page did, through `connectOperations`, against `pnpm serve`

| Press | Reply |
|---|---|
| Add a note (low risk) | `DONE`, 1 changed. The same idempotency key sent again got the first run's id back: it ran once |
| Clear notes (high risk): ask | `NEEDS_APPROVAL`, with the subject `{ operation, args }`; the digest worked out in the browser matched the server's |
| Approve and run | `DONE`. The same approval sent again: `REFUSED` |
| Approve, then change an argument | `REFUSED`: approved for order 41, sent for order 42 |
| Flag matching orders | `NEEDS_APPROVAL` naming 12 rows the server read through DuckDB, then `DONE` (12 changed) on the first run and `PARTIAL` (12 left alone, already flagged) on later ones. Every order (5,000 rows): `REFUSED` whole, past the limit of 1,000 |
| Send bad arguments | `INVALID` with an error for each of three fields; an undefined operation: `INVALID` |
| Read the run log | The lines below |

## Results

| Size | Scheme | axe violations (loaded, after low, needs approval, all replies) | Console errors | Focus order by Tab |
|---|---|---|---|---|
| 1280 × 800 | light | 0, 0, 0, 0 | 0 | the seven buttons in order |
| 1280 × 800 | dark | 0, 0, 0, 0 | 0 | the seven buttons in order |
| 390 × 844 | light | 0, 0, 0, 0 | 0 | the seven buttons in order |
| 390 × 844 | dark | 0, 0, 0, 0 | 0 | the seven buttons in order |

The replies and the run log each variant read are in [report.json](report.json).

## The run log

[runs.jsonl](runs.jsonl) is ten lines of `.surfaces/operations/runs.jsonl` from the run: the desktop, light pass. The note the page sent was "Customer rang twice: marigold-4417". Neither the file nor the server's console output holds "marigold" or "4417" (`grep -c` gave 0 for both). A line has the operation, the time, the status, a digest, counts and the approval's id.

## Screenshots

| | |
|---|---|
| Loaded: what the server defines | ![](1-loaded-desktop-light.png) |
| After the low risk operation | ![](2-low-done-desktop-light.png) |
| The high risk operation asks | ![](3-high-needs-approval-desktop-light.png) |
| All replies, desktop, light | ![](4-all-replies-desktop-light.png) |
| All replies, desktop, dark | ![](4-all-replies-desktop-dark.png) |
| All replies, phone, light | ![](4-all-replies-phone-light.png) |
| All replies, phone, dark | ![](4-all-replies-phone-dark.png) |

## Not run

- An operation that writes to a database. The sample operations change this process's memory; the only engine touched is DuckDB, read-only, for the matching rows.
- Matching rows read by Teradata, DataFusion or an MCP source.
- Sign-in. The dev server has none, so every run above is by nobody. `operationActor` is tested with a header in `stores.test.ts`, not against a real session.
- A restart between a press and its retry: idempotency keys and waiting approvals are kept in memory.
- A screen reader. axe passed and the replies are in a polite live region; nobody listened to it.
- WebKit and Firefox.
