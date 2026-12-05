# S5 evidence: the record form

What was run on 5 December 2026 for [record-components.md](../../record-components.md), section 1.

The page is a sample record desk: one app document with no code (`recordsApp` in `packages/spec/src/react/records.fixture.ts`), in the app catalog (`appCatalog`: the basics and the record components), run by `AppView` against a memory `DataSource` and memory `Operations` (`recordDesk`), with no `onAction` handler and no server of any kind. Its data source reads the same tickets its operations change, so a heading shows a change only if the record is read again. Saving refuses a version that is not the ticket's (`STALE`), and the backend's own rule refuses a subject another ticket already has (`INVALID`, by field).

## How to run it again

```bash
pnpm build
node docs/plans/evidence/S5/run.mjs       # SURFACES_CHROMIUM=/path/to/chromium when Playwright's own is not installed
```

`run.mjs` measures the prompts, writes the form's server render, builds `page/` with Vite, serves it from a plain Node `http` server and drives it in Chromium at 1280 × 800 and 390 × 844, in light and dark. At each of thirteen states it waits for animations to end, runs axe (the WCAG 2.2 A and AA tags and target size, as `axeViolations` in `apps/e2e/tests/helpers.ts`) and takes a screenshot. It then loads the page again and fills, fails, fixes and saves with the keyboard alone. It exits with an error on any axe violation, console error, sideways scroll, or a check below that does not hold.

## What the page did

| Step | What happened |
|---|---|
| Open `/tickets/T-1/view` | Read mode: the ticket as a list of names and values, with Edit. The heading reads the form's own record at `/@record/ticket` |
| Open `/tickets/T-1` | The page reads its record once (`record` on the page): the heading and the line under it bind to `/@record/page`, and the form shows the same ticket in its fields. The key and the date opened, which the operation does not take, are shown to read |
| Subject set to one another ticket has, Save | The backend answered `INVALID` for `subject`. "Another ticket already has this subject." is beside the box, tied to it (`aria-describedby`, `aria-invalid`), and the box has focus |
| Subject emptied, status set to closed, Save | Two things are wrong (closed needs a resolution, which appeared when closed was chosen). Nothing was sent: the backend's run log did not grow. The list above the fields has a link to each and takes focus; a link moves focus to its field |
| Fixed, Save | While it was out the button read "Saving…" with `aria-disabled="true"` and was not `disabled`. Then the heading and "version 4" changed with no reload: the page's record and the form's were both read again |
| Someone else changes the ticket, then Save | `STALE`: "Someone else changed this ticket since you read it…" beside the button, the draft still in the box, nothing written |
| Read it again | The other person's change is shown (Assignee: Cy), the draft is kept, and the changed field says "Saved now: Printer on fire." The next Save went through, at version 6 |
| Open `/tickets/T-404` | "There is no record at /tickets/T-404." in place of the page, with a link to the start. At `/tickets/T-404/view`, where the form reads its own record: "This Ticket was not found. It may have been removed.", with a link back |
| Type in `/tickets/T-2`, then "All tickets" | "Leave without saving?" with "Stay" in focus. Enter stays: the page and the draft are kept and focus goes back to the link. Asked again and answered "Leave": the app goes to "/" and nothing was saved |
| `/new`, a subject, Add ticket | The operation answered the new key; `then` went to `/tickets/T-4`, which read the new ticket. Nothing asked about leaving |

## Results

| Size | Scheme | axe violations, per state (13 states) | Console errors | Sideways scroll | Checks that did not hold |
|---|---|---|---|---|---|
| 1280 × 800 | light | 0 in each | 0 | no | 0 |
| 1280 × 800 | dark | 0 in each | 0 | no | 0 |
| 390 × 844 | light | 0 in each | 0 | no | 0 |
| 390 × 844 | dark | 0 in each | 0 | no | 0 |

The full numbers are in [report.json](report.json).

### Fill, fail, fix and save by keyboard alone

On a freshly loaded `/tickets/T-3`, with no pointer. Focus is read from `document.activeElement` at each step; the same in all four variants.

| Step | Focus |
|---|---|
| Tab from the page to the first field | box "Subject" |
| Select all, type a subject another ticket has, Enter: the backend refuses it | box "Subject", with "Another ticket already has this subject." tied to it |
| Select all, Backspace, Tab | choice "open" (the status group) |
| Right arrow twice | choice "closed" |
| Enter: two things are wrong, and nothing is sent | the list of problems |
| Tab | link "Subject: Subject is required." |
| Enter | box "Subject" |
| Type a subject, Tab to the assignee, type a name, Tab | box "Resolution" |
| Type what fixed it, Tab | button "Save" |
| Enter: saved | button "Save" |

What the backend then held for T-3: subject "Badge reader, door 2", status closed, assignee Ana, resolution "Replaced the reader", version 2.

The same is a test in the repository's browser suite, on the playground's own page for the component (`apps/e2e/tests/record-form.spec.ts`, desktop and phone): a new record filled, failed twice, fixed and saved with the keyboard alone, with axe at each end.

### What the live regions say

Read from the DOM after each step.

