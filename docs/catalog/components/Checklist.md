# Checklist

A list of steps showing which are done.

## Props

- `items`: array of { label: string | binding | call, done?: boolean }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Checklist
  items={[{ label: "Find the tables", done: true }, { label: "Check the join" }]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "plan",
  "component": "Checklist",
  "items": [
    {
      "label": "Find the tables",
      "done": true
    },
    {
      "label": "Check the join"
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "plan",
  "elements": {
    "plan": {
      "type": "Checklist",
      "props": {
        "items": [
          {
            "label": "Find the tables",
            "done": true
          },
          {
            "label": "Check the join"
          }
        ]
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-checklist
  items='[{"label":"Find the tables","done":true},{"label":"Check the join"}]'
></sf-checklist>
```
