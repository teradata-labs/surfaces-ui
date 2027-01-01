# PipelineQuality

A pipeline's data quality over its last runs, read from the pipeline backend: every check with how it stands now, how long it has stood that way and how it went in each run. Give `action` to be sent the query that lists the rows breaking a check when a person asks for it (`dataset`, `check`, `sql`); offer that query, do not run it unasked. Without a pipeline backend, give the results to QualityScorecard.

## Props

- `pipelineId`: string | binding | call
- `runs` (optional): integer, 1 to 60 — How many runs back. Defaults to 12.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **open**: When a person asks to see what breaks a failing check. Adds `dataset` (the dataset), `check` (the check's name), `sql` (the query that lists the rows breaking it; offer it, never run it unasked).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.PipelineQuality pipelineId="sales" />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "sales-quality",
  "component": "PipelineQuality",
  "pipelineId": "sales"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "sales-quality",
  "elements": {
    "sales-quality": {
      "type": "PipelineQuality",
      "props": {
        "pipelineId": "sales"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-pipeline-quality pipeline-id="sales"></sf-pipeline-quality>
```
