# @surfaces-ui/chat

## 0.16.0

### Patch Changes

- Updated dependencies [e8d43c1]
  - @surfaces-ui/spec@0.16.0
  - @surfaces-ui/agent@0.16.0
  - @surfaces-ui/components@0.16.0
  - @surfaces-ui/icons@0.16.0
  - @surfaces-ui/proto@0.16.0
  - @surfaces-ui/state@0.16.0
  - @surfaces-ui/trace@0.16.0

## 0.15.0

### Minor Changes

- bfd695c: One name means one thing across the stable packages. Nine names that two packages declared were renamed or are no longer exported; the old names are gone, so change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").
  
  - **`@surfaces-ui/chat`**: `MenuButton` is now `ChatMenuButton`; change the import. `MenuButtonProps` is now `ChatMenuButtonProps`; change the import. `MenuItem` is now `ChatMenuItem`; change the import. `MenuGroup` is now `ChatMenuGroup`; change the import. They are the chat's popover (a dialog that holds checkboxes and links), not the menu of `@surfaces-ui/components`, which keeps `MenuButton`, `MenuItem` and `MenuGroup`.
  - **`@surfaces-ui/chat`**: `DataPanel` is now `AttachDataPanel`; change the import. `DataPanelProps` is now `AttachDataPanelProps`; change the import. It attaches domains, tables and files to a message; `DataPanel` of `@surfaces-ui/spec/react`, which edits a document's data, keeps its name. The `browse` prop of `AnalyticsChat` and `ChatComposer` takes the same object as before.
  - **`@surfaces-ui/components`**: `emptyReport` is now `emptyReportState`; change the import. It is the empty `ReportState` of `ReportBuilder`; `emptyReport` of `@surfaces-ui/document`, which makes a report document, keeps its name.
  - **`@surfaces-ui/components`**: `useImageResolver` is now `useProvidedImageResolver`; change the import. It reads the resolver given to `ImageResolverProvider`; `useImageResolver` of `@surfaces-ui/runtime` (and `@surfaces-ui/spec/react`), which reads a surface's `resolveImage`, keeps its name.
  - **`@surfaces-ui/data/conformance`**: `messageOf` is no longer exported. It was the suite's own helper and read an error differently from `messageOf` of `@surfaces-ui/components`; write `error instanceof Error ? error.message : String(error)` in a check of your own.
  
  No CSS class, no catalog component and nothing an agent writes changed.
  
  `pnpm check:api` now ends with the names that more than one stable package declares and marks a new one; the twenty that remain, each with its reason, are in `docs/api-stability.md` and `api/duplicate-names.md`.

### Patch Changes

- Updated dependencies [f67bed1]
- Updated dependencies [1f7e793]
- Updated dependencies [2193aba]
- Updated dependencies [ef84592]
- Updated dependencies [bfd695c]
- Updated dependencies [83de160]
  - @surfaces-ui/components@0.15.0
  - @surfaces-ui/spec@0.15.0
  - @surfaces-ui/icons@0.15.0
  - @surfaces-ui/agent@0.15.0
  - @surfaces-ui/state@0.15.0
  - @surfaces-ui/trace@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- cda555e: Small clean-ups found by a linter, with no change to what anything does or looks like: imports nothing used are gone, and the stylesheet rule for a pill (`.sf-pill`) no longer sets its least height twice (the second, which already won, is kept).
- Updated dependencies [c3d287a]
- Updated dependencies [f247a7d]
- Updated dependencies [9f462e1]
- Updated dependencies [4b83917]
- Updated dependencies [5ed07cf]
- Updated dependencies [ab8bdf4]
- Updated dependencies [a4b806f]
- Updated dependencies [5e1091e]
- Updated dependencies [779e32b]
- Updated dependencies [d36f487]
- Updated dependencies [cda555e]
- Updated dependencies [4e972bc]
- Updated dependencies [864fc2c]
- Updated dependencies [a4b806f]
- Updated dependencies [6f69860]
- Updated dependencies [983bc95]
- Updated dependencies [67989cb]
- Updated dependencies [825e1b0]
- Updated dependencies [7181eae]
- Updated dependencies [a84eab4]
- Updated dependencies [779e32b]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
- Updated dependencies [bf78118]
- Updated dependencies [7726dae]
- Updated dependencies [abc529e]
- Updated dependencies [f9730d9]
- Updated dependencies [a6b24ee]
- Updated dependencies [85f6fbc]
- Updated dependencies [2c115d9]
- Updated dependencies [9a1925e]
  - @surfaces-ui/components@0.14.0
  - @surfaces-ui/spec@0.14.0
  - @surfaces-ui/agent@0.14.0
  - @surfaces-ui/icons@0.14.0
  - @surfaces-ui/state@0.14.0
  - @surfaces-ui/trace@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d89808b]
