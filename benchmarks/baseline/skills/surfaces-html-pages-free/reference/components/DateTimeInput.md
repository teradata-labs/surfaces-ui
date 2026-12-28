# DateTimeInput
A date, or a date and time (kept in UTC). The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `mode` (optional): "date" | "datetime"
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"from","component":"DateTimeInput","label":"From","value":{"@path":"/from"},"mode":"date"}`
As a tag:
```html
<sf-date-time-input
  label="From"
  value='{"@path":"/from"}'
  mode="date"
></sf-date-time-input>
```
