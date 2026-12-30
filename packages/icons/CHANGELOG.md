# @surfaces-ui/icons

## 0.16.0

No changes in this release.

## 0.15.0

### Minor Changes

- 2193aba: A stable package's exports are chosen, not inherited. `@surfaces-ui/spec` and `@surfaces-ui/spec/react` now pass on `@surfaces-ui/document` and `@surfaces-ui/runtime` by a list of names in place of `export *`. Every name they passed on before is on the lists, so no import from `@surfaces-ui/spec` or `@surfaces-ui/spec/react` changes; a name added to `document` or `runtime` later is exported from `spec` only once it is listed there. Two exports that had a second home by accident lost it; change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").
  
  - **`@surfaces-ui/spec/react`**: `siteLink` is no longer exported from this entry point. Import it from `@surfaces-ui/spec`, where it always was: `import { siteLink } from "@surfaces-ui/spec"`.
  - **`@surfaces-ui/icons`**: `@surfaces-ui/icons/icons/index` is no longer an entry point. It was a list of every icon that the pattern for single icons matched by accident. Import the icons from `@surfaces-ui/icons` (`import { undoIcon } from "@surfaces-ui/icons"`), or one from its own entry point (`@surfaces-ui/icons/icons/undo`), which work as before.
  
  `AppView`, `SurfaceView`, `DeckView`, `ReportView` and `CanvasView` keep their names in both `@surfaces-ui/runtime` and `@surfaces-ui/spec/react`. No CSS class, no catalog component and nothing an agent writes changed.

## 0.14.0

No changes in this release.

## 0.13.0

No changes in this release.

## 0.12.0

No changes in this release.

## 0.11.2

No changes in this release.

## 0.11.1

No changes in this release.

## 0.11.0

No changes in this release.

## 0.10.0

### Minor Changes

- 757b31b: A toolbar under each finished chat reply, and a help chat about that reply. `replyActions` on `Chat`, `AnalyticsChat` and `MessageList` draws thumbs up and down, read aloud with stop, copy, a feedback form and a help button, each only when the host supports it. Help opens `MiniChat`: a small single-thread chat answered by a separate agent that only explains, told about the reply it was opened from. It never changes the main conversation; a new `handoff` agent event lets the help agent suggest a message for the main chat, which "Continue in chat" puts in the composer unsent. Ratings and help chats are kept in the thread (`ChatMessage.rating`, `ChatThread.asides`). New icons `dislike` and `read-aloud`; `placePanel` is exported from components; `ComposerHandle` gains `draft(text)`.

## 0.9.0

No changes in this release.

## 0.8.0

No changes in this release.

## 0.7.0

### Minor Changes

- 6038fdd: Icons: a new package, `@surfaces-ui/icons`, with one `Icon` component and one typed list of names over 180 Lucide icons and 12 drawn for data work (joins, lineage, pivot, schema drift and more), each importable on its own, and `searchIcons` to find one by what it means. The line weight of every icon is a new variable, `--sf-icon-stroke` (1.6). `ControlIcon` gains `undo` and `redo`. Chat icons are drawn at 1.6 instead of 1.7, so every icon has one weight. Every catalog has an `Icon` component (`name`, `size`, `label`): an invented name is refused with the closest that exist, the agent prompt gives a short sample rather than every name, and the drawings load only when the first icon is drawn. The guide is docs/icons.md. A wrong icon name costs only that icon: tool-calling agents with `checkSurface`, MCP's `render_surface` and `show_dashboard`, and `PageStudio` draw the rest, show its label as words and tell the agent (`withInstead` in `@surfaces-ui/agent`, `editPage`'s `leaveOut` and `leftOut`). Everything else is refused as before.
  
  `CodeBlock`'s Copy says when the browser did not allow it, and leaves the code selected; `QueryResult`'s Copy SQL says so where there is no clipboard at all.
