# Splitting `@surfaces-ui/spec`: documents and runtime without our components

The goal: a team with its own component library uses Surfaces UI's documents (page, app and, when it is built, site), their validation, the agent prompts and the runtime that draws them, and never installs `@surfaces-ui/components`.

Today all of that is in `@surfaces-ui/spec`, which depends on `@surfaces-ui/components` (and through it on CodeMirror, the grid, the charts, the icons and Arrow). Nothing in the document model or the runtime needs any of it: the dependency comes from our catalogs' renderers, and from four imports in the runtime (`ThemeProvider`, `useOptionalTheme`, `ImageResolverProvider`, `SideNav`).

## The three packages

```
tokens ──────────────┐
                     ▼
zod ──────────► document ◄──────────┐
                     ▲              │
trace ─────────► runtime            │
(react peer)         ▲              │
                     │              │
components, data, ── spec ──────────┘
icons, proto
```

| Package | Depends on | Peers | Must never import |
|---|---|---|---|
| `@surfaces-ui/document` (new) | `zod`, `@surfaces-ui/tokens` | none | React, `components`, any other package of ours |
| `@surfaces-ui/runtime` (new) | `document`, `trace`, `tokens` (the `ThemeRequest` type only) | `react` | `components`, `data`, `icons`, any engine, `sql` |
| `@surfaces-ui/spec` (kept) | `document`, `runtime`, `components`, `data`, `icons`, `proto`, `tokens`, `trace`, `zod` | `react`, `react-dom` | the data layer, as now |

`pnpm check:boundaries` holds the third column: `document` and `runtime` each get an allow-list of what they may import, on top of the data-layer rule every UI package already has.

### Does `document` depend on `tokens`?

**Yes.** `page.ts` and `app.ts` use the `Theme` and `ThemeRequest` types, and `editPage` calls `applyThemeRequest` to refuse a `theme` edit that cannot be honoured, with the same reasons the drawn surface would give. The alternative, a plain type of the document's own, was turned down for three reasons:

1. `ThemeRequest` is the theme contract, and rule 5 (one definition, generated everywhere) says it lives in `tokens`. A second copy in `document` would drift, and `spec` would have to convert between two types that mean the same thing.
2. Checking a theme edit needs the function, not only the type. Taking it as an option would let a host forget it, and a page would then accept a theme it cannot draw.
3. `tokens` costs a consumer nothing they object to: no React, no dependencies of its own, 68 KB of JavaScript unpacked, and a bundler drops what is not used: the proof app below, which edits no page, has no module of `tokens` in its bundle at all. A team with its own components may still want a document's theme request turned into values (`applyThemeRequest` gives a plain `Theme` object they can map onto their own variables).

`tokens` is the only package of ours `document` may import, and the boundary check says so.

## File moves

Every file moves whole with `git mv`, so history follows, except the three marked "split". `react/Surface.tsx` and `react/app.tsx` keep a thin file of the same name in `spec`, so git shows the runtime's two as new files; their history is under the `spec` paths.

### To `packages/document/src`

| From `packages/spec/src` | Notes |
|---|---|
| `dynamic.ts`, `upgrade.ts`, `functions.ts`, `catalog.ts`, `surface.ts`, `routes.ts` | Unchanged |
| `page.ts` | Split: `surfaceKind` and `SurfaceKindName` stay in spec (`kind.ts`), since they guess from our catalog's component names |
| `app.ts` | Unchanged |
| `generate.ts` | Split: `surfaceAgentPrompt` stays in spec (`agent-prompt.ts`); it is about our data components and tools. `catalogPrompt` keeps every line for our catalogs, and leaves out a rule about a component (`Form`, `Button`, a chart, SQL) when the catalog has no such component; its closing example is built from the catalog's own first component when it has no `Column` and `Text` |
| `app-prompt.ts` | Split in place: the worked example and the lines about `DataGrid`, `Link`, `Form` and `FilterBar` are written only for a catalog that has those components; `example` lets another catalog give its own |
| `markup.ts`, `jsonrender.ts` | `generate.ts` imports `markup.ts`, which imports `jsonrender.ts`; all three are pure |
| `personal.ts`, `conversation.ts` | Pure functions over a `PageDocument` and a catalog; a team with its own catalog needs personal layouts and conversation scripts too |

### To `packages/runtime/src`

| From `packages/spec/src/react` | Notes |
|---|---|
| `Surface.tsx` | `SurfaceView`, `useSurfaces`, `useInputCheck`, `useRequiredInputs`, `surfaceSnapshot` and their types. The theme and image providers become slots (below) |
| `app.tsx` | `AppView`, `useHashLocation`. `SideNav` becomes the `nav` render prop |
| `appLinks.ts` | Unchanged |

