# Layouts, nested and dialog routes, and one document for sites and apps

A plan for what is left of steps 3 and 4 of [Apps as documents](app-documents.md) and steps 4 to 6 of [Sites](sites.md). Nothing here is built. The briefs are in [sessions.md](sessions.md) (S8, S10 and S11). It assumes the [package split](package-split.md) has landed: the document types and checks are in `@surfaces-ui/document`, the React shell in `@surfaces-ui/runtime`, and `@surfaces-ui/spec` exports both. File paths below are today's, in `packages/spec`.

## What is there now

| Already in place | Where | Its limit |
|---|---|---|
| `AppDocument`: `pages` on routes, `state`, `nav`, slot pages | `packages/spec/src/app.ts` | No layouts, no page meta. Every page uses the app's one catalog |
| `AppView` | `packages/spec/src/react/app.tsx` | One shell: a `SideNav` from `nav`, then `main`. It imports `SideNav` from `@surfaces-ui/components` |
| Routes: `parseRoute`, `findRoute`, `routeProblems`, `routePath` | `packages/spec/src/routes.ts` | A flat list. A fixed segment wins over one in brackets |
| `SiteRoutes`: `title`, `theme`, `pages` of `route`, `page`, `meta` | `packages/next/src/routes.ts` | A second type. No id, catalog, state or nav. A slot page is reported as "has no page" (`siteProblems`) |
| `SitePage`, `SiteSurface`, `siteParams`, `siteMetadata`, `SurfaceSection` | `packages/next` | Draws one page with `SurfaceView`. No shell, no state, no `navigate` |
| `mountApp` | `packages/page` | Hash routing only |
| `useTopLayer` | `packages/spec/src/react/topLayer.ts` | Manual popovers for Arrange; the mechanism a dialog route needs |

Three things in `AppView` matter for this plan, read from the code:

- The page's surface is keyed by address (`${page.id}:${path}`), so a page's own values start fresh on each record. A layout region must not be keyed that way, or it would lose its state on every move.
- Its first state reads `sessionStorage` while rendering (`useState(() => ({ ...defaults, ...fromSession, ...fromQuery }))`). On a server there is no session storage, so a kept value would give a hydration mismatch. This has to change before an app is rendered on a server.
- A move focuses `main`. With a dialog route, focus has two more places to go.

## One document

`SiteRoutes` and `AppDocument` become one type, `AppDocument`. A site is an app that declares no `state` and no `operations`, as the app documents plan decided.

```ts
interface AppDocument {
  id: string;
  title: string;
  description?: string;
  catalogId: string;
  a2ui?: string;
  theme?: ThemeRequest;
  state?: Record<string, AppStateValue>;
  operations?: string[];               // see operations.md
  nav?: AppNavItem[];
  layouts?: AppLayout[];               // new
  pages: AppPage[];
}

interface AppDocumentPage {
  route: string;
  page: PageDocument;
  layout?: string;                     // new: a layout id. None: the app's default layout
  meta?: PageMeta;                     // new: what SiteMeta is today
  present?: "page" | "dialog";         // new: see "Dialog routes"
  over?: string;                       // new: for a dialog, the route drawn beneath it
}
```

What changes for `@surfaces-ui/next`:

- `SiteRoutes` stays as a name for what the package reads from a document (`Pick<AppDocument, "title" | "theme" | "pages">` with `id` and `catalogId` optional), so a site written today is accepted unchanged. `SiteMeta` becomes an alias of `PageMeta` in the document package.
- `siteProblems` keeps its checks and skips slot pages. A site with an `id` and a `catalogId` is checked with `validateApp`.
- `SURFACE_KIND_SITE` from the sites plan is not added. One kind, `SURFACE_KIND_APP`, stores both (S10).

**One catalog per app stays.** A page whose `catalogId` differs from the app's is still refused. A2UI's catalogs mixed in one surface were not taken up, and a layout region and the page inside it must mean the same components. An app that needs site components and data components uses one catalog that has both, built with `extendCatalog`. [Record components](record-components.md) says which ready-made catalogs there are.

## Layouts

The sites plan settled the shape: a layout is a shell with named regions, and each region is a `PageDocument`, so every tool that reads, checks, edits or arranges a page works on a region. This plan keeps that and adds a parent.

```ts
interface AppLayout {
  id: string;
  /** A layout this one is drawn inside, in its main region. At most three deep. */
  parent?: string;
  regions: Partial<Record<"top" | "left" | "right" | "bottom", AppRegion>>;
}

interface AppRegion {
  page: PageDocument;
  size?: { value: number; unit: "px" | "fr" };
  sticky?: boolean;
  /** What it becomes in a narrow container. */
  narrow?: "drawer" | "stack" | "hide";
}
```

