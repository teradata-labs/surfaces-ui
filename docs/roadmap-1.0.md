# The road to 1.0

What version 1.0 of Surfaces UI promises, and what has to be true before it is tagged. Decided on 27 December 2026. What is built today is in [status.md](status.md); the full design is in [plan.md](plan.md).

## What 1.0 promises

1. **A stable API for the core and for Teradata.** An export of a package in the table below is only removed or changed in a major version, after one minor version in which it is marked deprecated. A check in CI enforces it.
2. **What we say works has been run.** Every claim in [status.md](status.md) has a dated run behind it or says "not verified".
3. **A release cannot go out broken.** Nothing merges to `main` with a failing check.

| At 1.0 | Packages |
|---|---|
| Stable | `tokens`, `icons`, `components`, `data`, `document`, `runtime`, `spec`, `chat`, the contracts (`proto`), `sql`, `engine`, `engine-duckdb`, `engine-teradata` |
| Still 0.x, released beside it | Every other package: the other engines and data sources, the Connect client and dev server, discovery, pipelines and dbt, the agent backends, state, trace and devtools, MCP delivery, `page`, `next`, `create-surfaces`, the plugins |

A package still at 0.x may change in any release, as all of them do today.

## What waits until after 1.0

These parts of the plan are not built and are not needed for 1.0: standalone app builds, embeds, static snapshots, and reference backends for alerts, lineage and streaming. They are added in a 1.x release; none needs a breaking change.

## The phases

| Phase | What happens | Done when |
|---|---|---|
| 1. Gate `main` | CI is required before a merge. Every open code-scanning alert is fixed or dismissed with a reason. A security policy and dependency alerts are in place. The page script has room under its size budget. | No high alert is open without a decision, and a failing check blocks a merge. |
| 2. Make the docs true | [status.md](status.md) is brought up to date. Release pages that name versions npm does not have are corrected. | Every claim in status has a dated run or says "not verified". |
| 3. Freeze the API | The exports of the stable packages are recorded, and a CI check fails when one is removed or changed. The last breaking cleanups are made first. | A deliberate break fails the check. |
| 4. Prove it on real systems | See the next section. | Each check has a dated result in this repository. |
| 5. Release candidates | `1.0.0-rc.1` is published. One person outside the project follows [getting-started.md](getting-started.md) with no help. What they hit is fixed, with another candidate if needed. | An outside user finishes without help. |
| 6. Tag 1.0 | The release notes say what is stable, what is 0.x and what comes later. | Published, and the release page matches npm. |

The API check of phase 3 only reports until phase 4 is through, then it fails the build. A change that Teradata or a real Office program shows is needed can then still be made without a deprecation cycle.

## The recorded API of phase 3

The exports of the thirteen stable packages are recorded in [`api/`](../api), one report for each of their 31 entry points, about 3,750 names with their signatures. `pnpm check:api` compares the built packages with those reports and prints what was added, removed and changed; CI runs it in the `check` job and writes the result to the job's summary. It reports and does not fail. Phase 4 switches CI to `pnpm check:api --strict`, which fails on a removal or a change and never on an addition.

What counts as a break, the rule after 1.0 and how to update the reports are in [api-stability.md](api-stability.md). The breaking cleanups proposed before the freeze are listed in [plans/api-cleanups-before-1.0.md](plans/api-cleanups-before-1.0.md); the duplicate names and the inherited exports are done, the unused exports are done for seven packages, the rest are not.

## The real-system checks of phase 4

| Check | What it needs |
|---|---|
| The adapter conformance suite against a real Teradata, on a schedule | A Teradata system and credentials CI can use |
| PowerPoint, Word and Excel files opened in the real programs, on a Mac and on Windows | Someone with Office on each |
| The documents plugin used from start to finish in a Claude artifact, with a table read through a connector | Claude with the plugin installed and a connector |
| An outside user on a release candidate (phase 5) | One person who has not used the library |

## Progress

| Phase | State |
|---|---|
| 1. Gate `main` | Done 27 December 2026: four checks (`check`, `browser`, `nextjs`, `CodeQL`) are required before a merge and nobody can bypass them, no code-scanning alert is open (25 were closed that day), a security policy and dependency alerts are in place with no alert open, and the page script is 449 KB against a budget of 480 KB. The unit tests also run on a Mac; that job is not required yet |
| 2. Make the docs true | Done 27 December 2026: [status.md](status.md) was checked against the code, npm and GitHub, opens with a table of what is automated, run by hand and never run, and says "not verified" of each hand run that has no dated record. The release pages for 0.1.0, 0.10.0 and 0.12.0, the releases index and `CHANGELOG.md` say those versions never reached npm. The undated runs (Teradata, the databases behind MCP servers, dbt among them) still have no dated result; Teradata gets one in phase 4 |
| 3. Freeze the API | Started 28 December 2026: the exports of the stable packages are recorded in `api/`, and `pnpm check:api` reports every addition, removal and change in CI without failing. A removed export and a changed parameter each failed `pnpm check:api --strict` that day; an added export and an added optional prop passed. The first cleanup is made: a name means one thing across the stable packages (ten names renamed or declared once, nineteen left with a reason, and `pnpm check:api` reports a new one; [api-stability.md](api-stability.md)). So is the second: a stable package's exports are chosen, not inherited (`spec` passes on `document` and `runtime` by a list of names that a test holds to their exports, and two exports with a second home by accident lost it; the five views that `runtime` and `spec/react` both name are still to be decided). The third is started: a stable package exports only what someone outside it uses (`tokens`, `sql`, `engine-duckdb`, `engine-teradata`, `data`, `document` and `runtime` stopped exporting 102 names that only they used, and what they kept on purpose has its reason in [api-stability.md](api-stability.md); `components`, `spec` and `chat` are still to do). Left: decide the other cleanups in [plans/api-cleanups-before-1.0.md](plans/api-cleanups-before-1.0.md) and make the ones chosen, then switch CI to `--strict` (in phase 4) |
| 4 to 6 | Not started |
