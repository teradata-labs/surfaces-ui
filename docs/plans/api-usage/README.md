# Who uses each export of the stable packages

Written 28 December 2026 by `node scripts/api-usage.mjs`, from the recorded API in [`api/`](../../../api) and the source. A proposal input for item 6 of [api-cleanups-before-1.0.md](../api-cleanups-before-1.0.md): `tokens`, `sql`, `engine-duckdb`, `engine-teradata`, `data`, `document`, `runtime` have been through it ([what was removed](../../api-stability.md#no-longer-exported-in-0150)), nothing has been removed from the others, and a name with no use here may still be meant for the people who install the package. The same data is in [usage.json](usage.json).

The 31 entry points record 3617 names. 396 of them are another package's names passed on, and 271 are a second home of a name in its own package; that leaves **2950 declared names**, each counted once at the package and entry point that declare it. 754 of them are types whose class comes from a signature that uses them.

## The result

| Class | What it means |
|---|---|
| A | Documented: imported in a guide, a published recipe, the `create-surfaces` template or a plugin; or a catalog component, a contract, an icon, a theme name the styling guides give |
| B | Imported by another package, outside its tests |
| C | Imported only by an app, a script or another package's tests |
| D | Imported only by other files of its own package, its tests among them |
| E | Imported by nothing |

| Package | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| [`tokens`](tokens.md) | 34 | 24 | 4 | 13 | 3 | 78 |
| [`icons`](icons.md) | 203 | 1 | 8 | 0 | 0 | 212 |
| [`components`](components.md) | 435 | 66 | 34 | 335 | 101 | 971 |
| [`data`](data.md) | 79 | 80 | 30 | 11 | 2 | 202 |
| [`document`](document.md) | 97 | 147 | 26 | 24 | 13 | 307 |
| [`runtime`](runtime.md) | 35 | 19 | 6 | 11 | 0 | 71 |
| [`spec`](spec.md) | 42 | 40 | 29 | 113 | 19 | 243 |
| [`chat`](chat.md) | 67 | 0 | 16 | 66 | 20 | 169 |
| [`proto`](proto.md) | 638 | 0 | 0 | 0 | 0 | 638 |
| [`sql`](sql.md) | 0 | 17 | 1 | 1 | 0 | 19 |
| [`engine`](engine.md) | 0 | 11 | 0 | 0 | 0 | 11 |
| [`engine-duckdb`](engine-duckdb.md) | 0 | 8 | 0 | 1 | 0 | 9 |
| [`engine-teradata`](engine-teradata.md) | 0 | 16 | 0 | 3 | 1 | 20 |
| **All** | **1630** | **429** | **154** | **578** | **159** | **2950** |

| Kind, all packages | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 142 | 16 | 11 | 41 | 9 | 219 |
| hook | 8 | 15 | 4 | 18 | 5 | 50 |
| function | 55 | 223 | 75 | 347 | 43 | 743 |
| const | 568 | 35 | 28 | 65 | 95 | 791 |
| class | 3 | 8 | 0 | 2 | 0 | 13 |
| enum | 41 | 0 | 0 | 0 | 0 | 41 |
| interface | 427 | 104 | 28 | 91 | 6 | 656 |
| type | 386 | 28 | 8 | 14 | 1 | 437 |
| **All** | **1630** | **429** | **154** | **578** | **159** | **2950** |

Of the 742 lower-case functions that are not hooks, 389 are class D or E, and 14 of those have no doc comment: nearly every helper has one, so a doc comment does not tell a public name from an internal one here. 112 constants carry their value in their type (a literal, or a tuple or object of literals), 62 of them class D or E.

## What each rule would remove

Strict keeps A and B. Middle also keeps C. Lenient removes only E. A type that a kept name's signature uses is kept with it under every rule, since it already has that name's class.

| Package | Names | Strict removes | Middle removes | Lenient removes |
|---|---:|---:|---:|---:|
| `tokens` | 78 | 20 | 16 | 3 |
| `icons` | 212 | 8 | 0 | 0 |
| `components` | 971 | 470 | 436 | 101 |
| `data` | 202 | 43 | 13 | 2 |
| `document` | 307 | 63 | 37 | 13 |
| `runtime` | 71 | 17 | 11 | 0 |
| `spec` | 243 | 161 | 132 | 19 |
| `chat` | 169 | 102 | 86 | 20 |
| `proto` | 638 | 0 | 0 | 0 |
| `sql` | 19 | 2 | 1 | 0 |
| `engine` | 11 | 0 | 0 | 0 |
| `engine-duckdb` | 9 | 1 | 1 | 0 |
| `engine-teradata` | 20 | 4 | 4 | 1 |
| **All** | **2950** | **891** | **737** | **159** |

## Each package, by kind

### `tokens`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 7 | 12 | 1 | 10 | 0 | 30 |
| const | 9 | 8 | 2 | 2 | 3 | 24 |
| interface | 9 | 4 | 0 | 1 | 0 | 14 |
| type | 9 | 0 | 1 | 0 | 0 | 10 |
| **All** | **34** | **24** | **4** | **13** | **3** | **78** |

### `icons`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 1 | 0 | 0 | 0 | 0 | 1 |
| function | 1 | 0 | 1 | 0 | 0 | 2 |
| const | 196 | 1 | 4 | 0 | 0 | 201 |
| interface | 2 | 0 | 2 | 0 | 0 | 4 |
| type | 3 | 0 | 1 | 0 | 0 | 4 |
| **All** | **203** | **1** | **8** | **0** | **0** | **212** |

### `components`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 128 | 9 | 7 | 12 | 1 | 157 |
| hook | 2 | 9 | 3 | 6 | 5 | 25 |
| function | 2 | 26 | 11 | 227 | 22 | 288 |
| const | 5 | 3 | 4 | 37 | 69 | 118 |
| interface | 231 | 18 | 8 | 45 | 3 | 305 |
| type | 67 | 1 | 1 | 8 | 1 | 78 |
| **All** | **435** | **66** | **34** | **335** | **101** | **971** |

### `data`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 22 | 60 | 16 | 8 | 0 | 106 |
| const | 3 | 1 | 5 | 1 | 2 | 12 |
| class | 3 | 5 | 0 | 1 | 0 | 9 |
| interface | 46 | 9 | 7 | 1 | 0 | 63 |
| type | 5 | 5 | 2 | 0 | 0 | 12 |
| **All** | **79** | **80** | **30** | **11** | **2** | **202** |

### `document`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 14 | 92 | 20 | 19 | 5 | 150 |
| const | 12 | 14 | 2 | 3 | 8 | 39 |
| class | 0 | 1 | 0 | 0 | 0 | 1 |
| interface | 52 | 28 | 3 | 2 | 0 | 85 |
| type | 19 | 12 | 1 | 0 | 0 | 32 |
| **All** | **97** | **147** | **26** | **24** | **13** | **307** |

### `runtime`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 1 | 4 | 1 | 2 | 0 | 8 |
| hook | 5 | 6 | 1 | 4 | 0 | 16 |
| function | 0 | 2 | 0 | 1 | 0 | 3 |
| const | 2 | 0 | 0 | 1 | 0 | 3 |
| class | 0 | 0 | 0 | 1 | 0 | 1 |
| interface | 22 | 5 | 4 | 2 | 0 | 33 |
| type | 5 | 2 | 0 | 0 | 0 | 7 |
| **All** | **35** | **19** | **6** | **11** | **0** | **71** |

### `spec`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 8 | 3 | 0 | 13 | 1 | 25 |
| hook | 1 | 0 | 0 | 4 | 0 | 5 |
| function | 4 | 13 | 18 | 51 | 10 | 96 |
| const | 7 | 8 | 9 | 18 | 8 | 50 |
| interface | 16 | 15 | 1 | 23 | 0 | 55 |
| type | 6 | 1 | 1 | 4 | 0 | 12 |
| **All** | **42** | **40** | **29** | **113** | **19** | **243** |

### `chat`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 4 | 0 | 3 | 14 | 7 | 28 |
| hook | 0 | 0 | 0 | 4 | 0 | 4 |
| function | 5 | 0 | 7 | 26 | 6 | 44 |
| const | 1 | 0 | 2 | 3 | 4 | 10 |
| interface | 49 | 0 | 3 | 17 | 3 | 72 |
| type | 8 | 0 | 1 | 2 | 0 | 11 |
| **All** | **67** | **0** | **16** | **66** | **20** | **169** |

### `proto`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| const | 333 | 0 | 0 | 0 | 0 | 333 |
| enum | 41 | 0 | 0 | 0 | 0 | 41 |
| type | 264 | 0 | 0 | 0 | 0 | 264 |
| **All** | **638** | **0** | **0** | **0** | **0** | **638** |

### `sql`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 0 | 11 | 1 | 1 | 0 | 13 |
| class | 0 | 1 | 0 | 0 | 0 | 1 |
| interface | 0 | 3 | 0 | 0 | 0 | 3 |
| type | 0 | 2 | 0 | 0 | 0 | 2 |
| **All** | **0** | **17** | **1** | **1** | **0** | **19** |

### `engine`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 0 | 1 | 0 | 0 | 0 | 1 |
| class | 0 | 1 | 0 | 0 | 0 | 1 |
| interface | 0 | 8 | 0 | 0 | 0 | 8 |
| type | 0 | 1 | 0 | 0 | 0 | 1 |
| **All** | **0** | **11** | **0** | **0** | **0** | **11** |

### `engine-duckdb`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 0 | 2 | 0 | 1 | 0 | 3 |
| interface | 0 | 5 | 0 | 0 | 0 | 5 |
| type | 0 | 1 | 0 | 0 | 0 | 1 |
| **All** | **0** | **8** | **0** | **1** | **0** | **9** |

### `engine-teradata`

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 0 | 4 | 0 | 3 | 0 | 7 |
| const | 0 | 0 | 0 | 0 | 1 | 1 |
| interface | 0 | 9 | 0 | 0 | 0 | 9 |
| type | 0 | 3 | 0 | 0 | 0 | 3 |
| **All** | **0** | **16** | **0** | **3** | **1** | **20** |

## Each entry point

A name is counted at the first entry point that exports it, the package's index before any other. An entry point with no row holds only names that the index has too.

| Entry point | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| `@surfaces-ui/tokens` | 34 | 24 | 4 | 13 | 3 | 78 |
| `@surfaces-ui/icons` | 202 | 1 | 1 | 0 | 0 | 204 |
| `@surfaces-ui/icons/all` | 1 | 0 | 0 | 0 | 0 | 1 |
| `@surfaces-ui/icons/groups` | 0 | 0 | 2 | 0 | 0 | 2 |
| `@surfaces-ui/icons/info` | 0 | 0 | 2 | 0 | 0 | 2 |
| `@surfaces-ui/icons/search` | 0 | 0 | 3 | 0 | 0 | 3 |
| `@surfaces-ui/components` | 432 | 66 | 34 | 334 | 101 | 967 |
| `@surfaces-ui/components/brand` | 3 | 0 | 0 | 1 | 0 | 4 |
| `@surfaces-ui/data` | 49 | 79 | 18 | 6 | 1 | 153 |
| `@surfaces-ui/data/conformance` | 25 | 0 | 12 | 5 | 1 | 43 |
| `@surfaces-ui/data/server` | 5 | 1 | 0 | 0 | 0 | 6 |
| `@surfaces-ui/document` | 97 | 147 | 26 | 24 | 13 | 307 |
| `@surfaces-ui/runtime` | 35 | 19 | 6 | 11 | 0 | 71 |
| `@surfaces-ui/spec` | 7 | 7 | 23 | 44 | 5 | 86 |
| `@surfaces-ui/spec/app-components` | 0 | 0 | 1 | 0 | 3 | 4 |
| `@surfaces-ui/spec/docx` | 0 | 4 | 0 | 0 | 0 | 4 |
| `@surfaces-ui/spec/html` | 0 | 4 | 0 | 1 | 1 | 6 |
| `@surfaces-ui/spec/markdown` | 0 | 4 | 0 | 0 | 0 | 4 |
| `@surfaces-ui/spec/office-chart` | 0 | 0 | 0 | 8 | 2 | 10 |
| `@surfaces-ui/spec/pptx` | 6 | 5 | 2 | 5 | 1 | 19 |
| `@surfaces-ui/spec/react` | 29 | 10 | 3 | 53 | 6 | 101 |
| `@surfaces-ui/spec/xlsx` | 0 | 6 | 0 | 2 | 1 | 9 |
| `@surfaces-ui/chat` | 67 | 0 | 16 | 66 | 20 | 169 |
| `@surfaces-ui/proto` | 638 | 0 | 0 | 0 | 0 | 638 |
| `@surfaces-ui/sql` | 0 | 17 | 1 | 1 | 0 | 19 |
| `@surfaces-ui/engine` | 0 | 11 | 0 | 0 | 0 | 11 |
| `@surfaces-ui/engine-duckdb` | 0 | 8 | 0 | 1 | 0 | 9 |
| `@surfaces-ui/engine-teradata` | 0 | 16 | 0 | 3 | 1 | 20 |
| **All** | **1630** | **429** | **154** | **578** | **159** | **2950** |

## `components`, by folder

The names of class D and E in each folder of `packages/components/src`, and how many of them are lower-case helper functions.

| Folder | Names | D | E | D and E helpers | Share D or E |
|---|---:|---:|---:|---:|---:|
| `(top level)` | 60 | 1 | 52 | 0 | 88% |
| `alert` | 13 | 3 | 1 | 3 | 31% |
| `analysis` | 12 | 7 | 0 | 5 | 58% |
| `brand` | 4 | 1 | 0 | 0 | 25% |
| `chart` | 64 | 41 | 1 | 32 | 66% |
| `controls` | 125 | 34 | 3 | 27 | 30% |
| `data` | 38 | 23 | 2 | 14 | 66% |
| `discovery` | 31 | 7 | 3 | 3 | 32% |
| `editor` | 23 | 3 | 0 | 2 | 13% |
| `explore` | 85 | 46 | 8 | 42 | 64% |
| `feedback` | 2 | 0 | 0 | 0 | 0% |
| `files` | 14 | 6 | 1 | 7 | 50% |
| `filter` | 17 | 2 | 4 | 2 | 35% |
| `form` | 10 | 0 | 1 | 0 | 10% |
| `graph` | 12 | 7 | 1 | 5 | 67% |
| `grid` | 14 | 6 | 0 | 6 | 43% |
| `history` | 14 | 6 | 0 | 5 | 43% |
| `lineage` | 17 | 4 | 1 | 2 | 29% |
| `loading` | 10 | 1 | 0 | 0 | 10% |
| `locale` | 12 | 6 | 0 | 6 | 50% |
| `map` | 12 | 6 | 1 | 5 | 58% |
| `menu` | 4 | 1 | 0 | 1 | 25% |
| `metric` | 9 | 5 | 0 | 1 | 56% |
| `model` | 22 | 12 | 2 | 11 | 64% |
| `panzoom` | 20 | 20 | 0 | 7 | 100% |
| `pipeline` | 61 | 17 | 3 | 15 | 33% |
| `pivot` | 7 | 1 | 2 | 2 | 43% |
| `plan` | 4 | 2 | 0 | 1 | 50% |
| `profile` | 36 | 25 | 1 | 16 | 72% |
| `record` | 15 | 7 | 1 | 5 | 53% |
| `result` | 5 | 0 | 0 | 0 | 0% |
| `review` | 38 | 3 | 3 | 1 | 16% |
| `rows` | 5 | 1 | 1 | 0 | 40% |
| `schema` | 19 | 5 | 0 | 3 | 26% |
| `site` | 40 | 2 | 1 | 1 | 8% |
| `source` | 14 | 2 | 2 | 2 | 29% |
| `table` | 18 | 3 | 2 | 3 | 28% |
| `text` | 20 | 5 | 0 | 4 | 25% |
| `theme` | 10 | 1 | 1 | 1 | 20% |
| `workspace` | 35 | 13 | 3 | 8 | 46% |

## How the classes were decided

1. **The names** are the exports in `api/<package>/<entry>.api.md`, read with the parser of `scripts/api-report.mjs`. A name that two entry points of a package export is counted once, at the package's index if it is there. A name passed on from another package is counted where it is declared and listed on the passing package's page.
2. **The uses** come from parsing every tracked `.ts`, `.tsx`, `.js` and `.mjs` file, and every TypeScript or JavaScript code block of the hand-written pages, with the TypeScript parser. Each `import { a as b }`, `import type`, `ns.a` after `import * as ns`, `const { a } = await import()` and `import("x").a` is followed through the files that pass it on (`export { a } from`, `export *`, the entry points of a package's `exports` map) to the file that declares the name. A file that only passes a name on does not use it. No use is found by searching for a name as text; the only matches by name are the ones step 4 lists.
3. **Who is asking decides the class.** A: a page under `docs/` (but not `docs/plans`), the root `README.md`, `llms.txt`, a package's `README.md`, the template of `create-surfaces`, anything under `plugins/`. An import counts in a code block or as a whole statement between backticks; on the generated pages of `docs/catalog` and `docs/components` so does their fixed wording, "`siteMarkup` from `@surfaces-ui/spec/react`". `docs/recipes` counts, since it is the recipes' source as people copy it; the rest of `apps/recipes` is class C. B: a file of another package that is not a test, or a package outside the stable thirteen that passes the name on by name (`export { a } from`), since it has made the name part of its own API. C: an app, a script, another package's test (a script that imports a built package, `../packages/spec/dist/index.js`, uses the source it was built from). The code kept as evidence under `docs/plans` is not counted. D: another file of the same package. A use by the declaring file itself counts for nothing.
4. **Also A, by what they are:** every name of `proto`; every icon (`packages/icons/src/icons` and `named.ts`); a component or function whose name is a component or function of a generated catalog (`docs/catalog/**/catalog.json`) or has a page in `docs/components`; a name of `tokens` that `docs/styling.md` or `docs/looks.md` writes as code.
5. **Types follow the names that need them.** For each recorded signature, the types it names are read with the parser (type references, `extends`, `typeof`). A type, interface, enum or class reached from the signature of a class A name becomes A (by signature), through as many steps as it takes and through types that are used but not exported; then the same for B, C and D. So a props type has at least the class of its component, and a rule that keeps a name keeps what a person needs to call it.
6. **Beside each name:** its kind (a capitalised function that returns JSX is a component, `useX` a hook, a constant of function type a function), the file that declares it, whether the declaration has a `/** */` comment, whether it is a lower-case function that is not a hook ("helper"), and for a constant whether its value is written in its type.

## Checked by hand

Two samples of 30 names, six of each class, drawn at random outside `proto` and the icons, were each compared with a word search of the repository (`git grep -w`). All 60 had the class the search gives by the rules above. A second check compared every class D and E name with a word search outside its package, and found three kinds of use that were being missed, each since fixed: a script that imports a built package by path (`scripts/generate-docs.mjs`), a package outside the stable thirteen that passes a name on (`page`, `agent`, `next`, `state`), and the generated catalog pages' wording for `siteMarkup`. Nine names changed class. The other hits of that search were words that are not the export: a local variable, a property, a string, a type of the same name declared elsewhere.

## Blind spots

- **The users of a library are not in this repository.** "Used nowhere here" is weak evidence about a component or a hook and stronger evidence about a lower-case helper with no doc comment. The pages give, for each D and E name, what suggests it is meant as public.
- **A name written in a guide without an import** (a JSX example, a sentence) does not make class A. Each D and E name says where a hand-written page writes it as code ("written in"); that match is by word and can be a different thing with the same name.
- **Catalog components are matched by name.** A catalog entry such as `Text` is class A wherever a component of that name is exported, and a component the catalog draws under another name is not found this way.
- **Whole-module uses.** `import * as x` passed on as a value, `React.lazy(() => import())` and `vi.importActual` use a module without naming what they take. They are not counted; a D or E name whose file is used this way says so.
- **Class members and object properties are not followed.** A method reached through an instance, or a function reached as a property of an exported object, is a use of the class or the object only.
- **Uses by the declaring file do not count,** so a type that only its own file's exported functions use is E unless a signature lifts it.
- **Type positions that are inferred.** A value typed by inference from a call (`const x = make()`) uses the return type without importing it; only the signature rule sees that, and only for recorded signatures.
- **Strings are not code.** A component named in a JSON document, a template string or generated source (the code that `appComponentCode` writes) is not a use.
- **The reports must be current.** The names come from `api/`, the uses from the source; if `pnpm api:update` has not been run since an export changed, the two disagree. Every recorded name was found in the source.
