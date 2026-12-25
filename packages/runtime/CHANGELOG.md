# @surfaces-ui/runtime

## 0.13.0

### Minor Changes

- d89808b: The deck editor has a toolbar above the slide (Previous, Next, Undo, Redo and the host's controls), and its slides are listed down the left as thumbnails: each slide drawn whole and scaled to the list. What every slide carries is a panel of its own. `DeckView` takes `bar` (`"bottom"`, `"top"` or `"none"`) to say where its controls go. The canvas grid is fainter.

### Patch Changes

- Updated dependencies [810216a]
  - @surfaces-ui/document@0.13.0
  - @surfaces-ui/tokens@0.13.0
  - @surfaces-ui/trace@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [b68e5b0]
- Updated dependencies [5d074d3]
- Updated dependencies [721a273]
  - @surfaces-ui/document@0.12.0
  - @surfaces-ui/tokens@0.12.0
  - @surfaces-ui/trace@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/document@0.11.2
  - @surfaces-ui/tokens@0.11.2
  - @surfaces-ui/trace@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/document@0.11.1
  - @surfaces-ui/tokens@0.11.1
  - @surfaces-ui/trace@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [b5a849a]
  - @surfaces-ui/tokens@0.11.0
  - @surfaces-ui/document@0.11.0
  - @surfaces-ui/trace@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
  - @surfaces-ui/document@0.10.0
  - @surfaces-ui/trace@0.10.0
  - @surfaces-ui/tokens@0.10.0

## 0.9.0

### Minor Changes

- d74204c: Three things for a host that draws a prototype or a product as an app (`AppView`):
  
  - A `SideNav` item's `href` may be a route of the app (`/orders`), as a `Link`'s `url` may. Inside an app it opens in place; `validateApp` reports one that goes to no route. A catalog says where its own components hold an address with `links` on a component's definition. `SideNav`'s `onSelect` is now also given the click.
  - `navigate` may carry values the app keeps in the address: a name in `values` that is not in the route's brackets and is declared in `state` with `keep: "url"` is set as the app goes there (`{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }` opens `/orders?region=South`). This is how a chart's bar opens another page filtered to it. `validateApp` refuses any other extra name, and says why.
  - `AppView` takes `pageClassName({ route, page })`: a class for the page on show, put on its surface's box inside the page's theme.

### Patch Changes

- Updated dependencies [d74204c]
  - @surfaces-ui/document@0.9.0
  - @surfaces-ui/trace@0.9.0
  - @surfaces-ui/tokens@0.9.0

## 0.8.0

### Minor Changes

- 7e1d7c6: An input the app emptied (a run's `then` clearing a note box) no longer says "is required" as if the person had left it empty. `useInputCheck` gives `restart` for your own renderers. Status colours (success, warning, danger, info) now read at 4.5:1 on the raised surface too, so an error inside a dialog meets WCAG AA in every preset; before, the danger red in a dark dialog was 3.7:1.
- 071e6f0: An agent writing an app is now told what each operation argument takes: the choices of a choice, a whole number, bounds and lengths, so it offers a status as a pick list rather than a text box. After a bulk run, the receipt lists the rows left alone by reason with at most ten keys each, says "Nothing changed" when no row changed (a new `none` outcome on `ActionReceipt`), and goes away without running `then` when the person moves to another page.
  
  Two fixes found by drawing apps with shadcn/ui: an operation argument bound to a value the page does not hold is left out of the request, so the server says it is required instead of the page saying the operation could not be reached; and a `number` value in app state takes what a person types into a text box ("1042"), where every keystroke used to be dropped.
- 4dbc4fa: A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.
- 0073994: Two new packages for teams with their own component library. `@surfaces-ui/document` is the documents with no React and no components: `defineCatalog`, the A2UI surface model, page and app documents with their validation, and the agent prompts. `@surfaces-ui/runtime` draws them in React with your renderers (`SurfaceView`, `AppView`, `useHashLocation`), and takes the theme, images and navigation as slots (`themeScope`, `imageScope`, `nav`). `@surfaces-ui/spec` is built on both and re-exports them, so every import from `@surfaces-ui/spec` and `@surfaces-ui/spec/react` works as before. `catalogPrompt` and `appAgentPrompt` leave out rules about components a catalog does not have, and `appAgentPrompt` takes an `example`.
- 1343077: A page about one record, and a form that saves it. A `PageDocument` takes `record` (`{ sourceId, sql, key: { column, value } }`): one read-only query, read once for every component on the page and laid at `/@record/page`. The row is never in the page's data, so `onDataChange` and an agent's turn never hold it. `RecordForm` (`@surfaces-ui/components`, and a catalog component) shows one record and saves it by running an operation the server defines: its fields are that operation's arguments, the draft holds only what changed, a value the server refuses is said beside its field and several are listed above the fields, a save over someone else's change is refused with what was typed kept, and with no `recordKey` it creates a record and can move to its page. `AppView` asks before leaving changes that are not saved (`leave` for a dialog of your own), reads a page's record through `readRecord` (`recordReader(dataSource)`), and takes `operationDefinitions` so a server render has the form's fields.
  
  `appCatalog` and `appRenderers` (`@surfaces-ui/spec`) are the basics and the record components with no charts, for apps about records; `analyticsCatalog` lists the record components too, and `siteComponents` is the site's own set for `extendCatalog(appCatalog, …)`. `validatePage` checks a `record`'s shape and every binding to `/@record`; `validateApp` holds a form's `save` to what a `run` is (a catalog names such props with `runs`); `validateAppData` checks a record's key and the columns a page binds to. For a host with its own components, `@surfaces-ui/runtime` has `useRecord`, `useRecordSlot`, `useUnsavedChanges`, `useOperationDefinition`, `records` on `SurfaceView` and `getData` for a renderer.
  
  `surfaces-page.js` is 9 KB larger gzipped (408 KB), and its budget is now 410 KB.

### Patch Changes

- 9c40154: The app's live region is emptied as each operation starts, so after a refusal it no longer still says an earlier run's "done". The own-components recipe shows how a team's own button and text box draw what the server refused.
- Updated dependencies [7e1d7c6]
- Updated dependencies [278dbe8]
- Updated dependencies [071e6f0]
- Updated dependencies [4dbc4fa]
- Updated dependencies [0073994]
- Updated dependencies [1343077]
- Updated dependencies [6fef942]
  - @surfaces-ui/tokens@0.8.0
  - @surfaces-ui/document@0.8.0
  - @surfaces-ui/trace@0.8.0
