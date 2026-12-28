# Stat
One headline number with a label, and optionally how it changed.
- `label`: string | binding | call
- `value`: string | binding | call | number | binding | call
- `delta` (optional): string | binding | call — Change text, e.g. "+5.4% vs last quarter".
- `tone` (optional): "neutral" | "positive" | "negative" | "warning" — Colour of the change text.
- `plain` (optional): boolean — Draws the label and the number with no card around them. For a page that sets its figures out itself; leave it out in a dashboard.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"revenue","component":"Stat","label":"Revenue","value":{"@path":"/revenue"},"delta":"+5.4% vs last quarter","tone":"positive"}`
As a tag:
```html
<sf-stat
  label="Revenue"
  value='{"@path":"/revenue"}'
  delta="+5.4% vs last quarter"
  tone="positive"
></sf-stat>
```
