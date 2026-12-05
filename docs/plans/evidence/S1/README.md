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

## With no Surfaces server

`node docs/plans/evidence/S1/run-own-backend.mjs` runs the [own-operations recipe](../../../recipes/own-operations.md): its `Request` to `Response` route handler behind a plain Node `http` server, called from Chromium through the recipe's `Operations` over `fetch`. No dev server, no Connect. The script checks that every request the page made went to that one server.

| Press | Reply |
|---|---|
| Close a ticket (low risk) | `DONE`; the same key again got the first answer; with the version read before: `STALE` |
| Delete a ticket (irreversible): ask | `NEEDS_APPROVAL`, a reason required; the digest worked out in the browser matched |
| Approve | with no reason: `REFUSED`; with a reason: `DONE` |
| As someone else, and signed out | Ben deleting Ana's ticket: `REFUSED`; signed out: `REFUSED`, saying nobody is signed in; bad arguments: `INVALID` by field |

Four variants (1280 × 800 and 390 × 844, light and dark): axe violations 0 at each of three points, console errors 0, no sideways scroll, the five buttons pressed with Tab and Enter. Replies are in [report-own-backend.json](report-own-backend.json).

| | |
|---|---|
| Desktop, light | ![](5-own-backend-desktop-light.png) |
| Desktop, dark | ![](5-own-backend-desktop-dark.png) |
| Phone, light | ![](5-own-backend-phone-light.png) |
| Phone, dark | ![](5-own-backend-phone-dark.png) |

## Not run

- An operation that writes to a database. The sample operations change this process's memory; the only engine touched is DuckDB, read-only, for the matching rows.
- Matching rows read by Teradata, DataFusion or an MCP source.
- Sign-in. The dev server has none, so every run above is by nobody. `operationActor` is tested with a header in `stores.test.ts`, not against a real session.
- A restart between a press and its retry: idempotency keys and waiting approvals are kept in memory.
- An `OperationStore` over a real database or key-value store. Two handlers sharing one in-memory store are tested; a real one is not.
- The route handler inside a real `next build`, a worker or an edge runtime. It is a `Request` to `Response` function and ran under Node.
- A screen reader. axe passed and the replies are in a polite live region; nobody listened to it.
- WebKit and Firefox.
