---
"@surfaces-ui/spec": minor
"@surfaces-ui/icons": minor
---

A stable package's exports are chosen, not inherited. `@surfaces-ui/spec` and `@surfaces-ui/spec/react` now pass on `@surfaces-ui/document` and `@surfaces-ui/runtime` by a list of names in place of `export *`. Every name they passed on before is on the lists, so no import from `@surfaces-ui/spec` or `@surfaces-ui/spec/react` changes; a name added to `document` or `runtime` later is exported from `spec` only once it is listed there. Two exports that had a second home by accident lost it; change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").

- **`@surfaces-ui/spec/react`**: `siteLink` is no longer exported from this entry point. Import it from `@surfaces-ui/spec`, where it always was: `import { siteLink } from "@surfaces-ui/spec"`.
- **`@surfaces-ui/icons`**: `@surfaces-ui/icons/icons/index` is no longer an entry point. It was a list of every icon that the pattern for single icons matched by accident. Import the icons from `@surfaces-ui/icons` (`import { undoIcon } from "@surfaces-ui/icons"`), or one from its own entry point (`@surfaces-ui/icons/icons/undo`), which work as before.

`AppView`, `SurfaceView`, `DeckView`, `ReportView` and `CanvasView` keep their names in both `@surfaces-ui/runtime` and `@surfaces-ui/spec/react`. No CSS class, no catalog component and nothing an agent writes changed.
