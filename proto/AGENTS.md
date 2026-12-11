# `proto`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `proto/surfaces/v1/*.proto` | The contracts: `QueryService`, `CatalogService`, `SourceService`, `ViewService`, `DiscoveryService`, `ContextService`, `AgentService`, `PipelineService`, `IngestService`, `ModelService`, `SemanticService`, `FormService`, `OperationService`, `SceneBake` (an animated scene for an offline renderer, written by Diorama) `FeedMessage` (agent activity relayed to Diorama's live feed) `FeedRecording` (a run kept to play again) and `AgentProgress` (Diorama's points, badges and town, merged across devices). Source of truth for anything crossing a process boundary. |

- **`operations.proto` is the write contract** (`OperationService`, built from [docs/plans/operations.md](../docs/plans/operations.md)). A client names an operation and sends arguments; it never sends SQL, a table, a path or an address. It reuses `FormField` and `FieldError` from `forms.proto` and `ApprovalRequest`, `ApprovalAnswer`, `ApprovalRisk` and `Actor` from `agent.proto`: do not add a second field or approval message for it.
- The call is `RunOperation` with `RunOperationRequest` and `RunOperationResponse`, where the plan wrote `Run(RunOperationRequest)`: `buf lint` (STANDARD) wants a request named for its call, and `Run` is already the pipeline run message. In TypeScript it is still `Operations.run`.
- `OperationRun` (the run log) has no field for an argument value, on purpose. `digest` stands for them. Do not add one.
