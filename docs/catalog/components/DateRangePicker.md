# DateRangePicker

A button that says the date range in force and opens the ways to change it: relative ranges (last 30 days, this quarter) and "Custom", a calendar to press a first and a last day on. It writes the range for `column` into `filters`, a path in the surface's data model, and keeps every other filter there; give the page's Chart, Metric, DataGrid and the rest `filters: { "@path": "/filters" }` with the same path and they follow it. A relative range stays relative, so a saved page moves with the calendar. Put the starting range in the data model with updateDataModel, as `{ column, op: "since", values: ["30d"] }`. Use it for the one date a page is read by; use FilterBar when people filter on any column. The event, if given, is sent with `filters` on every change.

## Props

- `label`: string | binding | call — What the range is of: "Order date".
- `column`: string — The date or time column the range filters.
- `filters`: binding — Where the filter list is kept in the surface's data model, e.g. { "@path": "/filters" }.
- `presets` (optional): array of ("7d" | "30d" | "90d" | "12m" | "month" | "quarter" | "year") — The relative ranges offered. Defaults to all of them.
- `required` (optional): boolean — Leave out "All time", for a page too large to read unfiltered.
- `min` (optional): string — The earliest day that can be chosen, as YYYY-MM-DD.
- `max` (optional): string — The latest day that can be chosen, as YYYY-MM-DD.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **change**: When a person chooses a range. Adds `filters` (the whole filter list, as the `filters` prop takes it).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.DateRangePicker
  label="Order date"
  column="ordered_at"
  filters={{ "@path": "/filters" }}
  presets={["7d", "30d", "90d", "year"]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "dates",
  "component": "DateRangePicker",
  "label": "Order date",
  "column": "ordered_at",
  "filters": {
    "@path": "/filters"
  },
  "presets": [
    "7d",
    "30d",
    "90d",
    "year"
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "dates",
  "elements": {
    "dates": {
      "type": "DateRangePicker",
      "props": {
        "label": "Order date",
        "column": "ordered_at",
        "filters": {
          "$state": "/filters"
        },
        "presets": [
          "7d",
          "30d",
          "90d",
          "year"
        ]
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-date-range-picker
  label="Order date"
  column="ordered_at"
  filters='{"@path":"/filters"}'
  presets='["7d","30d","90d","year"]'
></sf-date-range-picker>
```