### What stays in `packages/spec`

`analytics.ts`, `basics.ts`, `site.ts`, `icons.ts`, `layout.ts`, `arrange.ts`, `drop.ts`, `patterns.ts`, the new `kind.ts` and `agent-prompt.ts`, and under `react/`: every renderer, Arrange, the marks, markup, the site renderers, and two thin files, `Surface.tsx` and `app.tsx`, that give the runtime our components (below).

**Tests stay where they are.** Every existing test uses the analytics, basics or site catalog, so it cannot move to `document` or `runtime` without those packages depending on `spec`. They keep running in `spec` against the moved code through the re-exports, which is also the proof that nothing changed. `document` and `runtime` get new tests of their own on a made-up catalog with plain HTML renderers.

## Public API

### `@surfaces-ui/document`

One entry, no React. Everything the moved files export today, under the same names:

- Catalogs: `defineCatalog`, `extendCatalog`, `withMinHeight`, `catalog.validateMessage`, `Catalog`, `ComponentDefinition`, `EventDefinition`, `ValidationIssue`, and the value schemas in `dynamic.ts` (`dynamicString`, `action`, `childList`, `dataBinding`, `A2UI_VERSION`, `resolve`, `getPath`, `setPath`, `conditionHolds`).
- Functions: `standardFunctions`, `safeUrl`, `FunctionDefinition`.
- Surfaces: `applyMessage`, `Surface`, `SurfaceComponent`, `SurfaceMessage`, `SurfaceAction`, `upgradeMessage`, `upgradeSurface`.
- Pages: `PageDocument`, `PageEdit`, `pageSurface`, `pageMessages`, `validatePage`, `editPage`, `editsFromMessages`, `upgradePage`; personal layouts (`layoutEdits`, `personalisePage`, `parsePersonalLayout`, `isLocked`).
- Apps: `AppDocument`, `parseApp`, `validateApp`, `upgradeApp`, `appStateDefaults`, `mergeAppState`, and the routes (`parseRoute`, `findRoute`, `pathSegments`).
- Generators: `catalogJson`, `catalogPrompt`, `catalogDocs`, `componentDocs`, `shapeText`, `appAgentPrompt`.
- Other ways to write a surface: `fromJsonRender`, `toJsonRender`, `toMarkup`, `markupComponents`; `ConversationScript` and `validateConversationScript`.

### `@surfaces-ui/runtime`

