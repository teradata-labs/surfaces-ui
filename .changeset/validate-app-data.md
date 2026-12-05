---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/agent": minor
"create-surfaces": patch
---

Check a generated app against the real data. `validateAppData(app, catalog, dataSource)` reports a `sourceId` that is not a source, SQL that fails (with the backend's message and position) and a column a component names that its query does not have: a filter's, a sort's, a grid's `rowKey`, a chart's fields, a `RowList` row's relative paths. Each distinct statement runs once for its column names and no row is read. A component definition takes `query` to say where its source, SQL and column names are; the analytics catalog's data components declare it. `appTool`'s `check` may return a promise, so `write_app` gives a model the wrong column in the same turn. The `create-surfaces` shell runs the check while developing.