- Updated dependencies [810216a]
- Updated dependencies [d092b8f]
- Updated dependencies [c1b5e7d]
  - @surfaces-ui/spec@0.13.0
  - @surfaces-ui/components@0.13.0
  - @surfaces-ui/agent@0.13.0
  - @surfaces-ui/icons@0.13.0
  - @surfaces-ui/proto@0.13.0
  - @surfaces-ui/state@0.13.0
  - @surfaces-ui/trace@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [b68e5b0]
- Updated dependencies [5d074d3]
- Updated dependencies [721a273]
  - @surfaces-ui/spec@0.12.0
  - @surfaces-ui/components@0.12.0
  - @surfaces-ui/icons@0.12.0
  - @surfaces-ui/agent@0.12.0
  - @surfaces-ui/proto@0.12.0
  - @surfaces-ui/state@0.12.0
  - @surfaces-ui/trace@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/agent@0.11.2
  - @surfaces-ui/components@0.11.2
  - @surfaces-ui/icons@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/spec@0.11.2
  - @surfaces-ui/state@0.11.2
  - @surfaces-ui/trace@0.11.2

## 0.11.1

### Patch Changes

- 040f0d2: The help chat (`MiniChat`) can be seen and tried in the Components area, not only on the Chat page.
  
  - **A help chat part on `Chat` and `AnalyticsChat`.** Their component pages switch the help chat (`replyActions.help`) on and off apart from the rest of the reply toolbar. Turned on, each finished reply has a help button that opens `MiniChat`; the JSX shown includes `replyActions={{ help }}` only then. The help agent on these pages is a script, not a model.
  - **`MiniChat` has a page of its own.** A host can place it from a help button of its own, about one reply (`about`, a `ReplyContext`) or about nothing in particular. Its props and callbacks are described in `docs/components/MiniChat.md`, and `miniChatDoc` is exported with the chat's other app components.
  - **App component parts can name one entry of a prop.** `describeAppComponent` accepts a part such as `replyActions.help`, and `appComponentCode` writes it into that prop. A component with no attributes is written `<Name />`, without a stray space.
- Updated dependencies [040f0d2]
  - @surfaces-ui/components@0.11.1
  - @surfaces-ui/spec@0.11.1
  - @surfaces-ui/agent@0.11.1
  - @surfaces-ui/icons@0.11.1
  - @surfaces-ui/proto@0.11.1
  - @surfaces-ui/state@0.11.1
  - @surfaces-ui/trace@0.11.1

## 0.11.0

### Minor Changes

- b5a849a: An agent can ask a person for something without stopping its run, and trees, files and tree tables can show which rows can be picked.
  
  - **`AskCard` and `AskPointer`.** One card for every way an agent or a step of a run asks a person for something: a written answer, a choice, a file, a connector, an approval of held SQL or a review of a result. Each kind answers through one `onAnswer({ kind, action, ... })`, and in the catalog through one `answer` event. While the answer is sent, only the button pressed shows progress and the others wait; once sent, the card shows what was answered. SQL too long for the card is cut short with "Review the full SQL", and approving happens in that view. A file is handed to the host and never uploaded by the card. `asker` is optional, so the card names no agent when there is none. `AskPointer` is a line in a thread that points back to a question still waiting and takes the person to it.
  - **Pick rows by check mark.** `ObjectBrowser`, `FileBrowser` and `TreeTable` take `checkboxes`, off by default: a check mark on each row that can be picked, pressed to add or remove it (Ctrl or ⌘ click, Shift click and Space still work). `TreeTable` gains `selected`, `defaultSelected` and `onSelectedChange`. All three take `checkboxes` in the catalog too, and a `TreeTable`'s picks come back as its `selected` control.
  - **Query artifacts show their rows.** In a chat's Artifacts panel, an opened query shows its first rows under its SQL, read-only and paged in SQL. `ArtifactList` takes `sourceId`, and `AnalyticsChat` passes its source.
  - **`DataProfile` tooltips.** A histogram bar shows its range, rows and share on hover. The quartile band and the filled meter have tooltips too. The histogram takes focus, and the arrow keys step through its bars, which are read aloud.
  - **Tab and segment tracks match their card.** A new token, `--sf-color-track`, is drawn from the card's colour rather than the page's. A tab bar on a card in a theme whose page and cards differ in hue no longer sits in a grey strip.
  - **Smaller fixes.** `Button` honours an `aria-disabled` it is given: it is drawn disabled, a press does nothing, and it keeps focus. `Dialog` and `ConfirmDialog` stay centred under a host's CSS reset that takes away the browser's `margin: auto`.

