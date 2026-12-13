# ChoiceCards

`import { ChoiceCards } from "@surfaces-ui/components";`

A choice of one from a few, each drawn as a card with room for a line of explanation or a picture: which look, which plan, which kind of thing to make. A radio group of real radio buttons: one tab stop, the arrow keys move the choice, and it sends its value with a form. The chosen card has a filled ring as well as a tint. For short labels with nothing to explain use `SegmentedControl`; for many choices, `Select`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What is being chosen. |
| `hideLabel` | boolean |  | Keep the label for assistive technology only. |
| `options` | object[] | yes | `{ value, label, description, media, disabled }` for each card. |
| `value` | string | yes | The chosen option's value; empty for none. |
| `columns` | 1 \| 2 \| 3 \| 4 |  | Cards a row where there is room. Defaults to as many as fit. |

## Callbacks

- `onChange`: The value of the card chosen.

## Example

```tsx
<ChoiceCards
  label="Look"
  value="auto"
  options={[{"value":"auto","label":"Match the computer","description":"Light by day, dark at night."},{"value":"light","label":"Light","description":"Always bright."},{"value":"dark","label":"Dark","description":"Always dim."}]}
  onChange={…}
/>
```
