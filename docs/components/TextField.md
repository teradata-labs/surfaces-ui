# TextField

`import { TextField } from "@surfaces-ui/components";`

A text box with its label: one line, or several with `rows`. The label is always there (a placeholder is not one); `help` and `error` are tied to the box so they are read with it, and an error is announced when it appears. Takes an input's own attributes (`type`, `placeholder`, `autoComplete`, `inputMode`). For a box that suggests as a person types use `Combobox`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What the field is for. |
| `value` | string | yes | The text in the box. |
| `help` | string |  | A line of help under the box. |
| `error` | string |  | What is wrong and how to put it right. |
| `hideLabel` | boolean |  | Keep the label for assistive technology only. |
| `rows` | number |  | Several lines: a textarea of this many rows. |
| `placeholder` | string |  | An example of what to write, shown while the box is empty. |
| `required` | boolean |  | Must be filled in. |
| `disabled` | boolean |  |  |

## Callbacks

- `onChange`: The new text, on every keystroke.

## Example

```tsx
<TextField
  label="Name"
  value=""
  help="As it should appear to others."
  placeholder="Ana Brook"
  onChange={…}
/>
```
