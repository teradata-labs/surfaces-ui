# Who uses each export of `@surfaces-ui/runtime`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 1 | 4 | 1 | 2 | 0 | 8 |
| hook | 5 | 6 | 1 | 4 | 0 | 16 |
| function | 0 | 2 | 0 | 2 | 0 | 4 |
| const | 2 | 0 | 0 | 4 | 0 | 6 |
| class | 0 | 0 | 0 | 1 | 0 | 1 |
| interface | 22 | 5 | 4 | 2 | 0 | 33 |
| type | 5 | 2 | 0 | 0 | 0 | 7 |
| **All** | **35** | **19** | **6** | **15** | **0** | **75** |

## E: used nowhere (0)

None.

## D: used only inside the package (15)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `AppLinksContext` | const | `appLinks.ts` | app.tsx | its file also exports 2 names of class A or B |
| `ImageResolverScope` | component | `Surface.tsx` | deck.tsx, report.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 14 names of class A or B |
| `RECORD_SCOPE` | const, value in its type | `records.tsx` | Surface.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `RecordSlots` | const | `records.tsx` | Surface.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `RecordState` (by signature) | interface | `records.tsx` |  | the signature of `useRecord` uses it; has a doc comment; its file also exports 5 names of class A or B |
| `RecordToRead` (by signature) | interface | `records.tsx` |  | the signature of `useRecord` uses it; has a doc comment; its file also exports 5 names of class A or B |
| `SurfaceRuns` | const | `operations.tsx` | Surface.tsx, records.tsx | has a doc comment; its file also exports 18 names of class A or B |
| `UnsavedScope` | component | `records.tsx` | app.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 5 names of class A or B |
| `UnsavedStore` (by signature) | class | `records.tsx` |  | the signature of `UnsavedScope` uses it; has a doc comment; its file also exports 5 names of class A or B |
| `operationRunner` | helper | `operations.tsx` | operations.test.tsx | written in docs/adapters.md, docs/getting-started.md, docs/releases/0.8.0.md and 2 more; has a doc comment; its file also exports 18 names of class A or B |
| `reportPageRule` | helper | `report.tsx` | report.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `useImageResolver` | hook | `Surface.tsx` | deck.tsx, report.tsx, runtime.test.tsx | a hook: what it is for is the people who install the package; written in docs/api-stability.md, docs/getting-started.md; has a doc comment; its file also exports 14 names of class A or B |
| `useRecord` | hook | `records.tsx` | app.tsx | a hook: what it is for is the people who install the package; written in docs/releases/0.8.0.md, llms.txt; has a doc comment; its file also exports 5 names of class A or B |
| `useUnsavedGuard` | hook | `records.tsx` | app.tsx | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 5 names of class A or B |
| `useUnsavedStore` | hook | `records.tsx` | app.tsx | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 5 names of class A or B |

## C: used only by apps, scripts and other packages' tests (6)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `OperationRunner` (by signature) | interface | `operations.tsx` | the signature of `OperationRuns` | the signature of `OperationRuns` uses it; its file also exports 18 names of class A or B |
| `OperationRunnerOptions` (by signature) | interface | `operations.tsx` | the signature of `UseOperationRunsOptions` | the signature of `UseOperationRunsOptions` uses it; its file also exports 18 names of class A or B |
| `OperationRuns` (by signature) | interface | `operations.tsx` | the signature of `useOperationRuns` | the signature of `useOperationRuns` uses it; its file also exports 18 names of class A or B |
| `OperationScope` | component | `operations.tsx` | apps/playground/src/demoOperations.tsx, spec/src/react/records.test.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 18 names of class A or B |
| `UseOperationRunsOptions` (by signature) | interface | `operations.tsx` | the signature of `useOperationRuns` | the signature of `useOperationRuns` uses it; its file also exports 18 names of class A or B |
| `useOperationRuns` | hook | `operations.tsx` | apps/playground/src/demoOperations.tsx | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 18 names of class A or B |

## B: used by another package (19)

18 directly: `CanvasView`, `CanvasViewProps`, `DeckFreeSlideProps`, `DeckMediaProps`, `DeckView`, `DeckViewProps`, `ReportTextProps`, `ReportView`, `ReportViewProps`, `SurfaceView`, `skippedByReason`, `surfaceSnapshot`, `useInputCheck`, `useOperationDefinition`, `useRecordSlot`, `useRefreshedAt`, `useRequiredInputs`, `useUnsavedChanges`

1 by signature (a type that one of the names above, or a name of this class in another package, uses): `DeckField`

## A: documented (35)

15 directly: `AppNavProps`, `AppView`, `AppViewProps`, `ComponentRenderer`, `RUN_RISK`, `RUN_STATUS`, `RunAnswer`, `RunApproval`, `RunOperations`, `ThemeScopeProps`, `useAppLinks`, `useHashLocation`, `useRunFieldError`, `useRunState`, `useSurfaces`

20 by signature (a type that one of the names above, or a name of this class in another package, uses): `ActionFollowUp`, `AppLinks`, `ImageResolver`, `ImageScopeProps`, `LeaveRequest`, `ReadRecord`, `RecordRequest`, `RenderProps`, `RunDefinition`, `RunJson`, `RunJsonObject`, `RunReceipt`, `RunRequest`, `RunResponse`, `RunState`, `SurfaceNote`, `SurfaceProblem`, `SurfaceViewProps`, `UnsavedChange`, `UseSurfaces`
