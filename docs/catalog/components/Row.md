# Row

Places children side by side, sharing the width equally unless `widths` or `sizes` says otherwise. Wraps, and stacks on narrow screens, unless `wrap` is false.

## Props

- `children`: array of string | { componentId: string, path: string }
- `widths` (optional): array of number — Each child's share of the width, one per child: [2, 1] makes the first twice as wide as the second.
- `sizes` (optional): array of ("hug" | "fill" | { fixed: number, 24 to 1600 }) — How each child is sized, one per child, in place of `widths`: "hug" keeps its content's width, "fill" shares the space left, { fixed: 240 } is that many pixels.
- `wrap` (optional): boolean — False keeps the children on one line, each shrinking to fit. Defaults to true.
- `gap` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space between children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to 4.
- `padding` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space inside the edge, a step of the theme's spacing scale. Defaults to "none".
- `justify` (optional): "start" | "center" | "end" | "spaceBetween" | "spaceAround" | "spaceEvenly" | "stretch"
- `align` (optional): "start" | "center" | "end" | "stretch"
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Row>
  {/* revenue is not in the surface */}
  {/* orders is not in the surface */}
</Ui.Row>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "stats",
  "component": "Row",
  "children": [
    "revenue",
    "orders"
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "stats",
  "elements": {
    "stats": {
      "type": "Row",
      "children": [
        "revenue",
        "orders"
      ]
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<!-- Row has no element: lay these out with your own HTML and CSS -->
<div>
  <!-- revenue is not in the surface -->
  <!-- orders is not in the surface -->
</div>
```
