# @surfaces-ui/agent

## 0.16.0

### Patch Changes

- @surfaces-ui/data@0.16.0
  - @surfaces-ui/proto@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [1f7e793]
- Updated dependencies [bfd695c]
  - @surfaces-ui/data@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Minor Changes

- 67989cb: A page's reader no longer sees a developer's notice or a database's error in place of a table, chart or number.
  
  - **Changed: a component that depends on a choice nobody has made waits quietly.** A table, chart or number whose `filters` read a path nothing has written yet draws one plain line, its own `emptyMessage` or "Make a choice above to see this.", instead of "The filter on supplier_name has no value yet." The agent gets an `advice.filter` note saying which filter waits; filters that cannot be read are a plain line too, with the reason in `data-error`.
  - **Changed: a query that fails reads plainly.** Pages drawn by `SurfaceView` show the author's `errorMessage`, else "This could not be shown right now.", where the database's text used to be. The text goes to the agent as an `advice.query` note and stays in `data-error`. A test or host that read the database's text from the page must read `data-error`.
  - **Changed: one failure state for every data component** (`QueryFailure`, exported). A failed table, chart, number or pivot shows a plain sentence, a "Try again" button, and the engine's text under "What went wrong" (closed when the page gave an `errorMessage`, open when it did not), in the page's own type instead of red monospace. The other data components show the same without the button. A test that read the alert's whole text must read `.sf-failure-line` or `data-error`.
  - **New: `onError(message)` on the data components** (`DataMessages`), told the engine's text once for each failure.
  - **New: `turnText` lists `advice.*` notes apart from what the person did**, under "Notes on what you drew".
  - **New: a calculation written with aggregate calls works.** A chart measure `expression: "SUM(delay_days) / SUM(movements)"` with no `terms` was refused. It is now read as the same calculation with its terms named (`liftAggregateCalls` in `@surfaces-ui/data`).

### Patch Changes

- Updated dependencies [1c4d792]
- Updated dependencies [67989cb]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/data@0.13.0
  - @surfaces-ui/proto@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/data@0.12.0
  - @surfaces-ui/proto@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/data@0.11.2
  - @surfaces-ui/proto@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/data@0.11.1
  - @surfaces-ui/proto@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/data@0.11.0
  - @surfaces-ui/proto@0.11.0

## 0.10.0

### Minor Changes

- 757b31b: An agent that only answers in words can be made with `draws: false`: the model is not offered `render_surface`, so a question to it is sent alone. Give the editors' help one of these. A reply that reached the model's limit on length now ends in a `CUT_OFF` error that says so, also when it was plain text or when the model used all of its room before its first word; before, it ended as if complete. When an agent says that a query cannot be written or fixed, `CodeEditor` and `SqlEditor` show its words as its answer, with who gave it, instead of as a failure: `write` and `fix` of an `EditorAssist` may leave out `code` (`AssistChange`).
- 757b31b: A toolbar under each finished chat reply, and a help chat about that reply. `replyActions` on `Chat`, `AnalyticsChat` and `MessageList` draws thumbs up and down, read aloud with stop, copy, a feedback form and a help button, each only when the host supports it. Help opens `MiniChat`: a small single-thread chat answered by a separate agent that only explains, told about the reply it was opened from. It never changes the main conversation; a new `handoff` agent event lets the help agent suggest a message for the main chat, which "Continue in chat" puts in the composer unsent. Ratings and help chats are kept in the thread (`ChatMessage.rating`, `ChatThread.asides`). New icons `dislike` and `read-aloud`; `placePanel` is exported from components; `ComposerHandle` gains `draft(text)`.

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/data@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [cb4b02e]
  - @surfaces-ui/data@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Minor Changes

