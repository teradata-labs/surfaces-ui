# PipelineQuality
A pipeline's data quality over its last runs, read from the pipeline backend: every check with how it stands now, how long it has stood that way and how it went in each run. Give `action` to be sent the query that lists the rows breaking a check when a person asks for it (`dataset`, `check`, `sql`); offer that query, do not run it unasked.
- `pipelineId`: string | binding | call
- `runs` (optional): integer, 1 to 60 — How many runs back. Defaults to 12.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **open**: When a person asks to see what breaks a failing check. Adds `dataset` (the dataset), `check` (the check's name), `sql` (the query that lists the rows breaking it; offer it, never run it unasked).
Example: `{"id":"sales-quality","component":"PipelineQuality","pipelineId":"sales"}`
As a tag:
```html
<sf-pipeline-quality pipeline-id="sales"></sf-pipeline-quality>
```
