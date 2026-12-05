# `packages/runtime`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `packages/runtime` | Draws `@surfaces-ui/document`'s documents in React with the host's own components: `SurfaceView`, `useSurfaces`, `useInputCheck`, `useRequiredInputs` and `surfaceSnapshot` (`Surface.tsx`), `AppView` and `useHashLocation` (`app.tsx`), `useAppLinks` (`appLinks.ts`). `@surfaces-ui/spec/react` re-exports all of it, with `SurfaceView` and `AppView` given this library's components. Plan: [docs/plans/package-split.md](../../docs/plans/package-split.md). |

## Rules

- **No components of ours, ever.** This package imports React, `@surfaces-ui/document`, `@surfaces-ui/trace` and the `ThemeRequest` type from `@surfaces-ui/tokens`; `pnpm check:boundaries` holds that allow-list, so `components`, `data`, `icons`, an engine or `sql` cannot come in. What would need a component is a slot the host fills:
  - `themeScope` (`{ request, children }`) on `SurfaceView` and `AppView`: draws a surface in the look it asked for. With none, the request is left alone and the surface is drawn in the host's look.
  - `imageScope` (`{ resolve, children }`): hands `resolveImage` to a component library's own provider. The resolver is also in this package's context (`useImageResolver`), which is what a host's own renderer reads.
  - `nav` (`AppNavProps`: `title`, `items` with `href` and `current`, `current`, `go`, `footer`) on `AppView`. With none, a plain `nav` with a list of links and `aria-current`, so an app can always be moved through.
- **The only elements drawn here are the ones a runtime must draw**: the surface's box (`sf-surface`), a notice for something refused (`sf-surface-notice`), the app's box and `main`, the "no page here" message, and the plain navigation. It writes class names and no CSS; the styles for them are in `@surfaces-ui/components/styles.css`, and a host with its own components styles them or not.
- **`@surfaces-ui/spec/react` wraps, it does not fork.** `packages/spec/src/react/Surface.tsx` and `app.tsx` pass `ThemeProvider`, `ImageResolverProvider` and `SideNav` as the slots' defaults; a slot the host passes wins. A new prop here reaches `spec`'s `SurfaceView` and `AppView` with no change there. Behaviour that every host needs goes here; anything that needs one of our components goes in the wrapper.
- **What `SurfaceView` checks and records is written in [`packages/spec`](../spec/AGENTS.md) and [`packages/trace`](../trace/AGENTS.md)** (nothing outside the catalog is drawn, the return path is a contract, `setValue` and `navigate`, rows, tracing). Those rules moved here with the code; read both notes before changing `Surface.tsx`.
- **Tests here use a made-up catalog and plain HTML renderers** (`runtime.test.tsx`). The tests that draw this library's catalogs are in `packages/spec`; a change here is not done until `pnpm --filter @surfaces-ui/spec test` and `pnpm e2e` pass. The recipe `apps/recipes/src/own-components` builds an app from this package and `document` alone and fails if a module of `components`, `data`, `icons` or `spec` is in the bundle.
