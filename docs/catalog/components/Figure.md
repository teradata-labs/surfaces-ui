# Figure

One chart, table or image with a caption under it and, if you give one, where its numbers come from. Figures are numbered down the page (Figure 1, Figure 2), so the text can point at one. Use it in a report; a dashboard's charts need none.

## Props

- `child`: string — ID of a child component.
- `caption`: string | binding | call — What the figure shows and what to see in it, as a sentence. The number is added for you.
- `source` (optional): string | binding | call — Where the numbers come from: "Purchase orders to September 2026".
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Figure
  caption="Quality holds a line longest; capacity holds the most lines."
  source="Order lines, 2026"
>
  {/* late-chart is not in the surface */}
</Ui.Figure>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "fig-late",
  "component": "Figure",
  "child": "late-chart",
  "caption": "Quality holds a line longest; capacity holds the most lines.",
  "source": "Order lines, 2026"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "fig-late",
  "elements": {
    "fig-late": {
      "type": "Figure",
      "props": {
        "caption": "Quality holds a line longest; capacity holds the most lines.",
        "source": "Order lines, 2026"
      },
      "children": [
        "late-chart"
      ]
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<!-- Figure has no element: lay these out with your own HTML and CSS -->
<div>
  <!-- late-chart is not in the surface -->
</div>
```