| After | Where | It says |
|---|---|---|
| One field refused | the form's status (`role="status"`, polite) | Not saved: one field needs attention. |
| Several fields wrong | the form's status | Not saved: 2 fields need attention. |
| Saved | the shell's live region (`.sf-app-live`) | Saved T-1. |
| Saved | the form's status | (nothing: the shell says it, so it is said once; the words are shown beside the button) |

Each field's error is `role="alert"`. A stale or refused save is `role="alert"` beside the button.

### Prompt sizes

By an estimate: the count of words and symbols in the prompt (runs of letters and digits, and every other character that is not space, each counted once). The repository's own figures are "a word-and-symbol estimate, not a tokenizer" ([app-documents.md](../../app-documents.md)), and no function for it is kept in the repository, so this one is written in `run.mjs`; it is an estimate, and lower than those figures by a steady factor of about 1.4. "Before" was measured the same way on main (25f63a6) before this work and is kept in [prompt-sizes-before.json](prompt-sizes-before.json); "after" is measured by each run ([prompt-sizes.json](prompt-sizes.json), with the character counts).

| Prompt | Before | After | Added |
|---|---|---|---|
| `catalogPrompt(analyticsCatalog)`, full | 30,885 | 31,816 | 931 |
| `catalogPrompt(analyticsCatalog)`, trimmed to `commonAnalyticsComponents` | 12,463 | 12,484 | 21 |
| `surfaceAgentPrompt(analyticsCatalog)`, full | 31,187 | 32,118 | 931 |
| `surfaceAgentPrompt(analyticsCatalog)`, trimmed | 12,765 | 12,786 | 21 |
| `appAgentPrompt(analyticsCatalog)`, full | 32,812 | 34,002 | 1,190 |
| `appAgentPrompt(analyticsCatalog)`, trimmed | 14,390 | 14,670 | 280 |
| `catalogPrompt(appCatalog)` | not there | 9,333 | |
| `appAgentPrompt(appCatalog)` | not there | 10,554 | |
| `catalogPrompt(basicsCatalog)`, for comparison | 8,371 | 8,371 | 0 |
| `appAgentPrompt(basicsCatalog)`, for comparison | 9,177 | 9,177 | 0 |

The trimmed analytics prompt grew by the one index line for `RecordForm` (21). The app prompt grew by 259 more wherever the catalog has a record form: the section that says how a record's page is written. `appAgentPrompt(appCatalog)` is 31% of the analytics catalog's in full and 72% of its trimmed form.

### The form's HTML from a server render

[server-render.html](server-render.html) is `renderToString(<RecordForm label="Ticket" definition={…} record={…} … />)`, written by `run.mjs`, which fails if the labels, the values or the Save button are missing from it. No effect has run: the fields and their values are in the first paint when the host hands over the operation's definition and the record. Through `AppView`, `operationDefinitions` does the first of those (a test in `packages/spec` renders the new-ticket page to a string and finds its fields); the record itself is read in the browser, so a server render of a page for an existing record says "Reading the record…" until it has.

### The record never reaches `onDataChange` or an agent's turn

Tests, not this script:

- `packages/spec/src/react/records.test.tsx`, "the loaded record never leaves the view": a surface that asked for its whole data model with every event (`sendDataModel`) draws a ticket whose values are marked, in a `RecordForm` and in a heading bound to `/@record/ticket/subject`, with `records` given as well. After typing in a field of the form and in another input and pressing a button that sends an event, every call to `onDataChange` and to `onAction` is searched: what was typed is there (the draft holds the one changed field), and no marked value and no `@record` is.
- `packages/runtime/src/records.test.tsx`, "a record never leaves the view": the same with a made-up catalog and plain HTML, and a write to `/@record` is dropped.
- `packages/components/src/record/RecordForm.test.tsx`: the note the form sends for an agent's context when a save is done names the fields changed and holds no value.

A turn's `SurfaceState` is built from the surface's data and what `onDataChange` reported (`useChat`), so these are the two ways out. One more is written in the document itself: a page may bind a record's value into an event's `context`, and then that value is sent. The runtime's test shows it.

## Screenshots

Desktop, light, in order:

| | |
|---|---|
| Read mode | ![](1-read-desktop-light.png) |
| Edit mode | ![](2-edit-desktop-light.png) |
| A field the backend refused | ![](3-field-error-desktop-light.png) |
| Several errors, listed above the fields | ![](4-error-summary-desktop-light.png) |
| Saving | ![](5-saving-desktop-light.png) |
| Saved | ![](6-saved-desktop-light.png) |
| A stale save, refused, with the draft kept | ![](7-stale-desktop-light.png) |
| Read again: the other change shown, the draft kept, and what is saved now | ![](7b-read-again-desktop-light.png) |
| Not found, in place of the page | ![](8-not-found-desktop-light.png) |
| Not found, in place of a form | ![](8b-not-found-in-form-desktop-light.png) |
| Leaving with changes | ![](9-leave-prompt-desktop-light.png) |
| A new record | ![](10-new-desktop-light.png) |
| The page of the record just made | ![](10b-new-arrived-desktop-light.png) |

