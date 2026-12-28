# Who uses each export of `@surfaces-ui/engine-teradata`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 0 | 4 | 0 | 8 | 0 | 12 |
| const | 0 | 0 | 0 | 0 | 2 | 2 |
| interface | 0 | 9 | 0 | 1 | 0 | 10 |
| type | 0 | 3 | 0 | 0 | 0 | 3 |
| **All** | **0** | **16** | **0** | **9** | **2** | **27** |

## E: used nowhere (2)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `APPLICATION_NAME` | const, value in its type | `client.ts` | its file also exports 4 names of class A or B |
| `envTeradataSecret` | const | `query-service.ts` | has a doc comment; its file also exports 3 names of class A or B |

## D: used only inside the package (9)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `DictionaryColumn` (by signature) | interface | `types.ts` |  | the signature of `nativeType` uses it; its file also exports 3 names of class A or B |
| `applicationName` | helper | `client.ts` | query-service.ts | its file also exports 4 names of class A or B |
| `nativeType` | helper | `types.ts` | engine.test.ts, index.ts | written in docs/recipes/claude-chat.md, docs/recipes/own-datasource.md, docs/recipes/rest-datasource.md; has a doc comment; its file also exports 3 names of class A or B |
| `parseReply` | helper | `query-service.ts` | query-service.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `queryServiceClient` | helper | `query-service.ts` | index.ts, query-service.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `quoteName` | helper | `client.ts` | index.ts | has a doc comment; its file also exports 4 names of class A or B |
| `scrub` | helper | `errors.ts` | query-service.ts | has a doc comment |
| `sessionStatements` | helper | `client.ts` | driver.ts, engine.test.ts, query-service.ts | has a doc comment; its file also exports 4 names of class A or B |
| `teradataError` | helper | `errors.ts` | driver.ts, engine.test.ts, query-service.ts | has a doc comment |

## C: used only by apps, scripts and other packages' tests (0)

None.

## B: used by another package (16)

6 directly: `DriverConnection`, `TeradataClient`, `arrowResult`, `columnType`, `createTeradataEngine`, `driverClient`

10 by signature (a type that one of the names above, or a name of this class in another package, uses): `ColumnType`, `DriverCursor`, `Family`, `QueryServiceOptions`, `ResolveTeradataSecret`, `SessionSettings`, `TeradataColumn`, `TeradataEngineOptions`, `TeradataResult`, `TeradataSecretValues`

## A: documented (0)

None.
