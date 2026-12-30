# @surfaces-ui/agent-loom

## 0.16.0

### Patch Changes

- @surfaces-ui/agent@0.16.0
  - @surfaces-ui/proto@0.16.0

## 0.15.0

### Patch Changes

- @surfaces-ui/agent@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- 8031be5: Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.
  
  - **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
  - **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
  - **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
- Updated dependencies [67989cb]
  - @surfaces-ui/agent@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/agent@0.13.0
  - @surfaces-ui/proto@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/agent@0.12.0
  - @surfaces-ui/proto@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/agent@0.11.2
  - @surfaces-ui/proto@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/agent@0.11.1
  - @surfaces-ui/proto@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/agent@0.11.0
  - @surfaces-ui/proto@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/agent@0.10.0

## 0.9.0

### Patch Changes

- @surfaces-ui/agent@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Patch Changes

- 1caf80d: The adapter conformance suite: prove an adapter over your own backend with one call. The new entry `@surfaces-ui/data/conformance` has `checkDataSource`, `checkOperations`, `checkForms`, `checkStateStorage`, `checkSurfaceLibrary` and `checkAgentBackend`. Each runs the library's expectations against any adapter and returns a report of passed, failed and skipped checks, each with a plain reason that says what was sent, what was expected and what came back. `checkDataSource` covers every filter operator, sorts with null order, the columns asked for, grouping and aggregates, paging, values bound and not pasted, the stream's order, counts, abort and cancel, the shape of an error, read-only and the catalog, over a standard fixture table that ships as rows, CSV and SQL for DuckDB, Postgres and Teradata (`conformanceFixtureSql`, `conformanceFixtureCsv`); what a backend cannot do is listed under `unsupported` and must then be refused in words. It imports no test runner, engine or server; `vitestConformance` and `nodeTestConformance` make one test per check, and `formatReport` and `assertConformance` serve a script. See docs/adapters.md.
  
  Fixed, each found by the suite: `memoryDataSource` compared a date filter as text and matched nothing, returned unsorted rows for a sort on a column the rows lack (it now refuses), and answered `count` after its signal was aborted; the dev server's `fileForms` listed submissions made within the same millisecond oldest first; `loomAgent` ran a turn whose signal was already aborted.
- Updated dependencies [3a576da]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
- Updated dependencies [0fa3ad7]
- Updated dependencies [6fef942]
  - @surfaces-ui/agent@0.8.0
  - @surfaces-ui/proto@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [6038fdd]
  - @surfaces-ui/agent@0.7.0
  - @surfaces-ui/proto@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/agent@0.6.0
  - @surfaces-ui/proto@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [0f25721]
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/agent@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/agent@0.4.0
  - @surfaces-ui/proto@0.4.0

## 0.3.0

### Patch Changes

- @surfaces-ui/agent@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [caab7c1]
- Updated dependencies [7343db7]
  - @surfaces-ui/agent@0.2.0
  - @surfaces-ui/proto@0.2.0

## 0.1.0

### Patch Changes

- @surfaces-ui/agent@0.1.0
  - @surfaces-ui/proto@0.1.0
