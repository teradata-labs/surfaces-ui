# CheckBox
A yes-or-no box. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"include-returns","component":"CheckBox","label":"Include returns","value":{"@path":"/includeReturns"}}`
As a tag:
```html
<sf-check-box
  label="Include returns"
  value='{"@path":"/includeReturns"}'
></sf-check-box>
```
