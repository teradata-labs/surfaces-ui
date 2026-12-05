---
"@surfaces-ui/data": minor
"@surfaces-ui/dev-server": patch
"@surfaces-ui/agent-loom": patch
---

The adapter conformance suite: prove an adapter over your own backend with one call. The new entry `@surfaces-ui/data/conformance` has `checkDataSource`, `checkOperations`, `checkForms`, `checkStateStorage`, `checkSurfaceLibrary` and `checkAgentBackend`. Each runs the library's expectations against any adapter and returns a report of passed, failed and skipped checks, each with a plain reason that says what was sent, what was expected and what came back. `checkDataSource` covers every filter operator, sorts with null order, the columns asked for, grouping and aggregates, paging, values bound and not pasted, the stream's order, counts, abort and cancel, the shape of an error, read-only and the catalog, over a standard fixture table that ships as rows, CSV and SQL for DuckDB, Postgres and Teradata (`conformanceFixtureSql`, `conformanceFixtureCsv`); what a backend cannot do is listed under `unsupported` and must then be refused in words. It imports no test runner, engine or server; `vitestConformance` and `nodeTestConformance` make one test per check, and `formatReport` and `assertConformance` serve a script. See docs/adapters.md.

Fixed, each found by the suite: `memoryDataSource` compared a date filter as text and matched nothing, returned unsorted rows for a sort on a column the rows lack (it now refuses), and answered `count` after its signal was aborted; the dev server's `fileForms` listed submissions made within the same millisecond oldest first; `loomAgent` ran a turn whose signal was already aborted.
