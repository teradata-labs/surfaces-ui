# BarList

Horizontal bars over numbers you already have, each with its label and its number written out: five causes and their days, three plans and their prices. Largest first unless the order means something. This catalog has no query behind it, so this is its chart; give it the numbers themselves.

## Props

- `label`: string — What the bars measure, as the caption: "Average days late, by cause".
- `items`: array of { label: string, value: number, note?: string }
- `format` (optional): "number" | "compact" | "currency" | "percent"
- `highlight` (optional): string — The label of the one bar to draw in the accent; the rest are drawn quietly.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `siteMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.BarList
  label="Average days late, by cause"
  items={[{ label: "Quality", value: 48.6, note: "109 lines" }, { label: "Customs", value: 31 }, { label: "Logistics", value: 11.6 }]}
  highlight="Quality"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "causes",
  "component": "BarList",
  "label": "Average days late, by cause",
  "items": [
    {
      "label": "Quality",
      "value": 48.6,
      "note": "109 lines"
    },
    {
      "label": "Customs",
      "value": 31
    },
    {
      "label": "Logistics",
      "value": 11.6
    }
  ],
  "highlight": "Quality"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "causes",
  "elements": {
    "causes": {
      "type": "BarList",
      "props": {
        "label": "Average days late, by cause",
        "items": [
          {
            "label": "Quality",
            "value": 48.6,
            "note": "109 lines"
          },
          {
            "label": "Customs",
            "value": 31
          },
          {
            "label": "Logistics",
            "value": 11.6
          }
        ],
        "highlight": "Quality"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-bar-list
  label="Average days late, by cause"
  items='[{"label":"Quality","value":48.6,"note":"109 lines"},{"label":"Customs","value":31},{"label":"Logistics","value":11.6}]'
  highlight="Quality"
></sf-bar-list>
```