- **Drawn with CSS grid areas, responding to the container** (rule 11). Nothing is `position: fixed`. In a narrow container `left` becomes a drawer opened from `top`.
- **A region's data model** holds `/app` and `/@route` like a page's, and its own values. Its surface is keyed by the layout and region, not the address, so a search box in the header keeps its text across a move.
- **Navigation in a region.** `nav` stays on the app as data. The catalog's `SideNav` (and the site catalog's `NavBar`) take `items: "nav"` to list the app's `nav` and mark the current item from the route with no wiring, which the sites plan asked for. The exact prop is settled in S8 against the two catalog entries.
- **The default layout.** An app with `nav` and no `layouts` is drawn as today: the navigation at the left, then the page. S8 writes that as a layout whose `left` region is a `SideNav` from the catalog. `AppView` then draws no component of its own, and the import of `SideNav` from `@surfaces-ui/components` goes, however the split dealt with it. An existing app document draws the same; a screenshot comparison in S8 is the test.
- **Landmarks.** `top` is `header`, `left` and `right` are `nav` or `aside` by what they hold, `bottom` is `footer`, and there is one `main`. Each has a name. A skip link to `main` comes first.
- **The presets** from the sites plan (Blank, Site, App, Docs, Dashboard) are layout documents an author starts from, exported from the document package, not fixed shells.

### Nested routes

Routes stay a flat list, and `findRoute` does not change. Nesting comes from layouts with a parent, which covers the cases a route tree is used for without a second way to match an address.

A record with tabs is the usual case: `/orders/[id]`, `/orders/[id]/lines` and `/orders/[id]/history` share the order's header and tabs.

```json
{
  "layouts": [
    { "id": "app", "regions": { "left": { "page": { "…": "the navigation" } } } },
    { "id": "order", "parent": "app", "regions": { "top": { "page": { "…": "the order's name and its tabs, reading /@route/id" } } } }
  ],
  "pages": [
    { "route": "/orders", "layout": "app", "page": {} },
    { "route": "/orders/[id]", "layout": "order", "page": {} },
    { "route": "/orders/[id]/lines", "layout": "order", "page": {} },
    { "route": "/orders/[id]/history", "layout": "order", "page": {} }
  ]
}
```

The `order` layout's region stays drawn while a person moves between the three pages; only `main` changes. `Tabs` in a region takes its items as links to routes, with the current one marked from the address.

What this does not give: a parent route that loads data for its children. Each page and region reads its own data through `DataSource`. That is deliberate; rows are never state.

### What `validateApp` adds for layouts

- A page's `layout`, or a layout's `parent`, that does not exist; a chain of parents that loops or is more than three deep.
- A region's page as `validatePage` sees it, and every binding, `navigate`, `Link` and `run` in it as in a page.
- A binding to `/@route/<name>` in a region, where a page that uses the layout (directly or through a child layout) is on a route that does not take `<name>`. The message names the route.
- A region whose page has `data` holding `app`, `@route` or `@run`.
- A layout no page uses (reported, not refused).

## Dialog routes

A dialog with its own address: `/orders/[id]/edit` opens the edit form over the order, Back closes it, and a link to it opens the order with the dialog on top.

```json
{ "route": "/orders/[id]/edit", "present": "dialog", "over": "/orders/[id]", "page": {} }
```

- At that address the shell draws the `over` route's page, with its layout, and this page in a modal dialog on top of it. The values `over` takes come from the same address.
- **Closing** goes to the `over` route's address. Escape, a close button the shell draws, and Back all close it. A `navigate` or a `run` with `then` inside the dialog moves on as anywhere.
- **Focus** (WCAG 2.4.3, 2.4.11): on opening, to the dialog's first control, else its heading; on closing, back to the control that opened it, else to `main`. The page beneath is `inert`. The dialog is named by its page's title.
- **In a narrow container** the dialog fills it, as a page, with the close button as a back link.
- **It is drawn in the top layer** (`<dialog>` with `showModal`, or the `useTopLayer` popover Arrange uses), so no containment or transform on a host clips it.
- **The page beneath keeps its state** when the dialog opens from it. On a shared link it is drawn fresh.
- **On a server** both are rendered, the dialog open.

`validateApp` reports: `over` with no `present: "dialog"` or the reverse; an `over` that is not a route of the app, is itself a dialog, or is a slot page; an `over` that takes a value this route does not; a dialog route in `nav`.

Not in the first cut: a dialog over a dialog, and a side panel (`present: "panel"`), which is the same mechanism with different CSS and comes once the dialog is tested.

## `editApp` and storage

Covered by S10, listed here because layouts add edits:

- `editApp(app, edits, catalog)` returns the changed app or the problems, refusing any edit `validateApp` would. Edits: `page` (a route and `PageEdit`s, through `editPage`), `region` (a layout, a region and `PageEdit`s), `addPage`, `removePage`, `setRoute` (which rewrites every `navigate`, `Link` and `nav` item that named the old route), `setState`, `removeState` (refused while a binding reads it), `setNav`, `addLayout`, `removeLayout`, `setLayout` on a page, `title`, `theme`.
- `edit_app` beside `write_app` in `@surfaces-ui/agent`, so an agent changes one page of a large app without sending it all. `write_app` stays for a new app.
- `SURFACE_KIND_APP = 9` in `view.proto`, with the word `app` in `packages/data/src/library.ts`. The older `App`, `Page`, `Panel` and `Layout` messages are marked deprecated in comments and kept.