One entry, React, no components of its own beyond the elements a runtime must draw (the surface's box, a notice for something refused, `main`, and the plain list of links described below).

- `SurfaceView`, `useSurfaces`, `surfaceSnapshot`, `useInputCheck`, `useRequiredInputs`, with `RenderProps`, `ComponentRenderer`, `SurfaceViewProps`, `SurfaceProblem`, `SurfaceNote`.
- `AppView`, `useHashLocation`, `AppViewProps`, `AppNavProps`.
- `useAppLinks`, `AppLinksContext`, `AppLinks`.
- New: `useImageResolver` and `ImageResolver`, so a host's own renderer can ask how an image is resolved.

Three slots replace the four imports from `components`:

| Was | Now | With nothing given |
|---|---|---|
| `ThemeProvider` and `useOptionalTheme` around a surface that asks for a theme | `themeScope`: a component given `{ request, children }`, on `SurfaceView` and `AppView` | The surface is drawn in the host's look; the request is still in `surface.theme` |
| `ImageResolverProvider` around a surface given `resolveImage` | `imageScope`: a component given `{ resolve, children }`. The resolver is also in the runtime's own context (`useImageResolver`) | Renderers read `useImageResolver` |
| `SideNav` for `app.nav` | `nav`: a function given `{ title, items, current, go, footer }`, each item with its `href` and whether it is current | A plain `<nav>` holding a list of links with `aria-current`, so an app can always be moved through |

### `@surfaces-ui/spec`

Unchanged from outside. `index.ts` has `export * from "@surfaces-ui/document"` beside its own files; `react/index.ts` has `export * from "@surfaces-ui/runtime"`, with `SurfaceView` and `AppView` replaced by ones that pass our `ThemeProvider`, `ImageResolverProvider` and `SideNav` as the slots' defaults. So `SurfaceView` from `@surfaces-ui/spec/react` behaves exactly as before, and a host that passes a slot of its own still wins.

## What changes for consumers

Nothing, for anyone importing from `@surfaces-ui/spec` or `@surfaces-ui/spec/react`: the same names, the same types, the same behaviour. `chat`, `mcp`, `page`, `next`, `devtools`, `seeds`, `create-surfaces`, the recipes, the playground and e2e are not edited, except:

- the playground's Vite aliases (it resolves workspace packages to source) gain the two packages;
- `.changeset/config.json` adds both to the fixed group, so they release at the one version.

Three things a consumer could notice, none of them a break:

1. Two more packages in `node_modules` for an app that installs `spec`. They come as dependencies.
2. `catalogPrompt` for a catalog with no `Form`, `Button`, chart or SQL component no longer gives rules about them. Our analytics prompt is identical, byte for byte (`docs/catalog/agent-prompt.md` does not change); the site catalog's prompt loses its lines about SQL and charts.
3. A React context is one object per package copy. `AppLinksContext` now lives in `runtime`; `spec` re-exports the same object, so `useAppLinks` from either sees the same app. Two installed versions of `runtime` would not, which the fixed release group prevents.

## Risks

| Risk | How it is held |
|---|---|
| A name is lost from `spec`'s exports in the move | The exported names of `@surfaces-ui/spec` and `@surfaces-ui/spec/react` are recorded before the split and compared after (a test keeps the comparison: everything `document` and `runtime` export, `spec` exports too) |
| `spec`'s `SurfaceView` behaves differently through the wrapper | Every existing test, the e2e suite and the axe checks run unchanged |
| The generated catalog docs or prompts change | `pnpm docs:gen` and a diff of `docs/catalog` |
| `components` creeps back into `document` or `runtime` | `check:boundaries` allow-lists; a test bundles a made-up catalog's app from `document` and `runtime` alone and fails if any module of `components`, `data`, `icons` or `spec` is in it |
| Two zod copies, so a schema from one package fails `instanceof` in another | One zod version across the workspace (`pnpm-lock.yaml`); `spec` and `document` name the same range |
| The single-file builds (`page`, `mcp`) grow | Their sizes are measured before and after |
| Publishing: a new package needs a first publish with provenance | Both have the fields `check:release` asks for and are in the fixed group; see [releasing.md](../releasing.md) |

## Not in this plan

- Moving Arrange (`arrange.ts`, `drop.ts`, `react/arrange.tsx`) to the runtime. It uses `ResizeHandle` and `ItemControls` from `components` and our catalog's `Grid` and `Row`; making it work for another catalog is its own piece of work.
- A site document. When the sites plan's step 4 is built it belongs in `document`.
- Styles. The runtime writes class names (`sf-surface`, `sf-app`, `sf-surface-notice`) and no CSS; our stylesheet stays in `components`. A team with its own components styles those classes or ignores them.

## What was done and measured (5 December 2026)

The split is built as planned. Differences from the plan above: none in the file moves; `spec/react` gained two exports, `SurfaceTheme` and `SurfaceImages` (what it passes to the runtime's slots).

| Check | Before | After |
|---|---|---|
| `pnpm build` | 34 tasks | 36 tasks |
| `pnpm typecheck` | 67 tasks | 71 tasks |
| `pnpm test` | 1,677 passed, 54 skipped, 30 packages | 1,697 passed, 54 skipped, 32 packages (`document` 7, `runtime` 6, `spec` +3, recipes +4) |
| Names exported by `@surfaces-ui/spec` | 143 | 143, the same |
| Names exported by `@surfaces-ui/spec/react` | 37 | 40: the same 37, and `SurfaceTheme`, `SurfaceImages`, `useImageResolver` |
| Exported types and values in the declarations | 266 | 273: the same 266 and seven new |
| `@surfaces-ui/spec` bundled, minified, without React | 421,589 bytes (114,754 gzipped) | 422,628 (114,876) |
| `@surfaces-ui/spec/react` bundled, minified, without React | 3,006,194 bytes (813,142 gzipped) | 3,007,982 (813,164) |
| `surfaces-page.js` | 1,351,679 bytes | 1,353,131 |
| `surfaces-connected.js` | 1,474,561 bytes | 1,476,021 |
| MCP `app.html` | 2,802,487 bytes | 2,803,127 |
| `docs/catalog` | | Unchanged for the analytics catalog; the site prompt lost its two lines about SQL and charts |

An app on `document` and `runtime` alone (the [own-components recipe](../recipes/own-components.md)): 401 KB minified, 120 KB gzipped, with no module of `components`, `data`, `icons` or `spec`.
