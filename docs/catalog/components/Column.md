# Column

Stacks children top to bottom. Use it as the root of most surfaces. `gap` and `padding` are steps of the theme's spacing scale.

## Props

- `children`: array of string | { componentId: string, path: string }
- `gap` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space between children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to 4.
- `padding` (optional): "none" | 1 | 2 | 3 | 4 | 6 | 8 — The space inside the edge, around the children, as a step of the theme's spacing scale (`--sf-space-<step>`), or "none". Defaults to "none".
- `justify` (optional): "start" | "center" | "end" | "spaceBetween" | "spaceAround" | "spaceEvenly" | "stretch"
- `align` (optional): "start" | "center" | "end" | "stretch"
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Column>
  {/* title is not in the surface */}
  {/* stats is not in the surface */}
  {/* chart is not in the surface */}
</Ui.Column>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "root",
  "component": "Column",
  "children": [
    "title",
    "stats",
    "chart"
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "root",
  "elements": {
    "root": {
      "type": "Column",
      "children": [
        "title",
        "stats",
        "chart"
      ]
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<!-- Column has no element: lay these out with your own HTML and CSS -->
<div>
  <!-- title is not in the surface -->
  <!-- stats is not in the surface -->
  <!-- chart is not in the surface -->
</div>
```
