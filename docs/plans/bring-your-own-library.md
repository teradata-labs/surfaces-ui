# Bring your own component library

A plan for teams that have a design system and want app documents to draw with it, with no `@surfaces-ui/components` installed. Nothing here is built except where "What is there now" says so. The briefs are in [sessions.md](sessions.md) (S13 and S14).

It depends on the [package split](package-split.md), which another session is doing: `@surfaces-ui/document` (Zod only) and `@surfaces-ui/runtime` (React, with no `@surfaces-ui/components`). This plan assumes that has landed and does not describe it.

## What is there now

The design already allows it. What is missing is the proof, and three tools.

| Already in place | Where | Checked how |
|---|---|---|
| `defineCatalog({ id, title, description, components, functions })` | `packages/spec/src/catalog.ts` | A component is a description, Zod props, an example and typed events |
| `extendCatalog(base, { … })` | same | Refuses a name the base has and an id equal to the base's |
| `AppView` and `SurfaceView` take `catalog` and `renderers` | `packages/spec/src/react` | Neither names a component of this library in its props |
| A renderer's contract, `RenderProps` | `packages/spec/src/react/Surface.tsx` | `props`, `component`, `child`, `children`, `rows`, `dispatch`, `setData`, `reportControls`, `reportContext` |
| Validation, the prompt, the JSON Schema and the docs come from the catalog | `validatePage`, `validateApp`, `catalogPrompt`, `catalogJson`, `catalogDocs` | A team's catalog gets all of them with no extra work |
| `createMarkup(catalog, renderers)` | `packages/spec/src/react/markup.tsx` | JSX markup for any catalog |
| `DataSource`, `memoryDataSource` | `packages/data` | A team's table can read through it |

What stands in the way today:

- `@surfaces-ui/spec` depends on `@surfaces-ui/components`, `data`, `icons`, `proto`, `tokens` and `trace` (its `package.json`). The runtime files import only `ThemeProvider`, `ImageResolverProvider`, `useOptionalTheme` (`Surface.tsx`) and `SideNav` (`app.tsx`) from components; the rest of the imports are renderers. The split removes this. [Layouts](layouts-and-sites.md) removes the `SideNav` one by drawing navigation from the catalog.
- There is no hook for a team's own table to query with. `useRowWindow` is in `@surfaces-ui/components` and is shaped for a virtual grid (blocks of 200, cells by index).
- Nothing checks a team's catalog for the mistakes this repository's review catches by hand.
- `validateApp` knows one component by name: it checks a `Link`'s `url` as a route. A team's link component is not checked.

## What a team writes

Four things, in their own repository.

**1. A catalog.** One entry per component an agent or an author may use.

```ts
import { defineCatalog } from "@surfaces-ui/document";
import { z } from "zod";

export const acmeCatalog = defineCatalog({
  id: "urn:acme:catalog:v1",
  title: "Acme",
  description: "Acme's components for internal apps.",
  components: {
    Stack: { description: "Lays its children out down or across.", props: { direction: z.enum(["down", "across"]).optional(), children: z.array(z.string()) }, example: { id: "root", component: "Stack", children: [] } },
    Heading: { /* … */ },
    Button: { /* … with `action` and an event */ },
    Table: { /* … `sourceId`, `sql`, `sorts`, `filters`, `rowKey`, `action` */ },
  },
});
```

The prop schemas for bindings, children, actions, sorts and filters are exported from the document package so a team does not rewrite them. S13 lists the ones a catalog author needs and makes sure each is exported with a name that says what it is.

**2. A renderer per component.** A function from `RenderProps` to their component. This is the only place their library and this one meet.

```tsx
import type { ComponentRenderer } from "@surfaces-ui/runtime";
import { AcmeButton } from "@acme/ui";

export const acmeRenderers: Record<(typeof acmeCatalog.names)[number], ComponentRenderer> = {
  Button: ({ props, component, dispatch }) => <AcmeButton onClick={() => dispatch(component.action)}>{String(props.label)}</AcmeButton>,
  // …
};
```

Typing the map by the catalog's `names` makes a missing renderer a type error.

**3. The shell's parts that are components.** A confirm dialog for [operations](operations.md) (`confirm`), and what to show for a notice and for an address with no page. The runtime ships plain, unstyled defaults with the right roles, so this is optional.

**4. A theme mapping.** See "Theming".

What a team may also do: start from the basics. `basicComponents` are definitions only (Text, Row, Column, Grid, Card, Button, the inputs, Form, Tabs, SideNav, Link and the rest). A team that wants an agent to write the same layout components everyone does keeps those definitions and supplies its own renderers for them. A page written for the basics then draws in their library.

## `useViewQuery`: their table still pages in SQL

Rule 2 holds for a team's components as for this library's: sort, filter and page in SQL, never in the browser. A team's table, list or select needs a hook that makes the right thing the easy thing.