### Patch Changes

- Updated dependencies [b5a849a]
  - @surfaces-ui/components@0.11.0
  - @surfaces-ui/spec@0.11.0
  - @surfaces-ui/icons@0.11.0
  - @surfaces-ui/agent@0.11.0
  - @surfaces-ui/proto@0.11.0
  - @surfaces-ui/state@0.11.0
  - @surfaces-ui/trace@0.11.0

## 0.10.0

### Minor Changes

- 757b31b: What a conversation made, where its data belongs, and a bar along its top:
  
  - **Artifacts.** `threadArtifacts(thread)` lists what a conversation has made, each a pointer into the thread: every component an agent drew and every query a step ran, with the question that led to it and who answered. `ArtifactList` shows them newest first, filtered by kind and searched; a row opens in place on the component itself (drawn from the thread's own surface) or the SQL, and "Show in conversation" brings its reply into view. `AnalyticsChat` takes `artifacts` (true, or `{ actions }` for what the host offers for one, such as saving it) and puts an Artifacts panel on the rail. An action may answer with what it did (words, or a link), said under the row; one that throws shows its message as a problem. `artifactPage(artifact, surface)` turns a drawn component into a page a library can keep.
  - **A header.** `ChatHeader` is a bar along the top of a conversation: its name (and Rename, once it is saved), how many artifacts it has, a History menu of the recent few ending in "View all…", and New. `AnalyticsChat` shows it when there are `sessions` or `artifacts`; `header={false}` leaves it out.
  - **Domains in Data.** `DataPanel` (and `AnalyticsChat`'s `browse`) takes `domains` (`DataDomain`: a named subject area over tables, with a sentence about it) and shows a Domains tab first: attach a whole domain, or open it and attach one table. `domainsFromKeys(sourceId, tables)` reads domains from a schema's foreign keys for a source nobody has described yet; `domainRefs` turns one into the references a message carries.
  
  Each message in a `MessageList` now carries `data-message-id`, and a reply can take focus, so a host can bring one into view.
- 757b31b: Agent help in `CodeEditor` and `SqlEditor`: pass `assist` (an `EditorAssist`) for suggestions shown greyed after a pause in typing (Tab takes one), a Fix on each marked problem as one undoable change, and Explain, each saying who answered. `agentEditorAssist(backend)` in `@surfaces-ui/chat` makes one from any `AgentBackend`.
- 757b31b: `SqlEditor` completes each dialect's everyday functions with their arguments. An `EditorAssist` may `write`: a box under the editor takes a description and the answer replaces the text as one undoable change (`agentEditorAssist` asks the agent with the tables it may use). The editors' resize grip is always shown. `QueryResult` says how long the table's answer took and reports it with the row count through `onLoaded`.
- 757b31b: A toolbar under each finished chat reply, and a help chat about that reply. `replyActions` on `Chat`, `AnalyticsChat` and `MessageList` draws thumbs up and down, read aloud with stop, copy, a feedback form and a help button, each only when the host supports it. Help opens `MiniChat`: a small single-thread chat answered by a separate agent that only explains, told about the reply it was opened from. It never changes the main conversation; a new `handoff` agent event lets the help agent suggest a message for the main chat, which "Continue in chat" puts in the composer unsent. Ratings and help chats are kept in the thread (`ChatMessage.rating`, `ChatThread.asides`). New icons `dislike` and `read-aloud`; `placePanel` is exported from components; `ComposerHandle` gains `draft(text)`.

### Patch Changes

- 10cd223: Dates and times in forms are chosen on the library's own controls, and every code view is highlighted.
  
  - **Dates and times.** `Form`, `RecordForm` and `DateTimeInput` no longer draw the browser's date box. A date is a `DateField`; a date and time is a `DateField`, the new `TimeField` and the zone the two are read in (yours, UTC or any other), kept as one moment in UTC and written beneath in UTC. Changing the zone shows the same moment on another clock and never changes the value. `TimeField` reads a time typed on either clock (`14:30`, `2:30 pm`) and offers the hours and minutes as buttons on a 12-hour or 24-hour clock. `Calendar` has a list for the month and one for the year. `DateField` takes `id`, `labelledBy`, `name`, `required` and `disabled`. New helpers: `parseTime`, `formatTime`, `hourCycleOf`, `zonedMoment`, `zonedParts`, `zoneOffset`, `zoneText`, `localZone`, `zoneList`.
  - **Buttons beside a box.** The calendar's button is a bordered button the same height as its box, and an icon-only `Popover` button centres its icon.
  - **`ContextBuilder`** draws what the agent receives: Markdown as headings and tables, JSON highlighted. Copy still gives the text as written.
  - **`Markdown`** no longer reads an underscore inside a word as emphasis, so `orders.customer_id` keeps its underscores.
  - **Code views.** `AlertEditor`'s query, a lineage link's expression and a chat tool step's JSON or SQL are highlighted, and an approval's JSON details are edited in the JSON code editor. `guessLanguage` says whether text nobody named a language for is JSON or SQL.
- 757b31b: An agent that only answers in words can be made with `draws: false`: the model is not offered `render_surface`, so a question to it is sent alone. Give the editors' help one of these. A reply that reached the model's limit on length now ends in a `CUT_OFF` error that says so, also when it was plain text or when the model used all of its room before its first word; before, it ended as if complete. When an agent says that a query cannot be written or fixed, `CodeEditor` and `SqlEditor` show its words as its answer, with who gave it, instead of as a failure: `write` and `fix` of an `EditorAssist` may leave out `code` (`AssistChange`).
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [10cd223]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/components@0.10.0
  - @surfaces-ui/spec@0.10.0
  - @surfaces-ui/agent@0.10.0
  - @surfaces-ui/icons@0.10.0
  - @surfaces-ui/state@0.10.0
  - @surfaces-ui/trace@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [d74204c]
- Updated dependencies [ec6f194]
- Updated dependencies [ce3071d]
- Updated dependencies [5deca7b]
- Updated dependencies [a10d225]
- Updated dependencies [c673757]
  - @surfaces-ui/spec@0.9.0
  - @surfaces-ui/components@0.9.0
  - @surfaces-ui/agent@0.9.0
  - @surfaces-ui/state@0.9.0
  - @surfaces-ui/trace@0.9.0
  - @surfaces-ui/icons@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [7e1d7c6]
- Updated dependencies [78729a3]
- Updated dependencies [53737b8]
- Updated dependencies [3a576da]
- Updated dependencies [bf760bb]
- Updated dependencies [071e6f0]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
- Updated dependencies [0073994]
- Updated dependencies [c238a23]
- Updated dependencies [1343077]
- Updated dependencies [0fa3ad7]
- Updated dependencies [0fa3ad7]
- Updated dependencies [6fef942]
  - @surfaces-ui/spec@0.8.0
  - @surfaces-ui/components@0.8.0
  - @surfaces-ui/agent@0.8.0
  - @surfaces-ui/proto@0.8.0
  - @surfaces-ui/state@0.8.0
  - @surfaces-ui/trace@0.8.0
  - @surfaces-ui/icons@0.8.0

## 0.7.0

### Minor Changes

- 7945dd4: Chat: while a reply is on its way the conversation says in words what the agent is doing (the step under way, writing, drawing) instead of "Working…", and keeps saying it once the reply has begun. A host says it itself with `ChatMessage.progress`; `workingWords` is what is said otherwise. `UsageGauge` takes `empty`, the words shown while the context is not known. Its spacing lines up with the composer.
- 6038fdd: Icons: a new package, `@surfaces-ui/icons`, with one `Icon` component and one typed list of names over 180 Lucide icons and 12 drawn for data work (joins, lineage, pivot, schema drift and more), each importable on its own, and `searchIcons` to find one by what it means. The line weight of every icon is a new variable, `--sf-icon-stroke` (1.6). `ControlIcon` gains `undo` and `redo`. Chat icons are drawn at 1.6 instead of 1.7, so every icon has one weight. Every catalog has an `Icon` component (`name`, `size`, `label`): an invented name is refused with the closest that exist, the agent prompt gives a short sample rather than every name, and the drawings load only when the first icon is drawn. The guide is docs/icons.md. A wrong icon name costs only that icon: tool-calling agents with `checkSurface`, MCP's `render_surface` and `show_dashboard`, and `PageStudio` draw the rest, show its label as words and tell the agent (`withInstead` in `@surfaces-ui/agent`, `editPage`'s `leaveOut` and `leftOut`). Everything else is refused as before.
  
  `CodeBlock`'s Copy says when the browser did not allow it, and leaves the code selected; `QueryResult`'s Copy SQL says so where there is no clipboard at all.
- 7945dd4: Loading: `Loading` (what is being waited for, with a chart or a sketching card), `ChartLoader` (fifteen small charts that draw themselves), `DraftCard` and `WorkingLine`. Feedback: `ErrorPage`. Brand: `MovingMark` and `SurfacesMark`, in an entry of their own, `@surfaces-ui/components/brand`, so a product shows the mark only when it asks to. The chat shows a `WorkingLine` while a reply is on its way. An app component's description can name the `group` it is listed under.

### Patch Changes

- Updated dependencies [186f433]
- Updated dependencies [7945dd4]
- Updated dependencies [6038fdd]
- Updated dependencies [7945dd4]
- Updated dependencies [2b0b12f]
- Updated dependencies [d3cfb17]
- Updated dependencies [63577cc]
  - @surfaces-ui/spec@0.7.0
  - @surfaces-ui/components@0.7.0
  - @surfaces-ui/icons@0.7.0
  - @surfaces-ui/agent@0.7.0
  - @surfaces-ui/trace@0.7.0
  - @surfaces-ui/proto@0.7.0
  - @surfaces-ui/state@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [e9b8211]
- Updated dependencies [6a59d3b]
  - @surfaces-ui/components@0.6.0
  - @surfaces-ui/spec@0.6.0
  - @surfaces-ui/agent@0.6.0
  - @surfaces-ui/proto@0.6.0
  - @surfaces-ui/state@0.6.0
  - @surfaces-ui/trace@0.6.0

## 0.5.0

### Minor Changes

- e69df08: Pictures in the chat, and a way to draw them that a model cannot steer:
  
  - The catalog has an `Image` (`src`, required `alt`, `caption`, `width`, `height`, `fit`, `maxHeight`). Its address is drawn only through a host-supplied resolver: `resolveImage` on `SurfaceView`, `MessageList`, `Chat` and `AnalyticsChat`, or an `ImageResolverProvider` (`@surfaces-ui/components`) above them. Without one, or when it returns nothing, the `alt` text is shown. `Markdown` uses the same resolver when it has no `resolveImage` of its own, so a host no longer replaces the catalog's Markdown renderer to draw images. A resolver may return http(s), a `blob:`, a raster `data:image/` or a same-origin path (`safeImageAddress`); the `Image` component is exported too.
  - An `AttachResult` can say `attachment` (attached as something other than data, with a thumbnail chip and given to `onSend` as its third argument) or `taken` (handled elsewhere: no chip, no error). A result with neither, and no `ref`, still reads as failed. `ChatAttachment` is a new `attachments` part of a person's message, shown by `MessageList`; `useChat`'s `send` takes it as a third argument. The agent is not sent it.
  - `ChatComposer` takes `accept` for the file picker, `uploadDetail` for the menu text, `dropTarget` (an element or a ref) to accept drops on a surrounding panel, `attachments` and `onAttachmentsChange`, and `handleRef` for `attach(files)` and `focus()` (`ComposerHandle`). `Chat` and `AnalyticsChat` pass them on, `Chat` also takes `attachFiles`.
  - `@surfaces-ui/datasource-duckdb-wasm`: `registerDuckDbFile(bindings, name, fileOrBytes)` and `dropDuckDbFile` register a `File` (read from disk a piece at a time) or bytes under a name; the engine's `registerFile` and `registerParquet` take a `File`, and `dropFile` removes a table with its file.

### Patch Changes

- 8ef3d89: `SideNav`: a folded navigation drawn inside a `.sf-container` opens its drawer over that region again. Where the region, or something around it, is the containing block of the fixed drawer (layout containment, a transform, a filter; in some browsers a container query alone), the region's place in the window was being added twice: the drawer sat below and to the right of a region that did not start at the window's top left. The drawer is now placed from whatever its stage is really placed against (`stageBox`), the window or its holder, and still takes the whole window when too little of the region shows.
  
  `ChatComposer`: `data-rich` is set when `attachFiles` is given. It was handed the callback itself, which React refused with a warning on every render, leaving the attribute off.
- Updated dependencies [e69df08]
- Updated dependencies [6554a70]
- Updated dependencies [0f25721]
- Updated dependencies [8ef3d89]
  - @surfaces-ui/components@0.5.0
  - @surfaces-ui/spec@0.5.0
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/agent@0.5.0
  - @surfaces-ui/state@0.5.0
  - @surfaces-ui/trace@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [8074076]
- Updated dependencies [bdbb8d0]
- Updated dependencies [0507c47]
  - @surfaces-ui/spec@0.4.0
  - @surfaces-ui/components@0.4.0
  - @surfaces-ui/agent@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/state@0.4.0
  - @surfaces-ui/trace@0.4.0

## 0.3.0

### Patch Changes

- 2d99b9f: Every SQL statement is highlighted, read-only or not. `QueryResult`'s SQL sent, `ModelDiagram`'s SQL for the model and `AskData`'s proposed SQL are `CodeBlock`s (with Copy) instead of plain text, and the two places a person edits SQL use `SqlEditor`: the query a semantic model is written as (`SemanticModelEditor`) and the SQL in an editable approval (`ApprovalCard`).
- 1c60f3a: Conversations on a phone. A `Workspace` panel can be marked `fill` for content that scrolls inside itself; stacked in a narrow container it is given about a screenful instead of its content's height, and `AnalyticsChat` marks its conversation so. The analytics conversation no longer draws its suggestions and composer over the thread when space is short, suggestions are one row that scrolls sideways in a narrow place, and the composer's Send is a touch target rather than 1.34 of one, so its tools stay on one row on a phone.
- Updated dependencies [f5a2c37]
- Updated dependencies [5f620c2]
- Updated dependencies [1999320]
- Updated dependencies [51de362]
- Updated dependencies [2d99b9f]
- Updated dependencies [1c60f3a]
- Updated dependencies [e0d5679]
  - @surfaces-ui/components@0.3.0
  - @surfaces-ui/spec@0.3.0
  - @surfaces-ui/agent@0.3.0
  - @surfaces-ui/state@0.3.0
  - @surfaces-ui/trace@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Minor Changes

- 2e1d220: A host can offer buttons under a reply and choices in the composer. A new `actions` part (`ChatActions`, drawn by `ActionsCard`) holds a row of buttons, or several alternatives one row each with buttons for the whole set after them; a press reaches `MessageList`'s new `onPartAction(partId, actionId, choiceId?)`, a disabled button stays reachable by keyboard with its reason read, and `outcome` replaces the buttons once handled. `ChatComposer` takes `context` (`ComposerContext`: chips for what a message is about that is not data, removable through `onClear`) and `toggles` (`ComposerToggle`: checkboxes for the next message). Nothing changes without them.
- 9b07da7: Layout props for the basic containers, so a page can be laid out like frames with auto layout while staying on the theme's spacing:
  
  - `gap` on Row, Column and Grid, and `padding` on Row, Column and Card: a step of the spacing scale, `"none" | 1 | 2 | 3 | 4 | 6 | 8` (`--sf-space-<step>`). Gap defaults to 4; padding to "none", and to 4 on a Card.
  - `wrap` on Row (default true): false keeps the children on one line, even in a narrow container.
  - `sizes` on Row: one per child, `"hug"`, `"fill"` or `{ fixed: px }` (24 to 1600). It wins over `widths` when both have one entry per child; with neither, the children share the width as before. Resizing a Row's children by hand gives them `widths` and takes `sizes` off.
  - A page that uses none of them is drawn exactly as before: the props add `data-gap`, `data-padding`, `data-wrap` and `data-sizes` only when they are set.
  - `spaceStep`, `spaceVar`, `spaceName`, `nextSpaceStep`, `rowSizes`, `spaceMessages`, `spaceProps` and `spaceDefault` read and set them.
  
  Arrange (`useArrange`): a drag shows a line in the gap where the component will land and outlines the container that takes it, in place of a shadow on the neighbour. Clicking a frame, or reaching its bar by keyboard, selects it (`selected`, `select`, and the `selected` and `onSelect` options for a host with its own selection); a selected Row, Column or Grid shows a handle in its gap and at its padding (a Card at its padding) that drags, or steps by arrow key, from one token to the next, labelled "16 px · space-4", and sends the change through `apply` like any other arrangement. The root is wrapped in `.sf-arrange-root` while arranging so it can be selected and outlined.
  
  Icons: `bell` and `person` for a workspace's rail (and the Workspace panel `icon` enum, which now also lists `people`); `more` and `bell` for ChatIcon, so `<MenuButton iconOnly icon="more" label="More for …">` is an overflow menu.
- 432f0fc: A model in `ChatProvider.models` can carry a `level` (`{ value, of, label }`). The Model menu draws it beside the model's name as bars rising left to right, filled up to `value` in the accent colour, with the level's word ("Everyday"). The word is what a screen reader reads; the bars are hidden from it. `ModelLevelBars` draws the same anywhere.
  
  A chat menu's popover now floats fixed to the window, placed beside its button and kept inside the window, so a panel that scrolls or clips does not cut it off; a menu of models is as wide as its longest line, so each model's name and level share one line.
- bbb0b52: One resize handle, for Arrange and for apps.
  
  - `ResizeHandle` (`@surfaces-ui/components`): a handle on the right or bottom edge of a positioned parent that sizes a width or a height. A focusable `separator` with `aria-valuenow`, `aria-valuemin` and `aria-valuemax`; dragged with pointer events, so a mouse, a pen and a finger all work; arrows (Shift for five steps), Home and End move it, Enter or a double click resets it, Escape gives up a drag, and so does the handle going away mid-drag. Props: `edge`, `value`, `min`, `max`, `snap`, `step`, `unitPixels`, `startFrom`, `onChange`, `onChangeEnd`, `onReset`, `label`, `valueText`, `always`. Its maths are plain functions: `clampResize`, `dragResize`, `keyResize`, `defaultResizeStep`. Described as an app component, with a demo in the playground.
  - Arrange draws its height and width handles with `ResizeHandle`. Each press target is now at least `--sf-target-min` across, and Enter or a double click puts a size back (the widths and height the page shipped with when `useArrange` is given `shipped`; equal widths and the height the component chooses otherwise).
  - `useArrange({ resizeWhileViewing: true })` keeps the width handles between a `Grid`'s or `Row`'s columns, and the height handle under a component with a height of its own (a chart or a table, say) or one whose height is set, while nobody is arranging. A drag sends the same messages Arrange sends, as one step. Pass the new `arrange.surfaceFrame` to `SurfaceView` as `frame`; `arrange.shown(surface)` is the surface itself when nothing is being sized, so it can be drawn always.
  - `PageStudio` takes `resizeWhileViewing` beside `arrange`.

### Patch Changes

- Updated dependencies [febcda0]
- Updated dependencies [62a8fce]
- Updated dependencies [05b01f6]
- Updated dependencies [cc51d18]
- Updated dependencies [7edc469]
- Updated dependencies [32556a0]
- Updated dependencies [2e1d220]
- Updated dependencies [695a82a]
- Updated dependencies [a07ca52]
- Updated dependencies [6384252]
- Updated dependencies [9b07da7]
- Updated dependencies [432f0fc]
- Updated dependencies [b4b5fb0]
- Updated dependencies [d118da4]
- Updated dependencies [caab7c1]
- Updated dependencies [7343db7]
- Updated dependencies [0487cde]
- Updated dependencies [bbb0b52]
- Updated dependencies [f481687]
- Updated dependencies [c3481a2]
  - @surfaces-ui/components@0.2.0
  - @surfaces-ui/spec@0.2.0
  - @surfaces-ui/agent@0.2.0
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/trace@0.2.0
  - @surfaces-ui/state@0.2.0

## 0.1.0

### Minor Changes

- 582569d: The components an app places itself (`AnalyticsChat`, `Chat`, `PageStudio`, `ThemePicker`, `ConnectionBuilder`, `ModelLineage`, `ChecksPanel`, `ObjectInfo`, `CertificationBadge`, `ItemControls`) are described once as data in `@surfaces-ui/components/app-components` and `@surfaces-ui/chat/app-components`: their plain-data props as JSON Schema, the parts a host supplies in code, their callbacks and an example, each prop checked against the component's props type by `describeAppComponent`. `pnpm docs:gen` writes a page for each to `docs/components`.
  
  `Chat` tells `onThreadChange` about a change of thread only, so a host that passes a new function on every render and sets state in it no longer renders in a loop.
- 582569d: Arranging a surface by hand is part of the library, not only the playground. `useArrange` (with `ArrangeToggle`, `ArrangeHelp` and `ArrangeGhost`) in `@surfaces-ui/spec/react` lets a person move components by dragging or by keyboard, put two side by side, and set heights and column widths, on any surface; the pure helpers behind it (`moveComponentMessages`, `stepComponentMessages`, `besideMessages`, `heightMessages`, `gridWidthsMessages` and others) are in `@surfaces-ui/spec`. What it sends is the same JSON an agent sends to arrange a page. `PageStudio` takes `arrange` (off by default): each arrangement is one undo step, logged by the person who made it, and told to the agent with the next instruction as a `layout.changed` note. The styles are in `@surfaces-ui/components/styles.css` as `sf-arrange-*`.
  
  `editsFromMessages` no longer removes a component that a message moves from one container to another.
- 582569d: Developer tools for agent-generated UI. `<SurfacesDevTools>` from the new `@surfaces-ui/devtools`, placed once around an app, records what the library does inside it and shows it in a drawer (a button, or Ctrl+Shift+D): every message in (as it arrived, as it was read, and what the catalog said), each component drawn, problems, state, events sent back, agent turns and service calls with their SQL and timings, with a scrubber that redraws any surface as it stood at an earlier step. It is on in a development build and absent in production unless `enabled` says otherwise, and its panel is loaded only when opened.
  
  The new `@surfaces-ui/trace` holds the recorder (`createRecorder`), wrappers for backends used outside the providers (`traceDataSource`, `traceAgent`, `traceService`), pure replay and diff (`replay`, `diffJson`, `stepDiff`) and `TraceProvider`. `DataSourceProvider`, `DiscoveryProvider`, `PipelinesProvider`, `SemanticsProvider`, `SurfaceView`, `useSurfaces` and `useChat` record themselves when a recorder is above them, and do nothing differently when none is. A trace never holds row values or credentials.
  
  `SurfaceView` now catches a component that throws while it is drawn: the usual notice is shown in its place, the rest of the surface stays, and `onProblem` is told `RENDER_FAILED`. An app made with `create-surfaces` starts with the dev tools in place.
  
  Picking a component, in the Components pane or by pressing it on the page, outlines it, narrows the lists to what it did, and lists likely causes for it by fixed rules (`componentFindings`).

### Patch Changes

- 582569d: Accessibility fixes found by axe in a real browser. Status colours and accent text now reach 4.5:1 on every surface they are drawn on, including the soft accent fill. Explorer pills and pipeline graph nodes say their visible name first, then the rest as hidden text, so "Channel (attribute, in use)" rather than a label that differs from what is shown. Tables that scroll on their own take focus and are named regions. The chat's conversation log holds articles rather than list items without a list, and stream metric sparklines sit inside their definition. A new `.sf-visually-hidden` class is pinned so hidden text never widens a page from inside a scroll box.
- 582569d: Gummy motion. New tokens `--sf-ease-gummy` (a damped spring) and `--sf-duration-springy`, zero under reduced motion. A press springs back when let go, the segmented thumb slides with the spring and squishes where it lands, and a control that switches on or off squishes once after a pointer or a finger changed it. The NavBar's highlight slides from page to page; tree carets turn and the rows beneath glide as a branch opens; sections open to their height; a folded workspace panel drops in when unfolded; and the chat's setup menu slides between its sections.
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [2d542c5]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [e6fb0a5]
- Updated dependencies [5812a44]
- Updated dependencies [582569d]
  - @surfaces-ui/spec@0.1.0
  - @surfaces-ui/components@0.1.0
  - @surfaces-ui/trace@0.1.0
  - @surfaces-ui/state@0.1.0
  - @surfaces-ui/agent@0.1.0
  - @surfaces-ui/proto@0.1.0
