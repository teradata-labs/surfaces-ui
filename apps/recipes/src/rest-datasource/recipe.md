# A DataSource over a REST API, proved by the conformance suite

Your team has a REST API with a few query parameters and JSON replies, and no SQL. This recipe puts a `DataSource` over one, and proves it with the conformance suite: one call that runs the library's expectations and names what is wrong.

The adapter here was written by an agent that was given [the adapters guide](../adapters.md), what that page says to read, and the suite, and nothing else. It passed on its first run of the suite: 59 checks passed, none failed, and 8 were skipped because this API cannot group or explain. How that went, and a second run with less to read, is in [the conformance evidence](../plans/evidence/conformance/README.md).

## The API

A made-up stock list, of the kind a team already has. It knows nothing of Surfaces UI. Its comment is its documentation:

{{file: stockApi.ts}}

## The adapter

Writing it is mostly a mapping. Each part of a `ViewQuery` becomes one of the API's own parameters, and the API does the work:

| `ViewQuery` | The API |
|---|---|
| `filters` | one `where` each; `BETWEEN` is `gte` and `lte`, and `NOT_IN` is `notnull` and one `ne` for each value, since the API has neither |
| `sorts` | `sort=field:asc:nulls_last,...` |
| `columns` | `fields` |
| `page` | `limit` and `offset` |
| `count` | the reply's `total`, asked for with `limit=0` |
| a `COUNT` with no grouping | `total` again |
| `group_by`, other aggregates, buckets, samples, cursors, `explain`, time travel | refused, with an error that says the API cannot |

Three things are not mapping:

- **The base query.** The API runs no SQL, so the adapter answers `SELECT * FROM <resource>` and refuses anything else. That is also what makes it read-only.
- **The reply is JSON and components read Arrow.** The adapter asks the API for its schema, builds an Arrow table with a type for each field (so a result with no rows still has its columns), and frames it with `encodeTable` as a header, batches and a footer.
- **What the API cannot do is refused, never finished in the browser.** There is no line here that filters, sorts or trims rows.

{{file: restDataSource.ts}}

## Prove it

The API holds the standard fixture, `conformanceRows`. What the API cannot do is listed under `unsupported`: each is still tried, and passes as a skip only because the adapter refuses it in words.

{{file: conformance.test.ts}}

Run it and each check is a test:

```
 ✓ filter.between: BETWEEN keeps rows from the first value to the second, both included
 ✓ bind.probes: A value that looks like SQL is compared as text
 ✓ page.walk: Pages cover every row once
 ↓ group.count: Grouping gives one row per value, null included, with COUNT of rows and of non-null values
```

A runner shows a skipped test without its reason. To read the reasons, print the report: `console.log(formatReport(report))` in a script, or write it to a file as the test above does when `SURFACES_CONFORMANCE_OUT` names one.

The suite asks for sums beside its counts, so it never reaches the one summary this API can give. The recipe's own test covers that, and that the requests sent are the ones the table above says:

{{file: restDataSource.test.ts}}

It has not been run against a real HTTP server: the API here is a function standing in for the network.
