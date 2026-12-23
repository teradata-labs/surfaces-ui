# Figures

Proof points as large numbers with their words beneath: two to six, 4 (or 3), 2 or 1 across by the room. `cards` draws each as a card.

## Props

- `label` (optional): string — What the figures are, for assistive technology.
- `items`: array of { value: string, label: string, detail?: string }
- `cards` (optional): boolean — Draws each figure as a card. Defaults to false.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `siteMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Figures
  label="The year so far"
  items={[{ value: "200", label: "customers" }, { value: "2,367", label: "orders", detail: "since February 2024" }]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "proof",
  "component": "Figures",
  "label": "The year so far",
  "items": [
    {
      "value": "200",
      "label": "customers"
    },
    {
      "value": "2,367",
      "label": "orders",
      "detail": "since February 2024"
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "proof",
  "elements": {
    "proof": {
      "type": "Figures",
      "props": {
        "label": "The year so far",
        "items": [
          {
            "value": "200",
            "label": "customers"
          },
          {
            "value": "2,367",
            "label": "orders",
            "detail": "since February 2024"
          }
        ]
      }
    }
  }
}
```