- 3a576da: Generate whole apps. `appAgentPrompt` tells a model how to write an `AppDocument`, and `appTool` (`write_app`) returns `validateApp`'s problems to the model in the same turn. App documents take slot pages the host draws (`slots`), and `AppView` takes `navFooter` and `onPage`. `useHashLocation` routes an app with no router. `create-surfaces` now writes the app as one document, `src/app.json`, with a single shell, `src/main.tsx`.
- 0fa3ad7: A smaller agent prompt. `catalogPrompt` and `surfaceAgentPrompt` take `components`: those are written in full and the rest of the catalog is listed with one sentence each. `componentDocs(catalog, names)` writes the rest on demand, and `componentDocsTool` in `@surfaces-ui/agent` gives it to a model as the read-only `component_docs` tool. `commonAnalyticsComponents` is a default set (19 of the analytics catalog's 70); with it the repo's agent prompt is about 42% of its full size. The app `create-surfaces` writes uses both.
- 6fef942: Check a generated app against the real data. `validateAppData(app, catalog, dataSource)` reports a `sourceId` that is not a source, SQL that fails (with the backend's message and position) and a column a component names that its query does not have: a filter's, a sort's, a grid's `rowKey`, a chart's fields, a `RowList` row's relative paths. Each distinct statement runs once for its column names and no row is read. A component definition takes `query` to say where its source, SQL and column names are; the analytics catalog's data components declare it. `appTool`'s `check` may return a promise, so `write_app` gives a model the wrong column in the same turn. The `create-surfaces` shell runs the check while developing.

### Patch Changes

- 4dbc4fa: A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.
- f37363d: Operations: how an app will save, change and delete records, with the server owning every write. `OperationService` (`operations.proto`) lists operations and runs one by id with arguments; a client never sends SQL, a table or an address. `Operations`, `memoryOperations`, `checkOperationArgs`, `OperationSpec` and `operationDefinitions` in `@surfaces-ui/data`: arguments are checked as form fields, `allow` decides the caller on the server, a `high` or `irreversible` operation answers `NEEDS_APPROVAL` and runs only with an answer whose digest matches exactly the arguments (and matching rows) it would run with, an expired, reused or changed approval is refused, an idempotency key runs once, and a run over "everyone who matches" is read again by the server and refused whole past its limit. Production needs no Surfaces server: the rules are one function, `createOperationHandler({ operations, store })` from the new entry `@surfaces-ui/data/server`, which imports no Connect, engine or dev server and runs in any Node or edge route handler over a small `OperationStore`; `memoryOperations` and the dev server both wrap it. For development, the dev server serves it from `operations` in `surfaces.config.ts` and logs every call to `<storeDir>/operations/runs.jsonl` without argument values; `connectOperations` reaches it from a browser. `approvalDigest` and `checkApproval` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` exports the same names. The `run` action in a page and the approval dialog are not in this release.
- Updated dependencies [1caf80d]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/proto@0.8.0

## 0.7.0

### Minor Changes

- 6038fdd: Icons: a new package, `@surfaces-ui/icons`, with one `Icon` component and one typed list of names over 180 Lucide icons and 12 drawn for data work (joins, lineage, pivot, schema drift and more), each importable on its own, and `searchIcons` to find one by what it means. The line weight of every icon is a new variable, `--sf-icon-stroke` (1.6). `ControlIcon` gains `undo` and `redo`. Chat icons are drawn at 1.6 instead of 1.7, so every icon has one weight. Every catalog has an `Icon` component (`name`, `size`, `label`): an invented name is refused with the closest that exist, the agent prompt gives a short sample rather than every name, and the drawings load only when the first icon is drawn. The guide is docs/icons.md. A wrong icon name costs only that icon: tool-calling agents with `checkSurface`, MCP's `render_surface` and `show_dashboard`, and `PageStudio` draw the rest, show its label as words and tell the agent (`withInstead` in `@surfaces-ui/agent`, `editPage`'s `leaveOut` and `leftOut`). Everything else is refused as before.
  
  `CodeBlock`'s Copy says when the browser did not allow it, and leaves the code selected; `QueryResult`'s Copy SQL says so where there is no clipboard at all.

### Patch Changes

- @surfaces-ui/data@0.7.0
  - @surfaces-ui/proto@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/data@0.6.0
  - @surfaces-ui/proto@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [0f25721]
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/data@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/data@0.4.0
  - @surfaces-ui/proto@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [5f620c2]
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Minor Changes

- caab7c1: Fixes and catalog additions from the Surfaces Studio pressure tests.
  
  - `extractSurfaces` reads an A2UI message written over several lines, and a list of messages; a block holding text that is not a message ends in one `error` event (`UNREAD_SURFACE`) instead of losing the change in silence.
  - The catalog prompt writes every prop's shape (`array of { column: string, desc?: boolean }`; `shapeText`), lists each function's arguments, and shows both forms of a control's `action`. A value that fits no form of a union is refused with the problems of the closest form, never a bare "Invalid input".
  - `formatString` takes `${path|words}` for a value that is not there yet.
  - New catalog components: `RowList` (one component drawn per row of a query, with the row's key in a Button's event; `RowList` in `@surfaces-ui/components`) and `Message` (one turn of a conversation).
  - Every catalog component takes `visibleWhen: { path, equals }` (or `in`). `TextField`, `NumberField`, `ChoicePicker`, `CheckBox` and `DateTimeInput` take `required` (`TextField` also `pattern`) and say what is wrong beside the field once it has been left.
  - Charts: a row with no x is left off a time or number axis and no longer sizes the y axis, and the chart says so; axis titles are placed from their tick labels and no longer clipped.
  - Series colours: every named order is rearranged so any two of its first five colours can be told apart, not only neighbours (blue and indigo no longer both lead). `checkSeries` reports such pairs. A saved theme holding an earlier order is moved to the current one when read.
  - `SideNav`: the menu button of a folded navigation sits in its own container (sticky), not fixed to the window, and tells what follows it the room to leave (`--sf-sidenav-inset`); its accessible name no longer says "navigation" twice.
  - `KeyValue` rows are no wider than 36rem, so a label and its value stay a pair on a wide page.
  - Seeds: a seed number above 22018 no longer overflows a 32-bit integer in DuckDB.

### Patch Changes

- Updated dependencies [7343db7]
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0

## 0.1.0

### Patch Changes

- Updated dependencies [5812a44]
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/proto@0.1.0
