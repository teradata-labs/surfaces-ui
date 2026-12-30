# @surfaces-ui/seeds

## 0.16.0

### Patch Changes

- Updated dependencies [e8d43c1]
  - @surfaces-ui/spec@0.16.0
  - @surfaces-ui/data@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [f67bed1]
- Updated dependencies [1f7e793]
- Updated dependencies [2193aba]
- Updated dependencies [ef84592]
- Updated dependencies [bfd695c]
- Updated dependencies [83de160]
  - @surfaces-ui/spec@0.15.0
  - @surfaces-ui/data@0.15.0

## 0.14.0

### Patch Changes

- cda555e: Small clean-ups found by a linter, with no change to what anything does or looks like: imports nothing used are gone, and the stylesheet rule for a pill (`.sf-pill`) no longer sets its least height twice (the second, which already won, is kept).
- 8031be5: Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.
  
  - **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
  - **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
  - **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
- Updated dependencies [f247a7d]
- Updated dependencies [1c4d792]
- Updated dependencies [5ed07cf]
- Updated dependencies [ab8bdf4]
- Updated dependencies [a4b806f]
- Updated dependencies [5e1091e]
- Updated dependencies [d36f487]
- Updated dependencies [cda555e]
- Updated dependencies [4e972bc]
- Updated dependencies [6f69860]
- Updated dependencies [67989cb]
- Updated dependencies [825e1b0]
- Updated dependencies [7181eae]
- Updated dependencies [a84eab4]
- Updated dependencies [779e32b]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
- Updated dependencies [bf78118]
- Updated dependencies [85f6fbc]
- Updated dependencies [9a1925e]
  - @surfaces-ui/spec@0.14.0
  - @surfaces-ui/data@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d89808b]
- Updated dependencies [810216a]
- Updated dependencies [d092b8f]
- Updated dependencies [c1b5e7d]
  - @surfaces-ui/spec@0.13.0
  - @surfaces-ui/data@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [b68e5b0]
- Updated dependencies [5d074d3]
- Updated dependencies [721a273]
  - @surfaces-ui/spec@0.12.0
  - @surfaces-ui/data@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/data@0.11.2
  - @surfaces-ui/spec@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/spec@0.11.1
  - @surfaces-ui/data@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [b5a849a]
  - @surfaces-ui/spec@0.11.0
  - @surfaces-ui/data@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/data@0.10.0
  - @surfaces-ui/spec@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [d74204c]
- Updated dependencies [ce3071d]
- Updated dependencies [cb4b02e]
  - @surfaces-ui/spec@0.9.0
  - @surfaces-ui/data@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [1caf80d]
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
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/spec@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [186f433]
- Updated dependencies [6038fdd]
- Updated dependencies [2b0b12f]
  - @surfaces-ui/spec@0.7.0
  - @surfaces-ui/data@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/spec@0.6.0
  - @surfaces-ui/data@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [e69df08]
- Updated dependencies [6554a70]
  - @surfaces-ui/spec@0.5.0
  - @surfaces-ui/data@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [8074076]
- Updated dependencies [bdbb8d0]
  - @surfaces-ui/spec@0.4.0
  - @surfaces-ui/data@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [5f620c2]
- Updated dependencies [1999320]
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/spec@0.3.0

## 0.2.0

### Patch Changes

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
- Updated dependencies [febcda0]
- Updated dependencies [05b01f6]
- Updated dependencies [cc51d18]
- Updated dependencies [7edc469]
- Updated dependencies [6384252]
- Updated dependencies [9b07da7]
- Updated dependencies [caab7c1]
- Updated dependencies [7343db7]
- Updated dependencies [0487cde]
- Updated dependencies [bbb0b52]
- Updated dependencies [c3481a2]
  - @surfaces-ui/spec@0.2.0
  - @surfaces-ui/data@0.2.0

## 0.1.0

### Minor Changes

- 582569d: Every sample model now has a written conversation about its own data. Healthcare, fraud, transportation and manufacturing get "What is in the … data?", written from each model's dashboard spec by `overviewConversation`.

### Patch Changes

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
  - @surfaces-ui/data@0.1.0
