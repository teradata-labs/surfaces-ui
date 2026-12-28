# Who uses each export of `@surfaces-ui/engine-teradata`

Written 28 December 2026 by `scripts/api-usage.mjs`. This package has been through the clean-up: a name of class D or E below was kept on purpose, and what was removed and why each of these stays is in [api-stability.md](../../api-stability.md#no-longer-exported-in-0150). How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 0 | 4 | 0 | 3 | 0 | 7 |
| const | 0 | 0 | 0 | 0 | 1 | 1 |
| interface | 0 | 9 | 0 | 0 | 0 | 9 |
| type | 0 | 3 | 0 | 0 | 0 | 3 |
| **All** | **0** | **16** | **0** | **3** | **1** | **20** |

## E: used nowhere (1)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `envTeradataSecret` | const | `query-service.ts` | written in docs/api-stability.md; has a doc comment; its file also exports 3 names of class A or B |

## D: used only inside the package (3)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `queryServiceClient` | helper | `query-service.ts` | index.ts, query-service.test.ts | written in docs/api-stability.md; has a doc comment; its file also exports 3 names of class A or B |
| `sessionStatements` | helper | `client.ts` | driver.ts, engine.test.ts, query-service.ts | written in docs/api-stability.md; has a doc comment; its file also exports 4 names of class A or B |
| `teradataError` | helper | `errors.ts` | driver.ts, engine.test.ts, query-service.ts | written in docs/api-stability.md; has a doc comment |

## C: used only by apps, scripts and other packages' tests (0)

None.

## B: used by another package (16)

6 directly: `DriverConnection`, `TeradataClient`, `arrowResult`, `columnType`, `createTeradataEngine`, `driverClient`

10 by signature (a type that one of the names above, or a name of this class in another package, uses): `ColumnType`, `DriverCursor`, `Family`, `QueryServiceOptions`, `ResolveTeradataSecret`, `SessionSettings`, `TeradataColumn`, `TeradataEngineOptions`, `TeradataResult`, `TeradataSecretValues`

## A: documented (0)

None.
