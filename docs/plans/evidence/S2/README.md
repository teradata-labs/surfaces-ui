# S2 evidence: operations, the `run` action and the shell

What was run on 5 December 2026 for [operations.md](../../operations.md), step 2.

The page is a sample ticket desk: one app document with no code (`ticketsApp` in `packages/spec/src/react/operations.fixture.ts`), run by `mountApp` from `@surfaces-ui/page` against `memoryOperations`, with no `onAction` handler and no server of any kind. Its data source reads the same tickets its operations change, so a grid shows a change only if it reads again.

## How to run it again

```bash
pnpm build
node docs/plans/evidence/S2/run.mjs       # SURFACES_CHROMIUM=/path/to/chromium when Playwright's own is not installed
```

`run.mjs` builds `page/` with Vite, serves it from a plain Node `http` server and drives it in Chromium at 1280 × 800 and 390 × 844, in light and dark. At each of ten states it waits for animations to end, runs axe (the WCAG 2.2 A and AA tags and target size, as `axeViolations` in `apps/e2e/tests/helpers.ts`) and takes a screenshot. It then times twenty presses. It exits with an error on any axe violation, console error, sideways scroll, or focus that is not where the table below says.

## What the page did

| Press | What happened |
|---|---|
| Close ticket, with no resolution | The server answered `INVALID`. "Resolution is required." is beside the Resolution box, the box has focus, and the grid still says open |
| Close ticket, with a resolution | Low risk: it ran on the press. While it was out the button read "Close ticket Working…" with `aria-disabled="true"`. The grid on the same source then read "closed" with no reload |
| Escalate | The server's `allow` refused Ana: "You may not run this. Nothing ran." under the button, `role="alert"` |
| Close open tickets | A batch over what the list matches. The server read the rows, asked for approval naming 3 rows, and answered `PARTIAL`: the receipt lists T-2 (not hers to change), T-1 and T-4 (already closed), and says who approved |
| Delete ticket | High risk: a dialog with the operation and its argument as the server checked them, Cancel in focus. Approved by keyboard; the app then went to "/" (`then`) |
| Purge closed tickets | Cannot be undone: the dialog asks for a reason and for the word "confirm". Pressed too soon, it says what is missing and moves there. Approved by keyboard |
| Purge closed tickets, then Escape | "Not approved. Nothing ran." in the live region; the server logged `REFUSED` |
| Add ticket | `then` navigated to `/tickets/T-5`, read from the operation's result |

## Results

| Size | Scheme | axe violations, per state (10 states) | Console errors | Sideways scroll | Focus as expected |
|---|---|---|---|---|---|
| 1280 × 800 | light | 0 in each | 0 | no | yes |
| 1280 × 800 | dark | 0 in each | 0 | no | yes |
| 390 × 844 | light | 0 in each | 0 | no | yes |
| 390 × 844 | dark | 0 in each | 0 | no | yes |

The full numbers, the run log the backend kept and the tickets at the end are in [report.json](report.json).

One earlier run, before the script waited for animations, reported one contrast violation on the dialog's action button at desktop size in dark. It did not come back in the four runs after the wait was added. The likely cause is that the dialog was checked part way through its fade-in; that was not confirmed any other way.

### The approve flow by keyboard alone

Read from `document.activeElement` at each step, the same in all four variants.

| Step | Focus |
|---|---|
| **High risk.** Tab to the button | button "Delete ticket" |
| Enter: the dialog opens | button "Cancel" in the dialog |
| Tab | button "Delete ticket" in the dialog |
| Enter: it runs, and `then` goes to "/" | the page (`main`), as after any move between pages |
| **Cannot be undone.** Tab to the button | button "Purge closed tickets" |
| Enter: the dialog opens | box "Reason (required)" in the dialog |
| Tab three times | button "Purge closed tickets" in the dialog (marked unavailable) |
| Enter, too soon | box "Type “confirm” to go ahead", with the alert "Type “confirm” in the box first. Nothing has run." |
| Shift+Tab, type the reason, Tab, type "confirm", Tab | button "Cancel" in the dialog |
| Tab | button "Purge closed tickets" in the dialog |
| Enter: it runs and the dialog closes | button "Purge closed tickets", where the person started |
| **Saying no.** Enter on the button, then Escape | button "Purge closed tickets" |
| **A partial run.** The receipt appears | the receipt |
| Tab | button "Continue" |
| Enter | button "Close open tickets", where the person started |
| **A refused value.** After `INVALID` | box "Resolution" |

### The live region's words

Read from the DOM (`.sf-app-live`, `role="status"`, `aria-live="polite"`) after each run:

| After | It says |
|---|---|
| Close ticket | Closed T-1. |
| Close open tickets | Done, except 3 left alone. |
| Delete ticket | Deleted T-2. |
| Purge closed tickets | Purged 3 closed tickets. |
| Purge closed tickets, declined | Not approved. Nothing ran. |