```ts
import { useViewQuery } from "@surfaces-ui/runtime/query";

const view = useViewQuery({
  sourceId, sql,            // from the catalog props
  parameters,               // bound values, never spliced into SQL
  sorts, filters,           // the catalog props, when the document or an agent sets them
  pageSize: 50,             // 1 to 1000
  onChange: reportControls, // tells the host how the person left the controls
  dataSource,               // optional: defaults to the one the host provides
});

view.status;      // "loading" | "ready" | "error"
view.rows;        // this page only, as plain values by column name
view.columns;     // name and type, from the result
view.total;       // from count, once known
view.sorts;   view.setSorts(next);
view.filters; view.setFilters(next);
view.page;    view.setPage(n);
view.refresh();
view.error;       // the message, with the code and position when the backend gives them
```

- **Every change is a new query.** `setSorts`, `setFilters` and `setPage` send a new `ViewQuery` (`baseSql`, `sorts`, `filters`, `parameters`, `page: { limit, offset }`) through `DataSource.execute`, and `count` for the total. The hook never sorts or filters `rows`.
- **It holds one page.** There is no option to load everything. `pageSize` is capped at 1000.
- **Controlled by the document.** When `sorts` or `filters` come from the catalog props (an agent set them, or they are bound to `/app/filters`), they win, and a person's change goes back through `onChange` and `setData`, as the library's own grid does. So shared filters and an agent's "sort by amount" work on a team's table.
- **It reads again after a write.** It takes the time the shell holds for its source (`notBefore`), so an [operation](operations.md) that `refreshes` the source refreshes a team's table.
- **Values are plain.** Dates as ISO text in UTC, a 64-bit integer as a number when it is safe and text when not.
- **Cancelled when it is replaced.** A new query aborts the one in flight (`CallOptions.signal`).

Where it lives is a question for the split: it needs `@surfaces-ui/data` (and so Arrow), which the core runtime may not want. Recommended: a subpath, `@surfaces-ui/runtime/query`, so a catalog with no data components never loads it. `useRowWindow` stays in `@surfaces-ui/components` for the virtual grid; moving it onto the same fetching code is later.

Adapters are the team's, and short. Most table libraries have a mode for this: TanStack Table's `manualSorting`, `manualFiltering` and `manualPagination`; MUI's Data Grid's `sortingMode`, `filterMode` and `paginationMode` set to `"server"`. S14's recipe writes one against its made-up table; S13 checks one real library's current docs and writes that adapter as a doc example, with a test.

## A catalog linter

`lintCatalog(catalog, { renderers? })` in the document package: pure, no React, so it runs in a test or a CLI. It returns issues with a path, a message that says how to correct it, and a level. It checks what this repository's rules ask of its own catalog:

| Check | Level | Why |
|---|---|---|
| The example passes the component's own schema | error | The example goes into the prompt and the docs; a wrong one teaches an agent the mistake |
| A description is missing, or too short to say when to use the component | error | The description is the prompt |
| A prop has no description, where its name and type do not say what it is | warning | The prompt writes every prop's shape; a bare `mode: string` tells an agent nothing |
| A prop that is an escape hatch: `style`, `className`, `html`, `dangerouslySetInnerHTML`, `script`, or any function | error | Nothing outside the catalog is drawn |
| A prop typed `any` or `unknown` with no description | warning | It cannot be checked or written |
| A component takes `sql` and no `sorts` or `filters` | warning | Rule 2: its renderer is probably sorting in the browser |
| A prop that takes an address with no check on its scheme | warning | Links go through `safeUrl` or `siteLink` |
| An event with no typed context, on a component that has an `action` | warning | The return path is a contract |
| A name that is not PascalCase, or that a basic component has with different props | error | A page must mean the same under either catalog |
| A component with no renderer, or a renderer for no component (when `renderers` is given) | error | |
| The prompt's size per component and in total, by the estimate the repo already uses | info | A team sees what each component costs an agent |

And one check that needs a browser, so it is a test helper, not part of the linter: `checkRenderers(catalog, renderers)` draws each component's example with `memoryDataSource` and reports any that throw or draw nothing. Run under axe in Playwright it also reports each example's accessibility problems. The recipe uses it.

`validateApp` gets the one generalisation the linter exposes: a component may declare which of its props is a route (`routes: ["url"]` on the definition), and `validateApp` checks those instead of knowing `Link` by name.

A CLI (`surfaces lint-catalog`) comes with `surfaces validate` in step 7 of the app documents plan; the function comes first.

## Theming

Two cases, and a team is usually in the second.

**Only their components.** Their tokens are the truth and `--sf-*` hardly matters. The runtime draws a few things of its own: a notice for a refused component, the page for an unknown address, the focus ring it moves, a dialog route's frame. Those are styled by a small stylesheet, `@surfaces-ui/runtime/styles.css`, that reads a short list of variables with fallbacks. The team maps them once:

