# PipelineGraph
A pipeline as a graph of sources, tables, views and sinks with the flows between them and each one's latest status. You supply the nodes and edges as the pipeline engine reported them. The event is sent with `id` and `name` when a node is chosen.
- `nodes`: array of { id: string, name: string, kind: "source" | "table" | "view" | "streamingTable" | "materializedView" | "temporaryView" | "sink", status?: "idle" | "starting" | "running" | "completed" | "failed" | "cancelled" | "skipped", layer?: "bronze" | "silver" | "gold", rowsWritten?: number, expectationsFailed?: number, checksFailed?: number }
- `edges`: array of { from: string, to: string, flowName?: string, mode?: "streaming" | "batch" }
- `height` (optional): integer, 160 to 1200
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
Sends:
- **select**: When a node is chosen. Adds `id` (node id), `name` (node name).
Example: `{"id":"pipeline","component":"PipelineGraph","nodes":[{"id":"files","name":"landing files","kind":"source"},{"id":"raw","name":"orders_raw","kind":"streamingTable","layer":"bronze","status":"completed","rowsWritten":12000},{"id":"daily","name":"daily_revenue","kind":"materializedView","layer":"gold","status":"running"}],"edges":[{"from":"files","to":"raw","mode":"streaming"},{"from":"raw","to":"daily"}]}`
As a tag:
```html
<sf-pipeline-graph
  nodes='[{"id":"files","name":"landing files","kind":"source"},{"id":"raw","name":"orders_raw","kind":"streamingTable","layer":"bronze","status":"completed","rowsWritten":12000},{"id":"daily","name":"daily_revenue","kind":"materializedView","layer":"gold","status":"running"}]'
  edges='[{"from":"files","to":"raw","mode":"streaming"},{"from":"raw","to":"daily"}]'
></sf-pipeline-graph>
```
