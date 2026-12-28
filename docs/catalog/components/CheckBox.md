# CheckBox

A yes-or-no box. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.

## Props

- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.CheckBox label="Include returns" value={{ "@path": "/includeReturns" }} />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "include-returns",
  "component": "CheckBox",
  "label": "Include returns",
  "value": {
    "@path": "/includeReturns"
  }
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "include-returns",
  "elements": {
    "include-returns": {
      "type": "CheckBox",
      "props": {
        "label": "Include returns",
        "value": {
          "$state": "/includeReturns"
        }
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-check-box
  label="Include returns"
  value='{"@path":"/includeReturns"}'
></sf-check-box>
```