```css
:root {
  --sf-color-bg: var(--acme-surface);
  --sf-color-text: var(--acme-fg);
  --sf-color-muted: var(--acme-fg-subtle);
  --sf-color-border: var(--acme-line);
  --sf-color-accent: var(--acme-brand);
  --sf-color-focus: var(--acme-focus);
  --sf-color-danger: var(--acme-critical);
  --sf-radius: var(--acme-radius-md);
  --sf-font: var(--acme-font);
}
```

S14 fixes the list (the names above are real tokens; which of them the runtime's stylesheet needs is decided there) and tests that the stylesheet uses no other variable and no literal colour.

**Their components beside some of this library's** (their forms and tables, this library's `Chart`). Then the Surfaces components need a whole theme: derived colours, chart series, contrast that has been checked. A mapping of a few variables is not enough, because `--sf-color-accent-soft`, the series colours and the rest are derived. The team builds a `Theme` from its tokens and gives it to `ThemeProvider`:

```ts
import { themeFromTokens } from "@surfaces-ui/tokens";

const theme = themeFromTokens({ name: "Acme", accent: "#0b5fff", radius: 6, font: "system", light: { background: "#ffffff", text: "#111111" }, dark: { background: "#0e0e10", text: "#f2f2f2" } });
```

`themeFromTokens` is new. It is `themeFromHostStyles` (`packages/tokens/src/host.ts`), which already builds a theme from a host's accent and radius, given a team's own names instead of MCP's, and it runs `parseTheme` and `withAccent`'s contrast adjustment. Its test: the result passes the contrast tests every preset passes.

**The document's `theme`.** A page or app may ask for a theme (`ThemeRequest`). Today `SurfaceView` honours it through `ThemeProvider`. After the split the runtime takes a `theme` adapter: given the request, the host returns what to wrap the surface in. `@surfaces-ui/spec/react` passes one built on `ThemeProvider`. A team that passes none gets its own look whatever a document asks for, and the docs say so.

**What is theirs to check.** Contrast, focus visibility and target size in their components are their design system's. `checkRenderers` under axe reports what axe can see. This library's contrast tests cover only themes made through `@surfaces-ui/tokens`.

## The recipe

`apps/recipes/src/own-design-system`: an app document drawn by a tiny made-up design system, "Plain", with no `@surfaces-ui/components` anywhere.

- **Plain** is about eight components written in the recipe, with its own CSS and `--plain-*` tokens: `Stack`, `Heading`, `Text`, `Button`, `TextInput`, `Badge`, `Table` (headings that sort, a pager, a filter box) and `Dialog`.
- **Its catalog and renderers**, as above. The table's renderer uses `useViewQuery`.
- **An app document** with a list, a record and a form: three routes, a value kept in the address, a row that opens its record, a button that runs an operation against `memoryOperations` with Plain's dialog as `confirm`.
- **The tests:**
  - `lintCatalog` reports nothing at error level; `validateApp` reports nothing.
  - In jsdom against `memoryDataSource` with a few thousand rows: a press on a heading sends a `ViewQuery` with that sort and the hook holds one page; the rows are never sorted in the test's own memory.
  - **The proof it is separate:** the recipe is bundled and the test fails if any module from `@surfaces-ui/components` or `@surfaces-ui/icons` is in the bundle. The bundle's size is printed and written into the recipe's prose.
  - In Chromium: the app at desktop and phone width, screenshots, axe WCAG 2.2 AA.
- **The prose** (`recipe.md`, generated into `docs/recipes`): what a team writes, in the order above, and what is not covered.

`pnpm check:boundaries` gains the rule the recipe proves: `runtime` and `document` may not import `components` or `icons`. If the split has already added it, this plan adds nothing there.

## What is not covered

- **Vue, Svelte, Angular, Solid.** The runtime is React. The document package (types, `validateApp`, the prompt, `editApp`) has no React and can be used from anything; a shell for another framework would be a second runtime, which this plan does not write. It says what such a shell must implement (the list is `RenderProps` plus the `AppView` behaviours tested in `app.test.tsx`) and stops there.
- **Web Components.** A React renderer can wrap a custom element, and that is supported the way any React component is: the team's renderer sets its properties and listens for its events. A runtime that draws custom elements with no React is not written. Two cautions for the wrapping case go in the docs: children passed as slots do not carry React context, so a child surface inside a shadow root must be drawn by the renderer's `child`, not by the element; and axe sees into open shadow roots only.
- **React Native.** No.
- **Server components as renderers.** A renderer is a client function; `SurfaceView` is a client component.
- **Arrange with a foreign layout.** `useArrange` finds containers by `data-arrange-container`, and its marks and measurements read this library's stylesheet. A team's `Stack` can mark itself and may work; it is not tested, and the docs say "not supported yet".
- **MCP Apps and `mountApp` with a team's catalog.** `mountApp` draws the analytics catalog. A bundle of the runtime with a team's catalog is the team's own build. A build recipe for that is later.
- **Their accessibility.** See above.