## Next.js serving apps

Today `@surfaces-ui/next` draws one page of the site catalog with no shell. The target: the same app document that runs in `mountApp` runs in a Next.js app, rendered on the server, with Next.js doing the routing.

```tsx
// app/surfaces.tsx
"use client";
import { analyticsCatalog } from "@surfaces-ui/spec";
import { analyticsRenderers } from "@surfaces-ui/spec/react";
import { appClient } from "@surfaces-ui/next/client";
import { Chat } from "./Chat";

export const App = appClient({ catalog: analyticsCatalog, renderers: analyticsRenderers, slots: { chat: <Chat /> } });

// app/[[...route]]/page.tsx
import app from "@/app.json";
import { appMetadata, appParams, AppPage } from "@surfaces-ui/next";
import { App } from "../surfaces";

export const generateStaticParams = () => appParams(app);
export const generateMetadata = ({ params }) => appMetadata(app, params);
export default function Page({ params, searchParams }) {
  return <AppPage app={app} params={params} searchParams={searchParams} client={App} />;
}
```

- **Why a client file.** A catalog holds Zod schemas and its renderers are functions; neither can be passed from a server component to a client one. `SiteSurface` already takes an app's own catalog from a client file for this reason. `appClient` returns a client component that holds them.
- **`AppPage`** (a server component) matches the address (`matchRoute`, `notFound()` otherwise), checks the app with `validateApp` once per build or request and stops with what is wrong, resolves image names (`preparePage`, per region too), and renders the client component with plain JSON: the app, the path and the query.
- **The client component** wraps `AppView`: `location` from `usePathname` and `useSearchParams`, `onNavigate` to `router.push` or `router.replace`, `href` as the path. A link to a path of the app moves through the router (`sitePathOf`, as `SiteSurface` does).
- **`appParams` and `appMetadata`** are `siteParams` and `siteMetadata` reading the one document: slot pages give a param and a title; a dialog route gives its own address.
- **`SitePage`, `siteParams` and `siteMetadata` stay** and call the same code, so the nextjs-site recipe builds unchanged.

### Rendering on the server

The hydration order in the app documents plan says steps 1, 2, 4 and 5 run before the first paint (the document, the defaults, the address's kept values, the route's values) and the rest in the browser. To make that true:

1. **`AppView` must not read storage while rendering.** Its first state is the defaults and the address's values. Session values are applied in an effect after hydration, then the page draws again. S11 measures what a person sees: with a kept filter, whether the first paint shows the default and then changes, and for how long.
2. **A static export has no query at build time.** `keep: "url"` values are then applied after hydration too, the same way. With a server (`searchParams` present) they are in the first paint.
3. **Data components draw in the browser**, as in `SitePage` today. The layout, text, forms and navigation are in the HTML. A record form's fields are in the HTML empty and fill when the record arrives.
4. **The theme reaches the HTML as CSS** (`themeCss` is pure), as the site pages do.
5. **Focus on the first paint stays where the browser puts it.** `AppView` already skips its focus move on first mount.

**One thing to find out, not assume:** whether a layout region keeps its state when Next.js moves between two addresses under one `[[...route]]` page. If Next.js remounts the page for each address, the shell moves into `app/layout.tsx` through an `AppLayout` component and `AppPage` draws only `main`. S11 tests this in a real build before choosing, and writes down which it was.

### Without Next.js

- `renderApp(app, location, { catalog, renderers })` in `@surfaces-ui/page`'s server entry gives the HTML of one address, and a CLI writes one file per route for a static site (the sites plan's step 5). It uses the same `AppView`.
- `mountApp` gains history routing beside hash routing, for a host whose server answers every path with the one page.

## Steps

1. **Layouts, nested and dialog routes, one document** (S8): the types, `validateApp`, `AppView` drawing layouts and dialogs, the default layout, the presets, `mountApp`.
2. **`editApp` and storage** (S10).
3. **Next.js and the server** (S11): `AppPage`, `appClient`, `appParams`, `appMetadata`, the storage change in `AppView`, `renderApp`, a recipe built with a real `next build`.

## Decisions to make

1. **Nesting by layout parent, not a route tree.** Recommended. One way to match an address, and `findRoute` and Next.js's catch-all stay as they are. The cost: no parent route that owns data for its children, which this library does not want anyway.
2. **A dialog names what is beneath it (`over`).** Recommended, over Next.js's parallel and intercepting routes, which would work only in Next.js. `over` is checked by `validateApp` and works in `mountApp`.
3. **`nav` stays app data, drawn by a catalog component.** Recommended, so navigation can sit in any region and an agent edits it as a list.
4. **Session values after hydration.** Recommended, since nothing else gives the same HTML on the server and in the browser. If S11 measures a visible flicker, the alternative is a small inline script that reads storage before paint; that is a second code path and is taken only on evidence.

## Not in this plan

- Parallel regions with their own routes (two panes that move independently).
- Transitions between pages beyond what the motion tokens already give.
- The Pages Router.
- A visual layout editor; Arrange already works on a region because it is a page.
