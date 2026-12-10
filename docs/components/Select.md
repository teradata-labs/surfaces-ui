# Select

`import { Select } from "@surfaces-ui/components";`

A choice of one from a list, as the platform's own select with a label, help and an error: a wheel on a phone, a list on a computer. For two to eight choices that should all be in view use `SegmentedControl`, `ChipGroup` or `ChoiceCards`; for a list searched as a person types, `Combobox`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What is being chosen. |
| `value` | string | yes | The chosen option's value; empty for none. |
| `options` | object[] | yes | `{ value, label, disabled }` for each choice. |
| `placeholder` | string |  | Words for nothing chosen yet: "Choose a folder". |
| `help` | string |  | A line of help under it. |
| `error` | string |  | What is wrong and how to put it right. |
| `hideLabel` | boolean |  | Keep the label for assistive technology only. |
| `disabled` | boolean |  |  |

## Callbacks

- `onChange`: The value of the option chosen.

## Example

```tsx
<Select
  label="Folder"
  value=""
  placeholder="Choose a folder"
  options={[{"value":"bills","label":"Bills"},{"value":"photos","label":"Photos"}]}
  onChange={…}
/>
```
