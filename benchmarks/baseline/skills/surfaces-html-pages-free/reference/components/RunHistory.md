# RunHistory
The runs of a pipeline, newest first: how each ended, how long it took, what it refreshed and why it failed.
- `runs`: array of { id: string, state: "idle" | "starting" | "running" | "completed" | "failed" | "cancelled" | "skipped", startTime: string, endTime?: string, trigger?: string, refreshKind?: "default" | "refresh" | "fullRefresh", datasets?: array of string, errorMessage?: string }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"runs","component":"RunHistory","runs":[{"id":"update-42","state":"completed","startTime":"2026-11-12T02:00:00Z","endTime":"2026-11-12T02:01:05Z","trigger":"schedule"}]}`
As a tag:
```html
<sf-run-history
  runs='[{"id":"update-42","state":"completed","startTime":"2026-11-12T02:00:00Z","endTime":"2026-11-12T02:01:05Z","trigger":"schedule"}]'
></sf-run-history>
```
