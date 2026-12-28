# Who uses each export of `@surfaces-ui/engine-duckdb`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 0 | 2 | 0 | 2 | 0 | 4 |
| interface | 0 | 5 | 0 | 0 | 0 | 5 |
| type | 0 | 1 | 0 | 0 | 0 | 1 |
| **All** | **0** | **8** | **0** | **2** | **0** | **10** |

## E: used nowhere (0)

None.

## D: used only inside the package (2)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `duckDbLibraryPath` | helper | `index.ts` | engine.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `secretSql` | helper | `index.ts` | engine.test.ts | has a doc comment; its file also exports 8 names of class A or B |

## C: used only by apps, scripts and other packages' tests (0)

None.

## B: used by another package (8)

6 directly: `DuckDbCatalog`, `DuckDbConnection`, `DuckDbSecretValues`, `DuckDbTable`, `createDuckDbEngine`, `isRemotePath`

2 by signature (a type that one of the names above, or a name of this class in another package, uses): `DuckDbEngineOptions`, `DuckDbTableFormat`

## A: documented (0)

None.
