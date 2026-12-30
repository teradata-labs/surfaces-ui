# Card

A bordered container for one child, to group related content. `padding` is a step of the theme's spacing scale.

## Props

- `child`: string — ID of a child component.
- `padding` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space inside the edge, a step of the theme's spacing scale. Defaults to 4.
- `tone` (optional): "accent" | "quiet" — Fills the card to set it apart from the cards beside it: a tint of the theme's accent, or a quiet grey. Never the only way two cards are told apart.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Card>
  {/* chart is not in the surface */}
</Ui.Card>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "panel",
  "component": "Card",
  "child": "chart"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "panel",
  "elements": {
    "panel": {
      "type": "Card",
      "children": [
        "chart"
      ]
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<!-- Card has no element: lay these out with your own HTML and CSS -->
<div>
  <!-- chart is not in the surface -->
</div>
```
