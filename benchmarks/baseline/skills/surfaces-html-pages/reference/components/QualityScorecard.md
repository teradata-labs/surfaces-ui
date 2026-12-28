# QualityScorecard
Data quality over time: every check of every dataset with how it stands now, how long it has stood that way, and how it went in each of the last runs. Failing checks come first, and it says what began failing and what recovered in the latest run. You give the runs, oldest first, and for each check one result per run: the rows that broke it, 0 when it passed, null when that run did not make it. Counts come from the engine, never from you. Give `action` to hear when a person asks what breaks a check. With a pipeline backend use PipelineQuality, which reads the runs itself.
- `runs`: array of { id: string, at: string } — Oldest first.
- `datasets`: array of { name: string, checks: array of object }
- `label` (optional): string — Names the scorecard: Sales pipeline.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **open**: When a person asks to see what breaks a failing check. Adds `dataset` (the dataset), `check` (the check's name).
Example: `{"id":"quality-over-time","component":"QualityScorecard","label":"Sales pipeline","runs":[{"id":"update-40","at":"2026-11-10T02:00:00Z"},{"id":"update-41","at":"2026-11-11T02:00:00Z"},{"id":"update-42","at":"2026-11-12T02:00:00Z"}],"datasets":[{"name":"orders_clean","checks":[{"name":"unique_order_id","description":"order_id never repeats","severity":"fail","results":[0,0,12]},{"name":"not_null_status","description":"status is never empty","severity":"warn","results":[0,0,0]}]}]}`
As a tag:
```html
<sf-quality-scorecard
  label="Sales pipeline"
  runs='[{"id":"update-40","at":"2026-11-10T02:00:00Z"},{"id":"update-41","at":"2026-11-11T02:00:00Z"},{"id":"update-42","at":"2026-11-12T02:00:00Z"}]'
  datasets='[{"name":"orders_clean","checks":[{"name":"unique_order_id","description":"order_id never repeats","severity":"fail","results":[0,0,12]},{"name":"not_null_status","description":"status is never empty","severity":"warn","results":[0,0,0]}]}]'
></sf-quality-scorecard>
```
