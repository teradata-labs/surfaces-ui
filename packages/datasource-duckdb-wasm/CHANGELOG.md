# @surfaces-ui/datasource-duckdb-wasm

## 0.16.0

### Patch Changes

- @surfaces-ui/data@0.16.0
  - @surfaces-ui/engine@0.16.0
  - @surfaces-ui/engine-service@0.16.0
  - @surfaces-ui/proto@0.16.0
  - @surfaces-ui/sql@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [1f7e793]
- Updated dependencies [dd94f11]
- Updated dependencies [bfd695c]
  - @surfaces-ui/data@0.15.0
  - @surfaces-ui/sql@0.15.0
  - @surfaces-ui/engine-service@0.15.0
  - @surfaces-ui/engine@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- 8031be5: Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.
  
  - **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
  - **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
  - **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
- Updated dependencies [1c4d792]
- Updated dependencies [67989cb]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/sql@0.14.0
  - @surfaces-ui/engine-service@0.14.0
  - @surfaces-ui/engine@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/data@0.13.0
  - @surfaces-ui/engine@0.13.0
  - @surfaces-ui/engine-service@0.13.0
  - @surfaces-ui/proto@0.13.0
  - @surfaces-ui/sql@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/data@0.12.0
  - @surfaces-ui/engine@0.12.0
  - @surfaces-ui/engine-service@0.12.0
  - @surfaces-ui/proto@0.12.0
  - @surfaces-ui/sql@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/data@0.11.2
  - @surfaces-ui/engine@0.11.2
  - @surfaces-ui/engine-service@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/sql@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/data@0.11.1
  - @surfaces-ui/engine@0.11.1
  - @surfaces-ui/engine-service@0.11.1
  - @surfaces-ui/proto@0.11.1
  - @surfaces-ui/sql@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/data@0.11.0
  - @surfaces-ui/engine@0.11.0
  - @surfaces-ui/engine-service@0.11.0
  - @surfaces-ui/proto@0.11.0
  - @surfaces-ui/sql@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/data@0.10.0
  - @surfaces-ui/engine@0.10.0
  - @surfaces-ui/engine-service@0.10.0
  - @surfaces-ui/sql@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [cb4b02e]
  - @surfaces-ui/data@0.9.0
  - @surfaces-ui/engine-service@0.9.0
  - @surfaces-ui/sql@0.9.0
  - @surfaces-ui/engine@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [1caf80d]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/proto@0.8.0
  - @surfaces-ui/engine-service@0.8.0
  - @surfaces-ui/sql@0.8.0
  - @surfaces-ui/engine@0.8.0

## 0.7.0

### Patch Changes

- @surfaces-ui/data@0.7.0
  - @surfaces-ui/engine@0.7.0
  - @surfaces-ui/engine-service@0.7.0
  - @surfaces-ui/proto@0.7.0
  - @surfaces-ui/sql@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/data@0.6.0
  - @surfaces-ui/engine@0.6.0
  - @surfaces-ui/engine-service@0.6.0
  - @surfaces-ui/proto@0.6.0
  - @surfaces-ui/sql@0.6.0

## 0.5.0

### Minor Changes

- e69df08: Pictures in the chat, and a way to draw them that a model cannot steer:
  
  - The catalog has an `Image` (`src`, required `alt`, `caption`, `width`, `height`, `fit`, `maxHeight`). Its address is drawn only through a host-supplied resolver: `resolveImage` on `SurfaceView`, `MessageList`, `Chat` and `AnalyticsChat`, or an `ImageResolverProvider` (`@surfaces-ui/components`) above them. Without one, or when it returns nothing, the `alt` text is shown. `Markdown` uses the same resolver when it has no `resolveImage` of its own, so a host no longer replaces the catalog's Markdown renderer to draw images. A resolver may return http(s), a `blob:`, a raster `data:image/` or a same-origin path (`safeImageAddress`); the `Image` component is exported too.
  - An `AttachResult` can say `attachment` (attached as something other than data, with a thumbnail chip and given to `onSend` as its third argument) or `taken` (handled elsewhere: no chip, no error). A result with neither, and no `ref`, still reads as failed. `ChatAttachment` is a new `attachments` part of a person's message, shown by `MessageList`; `useChat`'s `send` takes it as a third argument. The agent is not sent it.
  - `ChatComposer` takes `accept` for the file picker, `uploadDetail` for the menu text, `dropTarget` (an element or a ref) to accept drops on a surrounding panel, `attachments` and `onAttachmentsChange`, and `handleRef` for `attach(files)` and `focus()` (`ComposerHandle`). `Chat` and `AnalyticsChat` pass them on, `Chat` also takes `attachFiles`.
  - `@surfaces-ui/datasource-duckdb-wasm`: `registerDuckDbFile(bindings, name, fileOrBytes)` and `dropDuckDbFile` register a `File` (read from disk a piece at a time) or bytes under a name; the engine's `registerFile` and `registerParquet` take a `File`, and `dropFile` removes a table with its file.

### Patch Changes

- Updated dependencies [dff523d]
- Updated dependencies [0f25721]
  - @surfaces-ui/sql@0.5.0
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/engine-service@0.5.0
  - @surfaces-ui/data@0.5.0
  - @surfaces-ui/engine@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/data@0.4.0
  - @surfaces-ui/engine@0.4.0
  - @surfaces-ui/engine-service@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/sql@0.4.0

## 0.3.0

### Patch Changes

- db13b19: `openBrowserDuckDb` fails when its worker stops (it cannot be loaded, or the browser ends it) instead of waiting for ever, so a host can fall back.
- Updated dependencies [5f620c2]
  - @surfaces-ui/sql@0.3.0
  - @surfaces-ui/engine-service@0.3.0
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/engine@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [7343db7]
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/engine-service@0.2.0
  - @surfaces-ui/sql@0.2.0
  - @surfaces-ui/engine@0.2.0

## 0.1.0

### Patch Changes

- Updated dependencies [5812a44]
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/engine-service@0.1.0
  - @surfaces-ui/sql@0.1.0
  - @surfaces-ui/engine@0.1.0
  - @surfaces-ui/proto@0.1.0
