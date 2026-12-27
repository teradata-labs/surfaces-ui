# An app document drawn with your own components

Use Surfaces UI's documents, their checks, the agent prompts and the runtime with a component library of your own, and install none of ours. Two packages do it:

- `@surfaces-ui/document` has no React: `defineCatalog`, the page and app documents, `validateApp`, `catalogPrompt` and `appAgentPrompt`.
- `@surfaces-ui/runtime` draws a document in React with the renderers you give it. It has no components of its own: navigation and the theme are yours to draw.

`@surfaces-ui/spec` is those two plus this library's catalogs and renderers. This recipe does not import it, or `@surfaces-ui/components`.

The catalog is what an agent is told and what every document is checked against: a description, the props, and a valid example for each component. The value schemas (`dynamicString`, `dataBinding`, `action`, `childList`) are what let a prop be a literal, a binding or a function call:

{{file: catalog.ts}}

A renderer per component, in plain HTML here; yours would return your own components. `props` are already checked and resolved, `component` is what the document wrote. The app's navigation is drawn by `acmeNav`, a document's theme request reaches `AcmeTheme`, which maps it onto the team's own variables, and `Press` and `Entry` draw what an operation's server said. The shell says a success in a live region of its own; a refusal is the control's to say, so `Press` shows it as an alert (`useRunState`) and `Entry` shows the server's words beside the value it refused and takes focus (`useRunFieldError`). A button that draws neither leaves a person with no word of a refusal:

{{file: renderers.tsx}}

The app is one document: three pages on routes, a value they share (`/app/owner`, kept in the address) and a value read from the address (`/@route/id`). It holds no code:

{{file: ticketsApp.ts}}

The shell is the only React the app has. `validateApp` checks the routes, every `navigate`, each binding and every component against the catalog before anything is drawn:

{{file: App.tsx}}

The test draws the app and moves through it, runs an operation from the team's own button against a stand-in backend (a success said once, then a refusal at its field), writes the agent prompts from the catalog (they leave out rules about components the catalog does not have), and bundles the app with Vite to list what is in it: of this repository's packages only `document`, `runtime` and `trace` (which the runtime records to when a recorder is above it), and no module of `components`, `data`, `icons` or `spec`:

{{file: own-components.test.tsx}}

Measured on 5 December 2026 with packed copies of the packages (`pnpm pack`) installed alone in an empty project with npm, where `node_modules/@surfaces-ui` held `document`, `runtime`, `tokens` and `trace` and nothing else: the built app is 401 KB minified (120 KB gzipped), 75 modules. By source size, react-dom is 60% of it, zod 29%, `document` 4%, `runtime` 3%; no module of `tokens` is in it, since this app edits no page. It ran in Chromium at desktop and phone width with no console errors and no axe WCAG 2.2 AA violations on its three pages. For scale, `@surfaces-ui/spec/react` with every renderer is 3.0 MB minified (813 KB gzipped) before React.

Not in these two packages: arranging a page by hand (`useArrange`), JSX markup that draws (`createMarkup`), and the analytics and site catalogs. They are in `@surfaces-ui/spec`.
