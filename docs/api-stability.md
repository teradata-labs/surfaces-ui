# API stability

From version 1.0, an export of a stable package is only removed or changed in a major version, after one minor version in which it is marked `@deprecated` with what to use instead. This page says which exports that covers, what counts as a break, and how the recorded API is kept. The plan it belongs to is [roadmap-1.0.md](roadmap-1.0.md).

**Before 1.0 the check only reports.** It prints what changed and never fails a build. Phase 4 of the roadmap switches CI to `pnpm check:api --strict`, which fails on a removal or a change.

## What is covered

Thirteen packages, and every entry point in each one's `exports` map that has types. A stylesheet is not covered.

| Package | Entry points |
|---|---|
| `@surfaces-ui/tokens` | `.` |
| `@surfaces-ui/icons` | `.`, `/all`, `/groups`, `/info`, `/search`, `/icons/*` (one for each icon) |
| `@surfaces-ui/components` | `.`, `/app-components`, `/brand` |
| `@surfaces-ui/data` | `.`, `/server`, `/conformance` |
| `@surfaces-ui/document` | `.` |
| `@surfaces-ui/runtime` | `.` |
| `@surfaces-ui/spec` | `.`, `/react`, `/app-components`, `/pptx`, `/docx`, `/xlsx`, `/html`, `/markdown`, `/office-chart` |
| `@surfaces-ui/chat` | `.`, `/app-components` |
| `@surfaces-ui/proto` | `.` |
| `@surfaces-ui/sql` | `.` |
| `@surfaces-ui/engine` | `.` |
| `@surfaces-ui/engine-duckdb` | `.` |
| `@surfaces-ui/engine-teradata` | `.` |

Every other package stays at 0.x and may change in any release.

## What counts as a break

| A break | Not a break |
|---|---|
| An export is removed or renamed | An export is added |
| A signature changes: a parameter, a return type, a member's type, the value of a constant | An optional prop or member is added to an interface, a type or a class |
| A required prop, member or parameter is added | An export is marked `@deprecated` |
| A type is narrowed, so that code which compiled no longer does | An entry point is added |
| An entry point is removed or renamed | A doc comment is written or changed |

The check cannot tell a widened type from a narrowed one, so it reports both as a change. A person decides which it is.

## The rule after 1.0

1. Mark the export `@deprecated` in its doc comment, and say what to use instead. Release it in a minor version.
2. Remove or change it in the next major version, not before.

Additions go out in any minor version.

## Where the API is recorded

Each entry point has a report in [`api/`](../api), named `api/<package>/<entry>.api.md`: `api/spec/react.api.md` is `@surfaces-ui/spec/react`, and `index.api.md` is the package itself. A report lists every exported name with its full signature: a function with its parameters and return type, an interface or type with its members, a component with its props, a constant with its type. A type that a signature uses and the entry point does not export is listed too, with a warning beside what uses it.

The reports are written by [API Extractor](https://api-extractor.com/) from the built `dist/*.d.ts`, so they show what a person who installs the package gets.

- **A name passed on from another package** is listed as an import from that package. Its signature is in that package's own report.
- **`export *` from another package** is one line. `@surfaces-ui/spec` passes on all of `@surfaces-ui/document` this way, and `@surfaces-ui/spec/react` all of `@surfaces-ui/runtime`; those names are in the reports of `document` and `runtime`.
- **The icons** have one file for each icon (`@surfaces-ui/icons/icons/add`). `api/icons/icons-each.api.md` lists every such entry point with what it exports, instead of one report for each.

## The commands

```bash
pnpm build
pnpm check:api            # what was added, removed and changed, for each entry point; always exits 0
pnpm check:api --strict   # the same, and exits 1 on a removal or a change
pnpm api:update           # rewrite the reports in api/
```

`pnpm check:api` prints names, then one line of totals:

```text
@surfaces-ui/sql
  REMOVED    class SqlError
  CHANGED    function blankLiterals
               - export function blankLiterals(sql: string, mysql?: boolean, hash?: boolean): string;
               + export function blankLiterals(sql: string, mysql?: boolean | string, hash?: string | boolean): string;
  ADDED      optional member CheckSpec.label

Public API: 1 added, 1 removed, 1 changed (31 entry points, 3543 exported names). A removal or a change breaks code that uses it; run `pnpm api:update` and commit the reports.
```

In CI, the `check` job runs it after the build and writes the same result to the job's summary, so a reviewer sees it without opening the logs.

## When your change alters the API

1. Run `pnpm build`, then `pnpm api:update`.
2. Commit the changed files under `api/` with your change. Their diff is the review of the API.
3. In the pull request, say why. For a removal or a change, say what a person using the old export does now.

A changed export also needs its guide kept current: [getting-started.md](getting-started.md), [agent-integration.md](agent-integration.md), [adapters.md](adapters.md) and [`llms.txt`](../llms.txt).

## Adding a package or an entry point

A new entry point of a covered package is picked up from its `exports` map: run `pnpm api:update`. A package becomes covered when it is added to `STABLE` in `scripts/api-report.mjs` and to the table above.
