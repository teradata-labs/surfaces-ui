# An app drawn with web components

Draw a Surfaces UI app document with your own web components: plain custom elements in shadow DOM, written with no framework, that any page can use. This takes the [MUI recipe](mui-components.md)'s support desk, document, catalog and backend unchanged, and draws it with a card, a text field, a select, a button, an alert and an approval dialog of the team's own. A catalog says what each component takes, not how it is drawn, so the same document runs with either set of renderers. Then it turns round, and the whole app becomes one element, `<desk-app>`, for a page that is not React.

It works both ways because the runtime renders through React 19, which handles custom elements as it does a `<div>`. It sets a property when the element has one (here the select's `options` array) and an attribute otherwise, and it listens for the element's own events by name: `ondesk-input` hears `desk-input`. No wrapper library is needed. Nothing from `@surfaces-ui/components`, `@surfaces-ui/spec` or any component library is installed or bundled.

The elements. Each draws a real, labelled control inside its shadow root, so a screen reader reaches it by name. Colours come from the page's `--desk-*` custom properties, which pass into every shadow root. A field shows the words it is given as `error` and marks itself invalid, and `focus()` puts focus in its box. `<desk-confirm>` asks in a modal `<dialog>`, and allows a change that cannot be undone only once "confirm" is typed:

{{file: elements.ts}}

The renderers: one per catalog component, returning the elements. As in the MUI recipe, three of them draw what an operation's server said: `Field` passes the server's refusal to its element and moves focus there (`useRunFieldError`), `Press` marks the button busy and shows a refusal under it (`useRunState`), and `confirmWith` asks the runtime's approval request in `<desk-confirm>`. A custom element's events and properties need a JSX type, declared at the top:

{{file: renderers.tsx}}

The look: the custom properties, light and dark, and the layout around the elements:

{{file: theme.ts}}

The shell: `validateApp` with the backend's operations before anything is drawn, `AppView` with the elements in every slot, and one `<desk-confirm>` beside it:

{{file: App.tsx}}

The whole app as one element. `<desk-app>` draws the shell into its own shadow root with the desk's styles there, so the page's CSS does not reach in and the app's does not leak out. A page needs only the element and one script; `mode="dark"` switches the palette:

{{file: mount.tsx}}

The test draws the document with the elements and adds a note through them (the app's state follows their `desk-input` events). It has the server refuse an order number and finds the refusal inside the element, with focus in its box, and clears a flag through `<desk-confirm>`, which does nothing until a reason and "confirm" are typed. It also runs the app as `<desk-app>` with nothing outside the element on the page, then bundles the shell to show that, of this repository's packages, only `document`, `runtime` and `trace` are in it, with no component library:

{{file: web-components.test.tsx}}

## In a browser

See it with `pnpm --filter @surfaces-ui/recipes exec vite src/web-components` (`?mode=dark` for dark). The page is one `<desk-app>` element. `apps/e2e/tests/web-components.spec.ts` walks it in Chromium on every change, at desktop width in light and dark and at phone width. Every control is found by its accessible name through the shadow roots, the refusal moves focus into the element's box, and the approval is a real modal dialog. Axe's WCAG 2.2 AA checks pass and there are no console errors at each step. The pictures are taken by that test.

A note added; the shell announces what the run did:

![The support desk drawn with web components: a bar of links, and a card with order number, kind and note fields and an Add note button](screenshots/note-added-desktop-light.png)

The server refused the order number. `<desk-field>` shows its words and is marked invalid, with focus in it:

![The order number field marked invalid, with "Not in the expected format." under it](screenshots/refused-desktop-light.png)

![The same refusal at phone width](screenshots/refused-phone-light.png)

Approval in `<desk-confirm>`, for a change that cannot be undone, in light and dark:

![The approval dialog: Clear flag?, "This cannot be undone.", a reason, "confirm" typed, and Allow](screenshots/approve-desktop-light.png)

![The same dialog in dark mode](screenshots/approve-desktop-dark.png)