A refusal, a failure and a stale record are not said there: they are an alert beside the control.

### Press to grid

Twenty presses of "Close ticket", each on its own ticket, at 1280 × 800 with no delay added. The clock starts in the page when the button is clicked and stops in the first animation frame in which the grid's status cell reads "closed". That covers the request to `memoryOperations`, the answer, the refresh, and the grid's own read and draw.

| Runs | Median | Worst | Best |
|---|---|---|---|
| 20 | 12 ms | 25 ms | 5 ms |

All twenty: 25, 14, 22, 22, 15, 7, 7, 8, 20, 8, 19, 7, 8, 10, 19, 21, 20, 5, 5, 11 ms. Three earlier runs of the script gave medians of 8, 9 and 10 ms and worsts of 17, 20 and 22 ms. This is a backend in the page's own memory with four to twenty rows: it measures the shell and the grid, not a network or a database.

## Screenshots

Desktop, light, in order:

| | |
|---|---|
| The list | ![](1-list-desktop-light.png) |
| A value the server refused, beside its field | ![](2-field-error-desktop-light.png) |
| The button working | ![](3-button-working-desktop-light.png) |
| The button worked: the grid shows the change | ![](4-button-worked-desktop-light.png) |
| A refused run | ![](5-refused-desktop-light.png) |
| Approval for a batch, naming the rows | ![](6-approval-batch-desktop-light.png) |
| The receipt for a partial batch | ![](7-partial-receipt-desktop-light.png) |
| The approval dialog, high risk | ![](8-approval-high-desktop-light.png) |
| The approval dialog, cannot be undone, with its typed word | ![](9-approval-irreversible-desktop-light.png) |
| `then: navigate` went to the ticket just made | ![](10-then-navigate-desktop-light.png) |

The states the brief names, in the other three variants:

| State | Desktop, dark | Phone, light | Phone, dark |
|---|---|---|---|
| The button working | ![](3-button-working-desktop-dark.png) | ![](3-button-working-phone-light.png) | ![](3-button-working-phone-dark.png) |
| The button worked | ![](4-button-worked-desktop-dark.png) | ![](4-button-worked-phone-light.png) | ![](4-button-worked-phone-dark.png) |
| A field error | ![](2-field-error-desktop-dark.png) | ![](2-field-error-phone-light.png) | ![](2-field-error-phone-dark.png) |
| Approval, high risk | ![](8-approval-high-desktop-dark.png) | ![](8-approval-high-phone-light.png) | ![](8-approval-high-phone-dark.png) |
| Approval, cannot be undone | ![](9-approval-irreversible-desktop-dark.png) | ![](9-approval-irreversible-phone-light.png) | ![](9-approval-irreversible-phone-dark.png) |
| The receipt for a partial batch | ![](7-partial-receipt-desktop-dark.png) | ![](7-partial-receipt-phone-light.png) | ![](7-partial-receipt-phone-dark.png) |
| A refused run | ![](5-refused-desktop-dark.png) | ![](5-refused-phone-light.png) | ![](5-refused-phone-dark.png) |

The list, the batch's approval and `then: navigate` are in this folder in all four variants too.

## Checked by hand, not by axe

- Focus order and where focus lands: the table above, read by the script and compared with what is expected.
- The live region's words: read from the DOM, above.
- The screenshots were looked at for layout: in a row of buttons, the message stays under its own button and the others do not move.

## What was not run

- **Any backend but `memoryOperations`.** The page was not run against the dev server (`connectOperations`) or the own-operations recipe's `fetch` client. Both were run from Chromium in S1, without this interface. `AppView` takes any `Operations` and the runtime's tests use a scripted one, but no real server answered this page.
- **A real server's sign-in.** The actor is fixed in the page ("Ana").
- **A real database write.** The operations change an array in memory.
- **A screen reader.** The live region and the alerts were read from the DOM, not listened to.
- **A stale record and a failure in the browser.** `STALE` (with "Read it again") and `FAILED` are covered by the runtime's tests in jsdom; the sample desk has no operation that answers them.
- **A tampered approval in the browser.** The refusal to offer approval when the digest differs is tested in jsdom, with the real `approvalDigest`, in `packages/spec` and with a scripted backend in `packages/runtime`.
- **A host with its own component library, in a browser.** The runtime's tests draw the whole flow with plain HTML renderers in jsdom only.
- **`matching` with what a person filtered or sorted inside the grid by hand.** The shell sends the component's query as written.
- **A live model writing an app with operations.** The prompt's section and example are tested against `validateApp`; no model was called.
- **A test in `apps/e2e`.** The playground has no page that runs an operation; this script is the browser run. `pnpm e2e` was run to check nothing else changed.
- **Browsers other than Chromium**, and Windows high contrast.
- **Timings on a slow device or with a real backend.**
