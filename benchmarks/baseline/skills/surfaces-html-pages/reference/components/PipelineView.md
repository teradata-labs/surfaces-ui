# PipelineView
A pipeline the backend runs, live: its datasets and how they feed one another, its runs, and for each dataset its query, grain, key, columns, row rules and checks with the latest results, with buttons to run, check or rebuild it. Give `action` to hear when a person's run starts and ends (`started`, `finished`). Use PipelineGraph instead when you only have a description of a pipeline to draw.
- `pipelineId`: string | binding | call
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **started**: When a person starts a run here. Adds `event` (started), `runId` (the run), `state` (running, or how it already ended).
- **finished**: When a run a person started here ends. Adds `event` (finished), `runId` (the run), `state` (completed, failed or cancelled), `built` (datasets built), `failed` (datasets that failed), `failedChecks` (checks that failed, as dataset.check).
Example: `{"id":"sales-pipeline","component":"PipelineView","pipelineId":"sales"}`
As a tag:
```html
<sf-pipeline-view pipeline-id="sales"></sf-pipeline-view>
```
