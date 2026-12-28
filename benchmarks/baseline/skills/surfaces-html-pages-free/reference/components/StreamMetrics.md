# StreamMetrics
How a streaming query is keeping up: input and processing rates, batch size and duration, with recent trends. Give the progress reports oldest first, as reported.
- `progress`: array of { timestamp: string, numInputRows: number, inputRowsPerSecond: number, processedRowsPerSecond: number, batchDurationMs: number, stateRows?: number }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"stream","component":"StreamMetrics","progress":[{"timestamp":"2026-11-12T10:00:00Z","numInputRows":500,"inputRowsPerSecond":50,"processedRowsPerSecond":80,"batchDurationMs":900}]}`
As a tag:
```html
<sf-stream-metrics
  progress='[{"timestamp":"2026-11-12T10:00:00Z","numInputRows":500,"inputRowsPerSecond":50,"processedRowsPerSecond":80,"batchDurationMs":900}]'
></sf-stream-metrics>
```
