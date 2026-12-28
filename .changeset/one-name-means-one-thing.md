---
"@surfaces-ui/chat": minor
"@surfaces-ui/components": minor
"@surfaces-ui/data": minor
"@surfaces-ui/sql": minor
---

One name means one thing across the stable packages. Ten names that two packages declared were renamed or declared once; the old names are gone, so change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").

- **`@surfaces-ui/chat`**: `MenuButton` is now `ChatMenuButton`; change the import. `MenuButtonProps` is now `ChatMenuButtonProps`; change the import. `MenuItem` is now `ChatMenuItem`; change the import. `MenuGroup` is now `ChatMenuGroup`; change the import. They are the chat's popover (a dialog that holds checkboxes and links), not the menu of `@surfaces-ui/components`, which keeps `MenuButton`, `MenuItem` and `MenuGroup`.
- **`@surfaces-ui/chat`**: `DataPanel` is now `AttachDataPanel`; change the import. `DataPanelProps` is now `AttachDataPanelProps`; change the import. It attaches domains, tables and files to a message; `DataPanel` of `@surfaces-ui/spec/react`, which edits a document's data, keeps its name. The `browse` prop of `AnalyticsChat` and `ChatComposer` takes the same object as before.
- **`@surfaces-ui/components`**: `emptyReport` is now `emptyReportState`; change the import. It is the empty `ReportState` of `ReportBuilder`; `emptyReport` of `@surfaces-ui/document`, which makes a report document, keeps its name.
- **`@surfaces-ui/components`**: `useImageResolver` is now `useProvidedImageResolver`; change the import. It reads the resolver given to `ImageResolverProvider`; `useImageResolver` of `@surfaces-ui/runtime` (and `@surfaces-ui/spec/react`), which reads a surface's `resolveImage`, keeps its name.
- **`@surfaces-ui/data/conformance`**: `messageOf` is no longer exported. It was the suite's own helper and read an error differently from `messageOf` of `@surfaces-ui/components`; write `error instanceof Error ? error.message : String(error)` in a check of your own.
- **`@surfaces-ui/sql`**: `Param` is the same name and type, now passed on from `@surfaces-ui/engine`, which declares it once; no import changes. `@surfaces-ui/sql` depends on `@surfaces-ui/engine` for that type only.

No CSS class, no catalog component and nothing an agent writes changed.

`pnpm check:api` now ends with the names that more than one stable package declares and marks a new one; the nineteen that remain, each with its reason, are in `docs/api-stability.md` and `api/duplicate-names.md`.
