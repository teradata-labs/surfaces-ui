# ChoicePicker

Pick one of a few options: radio buttons for four or fewer, a list for more. An option is its text, or `{ label, value }` when the value written differs. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.

## Props

- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `options`: array of (string | { label: string, value: string })
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.ChoicePicker
  label="Region"
  value={{ "@path": "/region" }}
  options={["Europe", "Americas", "Asia"]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "region",
  "component": "ChoicePicker",
  "label": "Region",
  "value": {
    "@path": "/region"
  },
  "options": [
    "Europe",
    "Americas",
    "Asia"
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "region",
  "elements": {
    "region": {
      "type": "ChoicePicker",
      "props": {
        "label": "Region",
        "value": {
          "$state": "/region"
        },
        "options": [
          "Europe",
          "Americas",
          "Asia"
        ]
      }
    }
  }
}
```
