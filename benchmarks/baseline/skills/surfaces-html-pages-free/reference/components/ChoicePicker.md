# ChoicePicker
Pick one of a few options: radio buttons for four or fewer, a list for more. The value is written to the data model at `value.path` as the person types, so other components (a Button's event context, a Text) can bind to it. Nothing is sent until a control sends an event.
- `label`: string | binding | call
- `value`: binding — A value read from the data model at this path.
- `options`: array of string
- `help` (optional): string | binding | call
- `required` (optional): boolean — Marked as required, and said to be missing once the person leaves it empty.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"region","component":"ChoicePicker","label":"Region","value":{"@path":"/region"},"options":["Europe","Americas","Asia"]}`
As a tag:
```html
<sf-choice-picker
  label="Region"
  value='{"@path":"/region"}'
  options='["Europe","Americas","Asia"]'
></sf-choice-picker>
```
