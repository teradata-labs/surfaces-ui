# Stat

One headline number with a label, and optionally how it changed.

## Props

- `label`: string | binding | call
- `value`: string | binding | call | number | binding | call
- `delta` (optional): string | binding | call — Change text, e.g. "+5.4% vs last quarter".
- `tone` (optional): "neutral" | "positive" | "negative" | "warning" — Colour of the change text.
- `size` (optional): "lead" — `lead` draws the number large: the one figure a page or a section leads with. Use it once or twice on a page, never on a whole row.
- `plain` (optional): boolean — Draws the label and the number with no card around them. For a page that sets its figures out itself; leave it out in a dashboard.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Stat
  label="Revenue"
  value={{ "@path": "/revenue" }}
  delta="+5.4% vs last quarter"
  tone="positive"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "revenue",
  "component": "Stat",
  "label": "Revenue",
  "value": {
    "@path": "/revenue"
  },
  "delta": "+5.4% vs last quarter",
  "tone": "positive"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "revenue",
  "elements": {
    "revenue": {
      "type": "Stat",
      "props": {
        "label": "Revenue",
        "value": {
          "$state": "/revenue"
        },
        "delta": "+5.4% vs last quarter",
        "tone": "positive"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-stat
  label="Revenue"
  value='{"@path":"/revenue"}'
  delta="+5.4% vs last quarter"
  tone="positive"
></sf-stat>
```