The states the brief names, in the other three variants:

| State | Desktop, dark | Phone, light | Phone, dark |
|---|---|---|---|
| Read mode | ![](1-read-desktop-dark.png) | ![](1-read-phone-light.png) | ![](1-read-phone-dark.png) |
| Edit mode | ![](2-edit-desktop-dark.png) | ![](2-edit-phone-light.png) | ![](2-edit-phone-dark.png) |
| A field error | ![](3-field-error-desktop-dark.png) | ![](3-field-error-phone-light.png) | ![](3-field-error-phone-dark.png) |
| The error summary | ![](4-error-summary-desktop-dark.png) | ![](4-error-summary-phone-light.png) | ![](4-error-summary-phone-dark.png) |
| Saving | ![](5-saving-desktop-dark.png) | ![](5-saving-phone-light.png) | ![](5-saving-phone-dark.png) |
| Saved | ![](6-saved-desktop-dark.png) | ![](6-saved-phone-light.png) | ![](6-saved-phone-dark.png) |
| Stale | ![](7-stale-desktop-dark.png) | ![](7-stale-phone-light.png) | ![](7-stale-phone-dark.png) |
| Not found | ![](8-not-found-desktop-dark.png) | ![](8-not-found-phone-light.png) | ![](8-not-found-phone-dark.png) |
| The leave prompt | ![](9-leave-prompt-desktop-dark.png) | ![](9-leave-prompt-phone-light.png) | ![](9-leave-prompt-phone-dark.png) |

The other four states are in this folder in all four variants too.

## The repository's own checks, on the final tree

| Check | Result |
|---|---|
| `pnpm build` | clean (36 tasks). `surfaces-page.js` is 408 KB gzipped, against a budget raised from 400 to 410 |
| `pnpm typecheck` | clean (71 tasks) |
| `pnpm test` | 2,422 passed, 132 skipped, 70 tasks. Tests added: 13 in `components`, 7 in `document`, 6 in `runtime`, 21 in `spec`. Totals for the packages touched: `components` 473, `document` 49, `runtime` 32, `spec` 357, `page` 19, `playground` 70 |
| `pnpm check:boundaries`, `check:notes`, `check:release`, `check:plugins` | each clean |
| `pnpm docs:gen` | no difference left to commit |
| `pnpm e2e` | 178 passed, 5 skipped, 0 failed, in Chromium at desktop and phone size, one test added |

Two things about those runs, said plainly. `pnpm test` as written runs every package at once; on this four-core machine two tests in `packages/components/src/grid/DataGrid.test.tsx`, which this work does not touch, ran past their five-second limit in two of three such runs (they take about one second alone, and the file passes alone). The total above is from `turbo run test --concurrency=3`, where all 70 tasks passed. And the browser suite's `iphone` project (15 layout tests in WebKit) was not run: WebKit is not installed here. In an earlier full run of the suite, before the last changes, `discover passes axe` failed once at desktop size and passed when run again alone and in the final run; its output was not kept, so why is not known.

## Checked by hand, not by axe

- Focus order and where focus lands: the tables above, read by the script and compared with what is expected.
- The live regions' words: read from the DOM, above.
- The screenshots were looked at for layout at both sizes: the errors sit under their own fields, the list of problems above the first field, and the message of a stale save beside the button.

## What was not run

- **A real database behind the operation.** The sample's operations change an array in memory, and its `DataSource` is `memoryDataSource`. The dev server's was not used.
- **Any backend but the memory one.** The page was not run against the dev server (`connectOperations`, `connectDataSource`) or a client over `fetch` to a team's own route. `RecordForm` and `AppView` take any `Operations` and any `DataSource`, and the runtime's tests use a scripted backend and a scripted reader, but no real server answered this page.
- **A screen reader.** None was available here. Each error and each status was read from the DOM (its role, its live setting, what ties it to its field), not listened to. That each error is announced, and the status, is not confirmed by ear.
- **A real server's sign-in**, and so an operation a person may not run: a refusal is drawn as a stale save is, and is covered for buttons by S2.
- **An operation that needs approval, from the form.** Saving is the shell's `run`, so the approval dialog is the one S2 ran; no operation of the sample desk asks for it.
- **The Back button with unsaved changes.** The shell asks before a link, the navigation and `navigate`; the address changing under it (Back, Forward, a typed address) is not asked about. The browser's own question before a tab closes or reloads is set (a test in jsdom dispatches `beforeunload`); the browser's dialog itself was not driven.
- **A server render of a page for an existing record with the record in it.** The record is read in the browser. The component's own server render has it when handed the record.
- **A host with its own component library, in a browser.** The runtime's tests draw a team's own record editor with plain HTML in jsdom only.
- **A list page under `appCatalog`.** The sample's first page is links written out: the app catalog has no list that reads rows until S6.
- **A live model writing a record page.** The prompt's section is tested for being there; no model was called.
- **Browsers other than Chromium**, the browser suite's WebKit project among them, and Windows high contrast.
- **Dates and times in a record form in the browser.** `sameValue` is tested for them; the sample desk's form has text, a choice and a long text only, and the playground's has a date that the test does not fill.
