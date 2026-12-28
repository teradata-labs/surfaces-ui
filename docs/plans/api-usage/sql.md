# Who uses each export of `@surfaces-ui/sql`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 0 | 11 | 1 | 3 | 0 | 15 |
| class | 0 | 1 | 0 | 0 | 0 | 1 |
| interface | 0 | 3 | 0 | 0 | 0 | 3 |
| type | 0 | 2 | 0 | 0 | 0 | 2 |
| **All** | **0** | **17** | **1** | **3** | **0** | **21** |

## E: used nowhere (0)

None.

## D: used only inside the package (3)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `guardText` | helper | `guard.ts` | guard.test.ts, rewrite.test.ts, rewrite.ts | has a doc comment; its file also exports 2 names of class A or B |
| `mysqlNames` | helper | `guard.ts` | rewrite.test.ts, rewrite.ts | has a doc comment; its file also exports 2 names of class A or B |
| `numberPlaceholders` | helper | `rewrite.ts` | checks.ts, rewrite.test.ts | has a doc comment; its file also exports 10 names of class A or B |

## C: used only by apps, scripts and other packages' tests (1)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `parses` | helper | `rewrite.ts` | page/src/connector.test.ts | has a doc comment; its file also exports 10 names of class A or B |

## B: used by another package (17)

12 directly: `SqlError`, `assertReadOnly`, `blankLiterals`, `checkQuery`, `columnsQuery`, `countQuery`, `hasViewState`, `initSql`, `isPlainScan`, `rewriteQuery`, `trimStatement`, `withoutMissingFilters`

5 by signature (a type that one of the names above, or a name of this class in another package, uses): `CheckQuery`, `CheckSpec`, `Param`, `Rewritten`, `SqlErrorCode`

## A: documented (0)

None.
