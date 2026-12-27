# An app drawn with MUI

Draw a Surfaces UI app document with [MUI](https://mui.com/material-ui/) (Material UI) instead of this library's components: MUI's app bar, cards, text fields, selects, buttons, alerts and dialog. The app here was written by a live model from the MUI catalog's own prompt, and runs operations against a backend that asks a person to approve a change that cannot be undone. No module of `@surfaces-ui/components` or `@surfaces-ui/spec` is installed or bundled.

The catalog says what each MUI component takes, in words an agent reads and in Zod props every document is checked against:

{{file: catalog.ts}}

A renderer per component returns MUI. Three of them draw what an operation's server said, because the runtime draws nothing of its own: `Press` shows a refusal as an alert under the button and says "…" while the run is out (`useRunState`), `Field` shows the server's words under the value it refused and takes focus (`useRunFieldError`), and `useMuiConfirm` asks for approval in MUI's `Dialog`, with a reason where the operation needs one and "confirm" typed for one that cannot be undone. The app's navigation is MUI's `AppBar`, and a document's theme request becomes MUI's theme (`MuiTheme`):

{{file: renderers.tsx}}

The app is one document with no code: three pages, an order number shared between them and kept in the address, a note added with `run`, and a flag cleared with an operation that cannot be undone:

{{file: deskApp.ts}}

The backend. Here it is in memory (`memoryOperations`), which behaves exactly as a server does; on your own backend each operation is your handler, reached over HTTP as in [own-operations](own-operations.md):

{{file: desk.ts}}

The shell: MUI's theme, `validateApp` with the backend's operations before anything is drawn, and `AppView` with MUI in every slot. In dark mode MUI's error red is lightened, since its default reads at 3.7:1 on MUI's dark paper:

{{file: App.tsx}}

The test adds a note through MUI's fields, has the server refuse an order number at its field, clears a flag through MUI's dialog (allowed only with a reason and "confirm" typed), and bundles the shell to list what is in it: of this repository's packages only `document`, `runtime` and `trace`, with MUI and no module of `components`, `icons` or `spec`:

{{file: mui-components.test.tsx}}

## In a browser

See it with `pnpm --filter @surfaces-ui/recipes exec vite src/mui-components` (`?mode=dark` for the dark palette). `apps/e2e/tests/mui-components.spec.ts` walks it in Chromium on every change, at desktop width in light and dark and at phone width: a note added, an order number refused at its field (focus on it), and a flag cleared through MUI's dialog, with axe's WCAG 2.2 AA checks and no console errors at each step. The pictures are taken by that test.

A note added; the shell announces what the run did:

![The support desk drawn with MUI: an app bar, and a card with order number and note fields and an Add note button](screenshots/note-added-desktop-light.png)

The server refused the order number, and MUI's field shows its words:

![The order number field in MUI's error state, with "Not in the expected format." under it](screenshots/refused-desktop-light.png)

![The same refusal at phone width](screenshots/refused-phone-light.png)

Approval in MUI's dialog, for a change that cannot be undone, in light and dark:

![MUI's dialog: Clear flag?, "This cannot be undone.", a reason, "confirm" typed, and Allow](screenshots/approve-desktop-light.png)

![The same dialog in MUI's dark palette](screenshots/approve-desktop-dark.png)
