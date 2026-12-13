# Checkbox

`import { Checkbox } from "@surfaces-ui/components";`

A check box with its label and an optional line of explanation, read after the label: something agreed to or included, which takes effect when the form around it is saved. `indeterminate` is for a select-all over a part-chosen list. For a setting that takes effect at once use `Switch`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What is agreed to or included. |
| `description` | string |  | A line under the label saying what it does. |
| `checked` | boolean | yes |  |
| `indeterminate` | boolean |  | Some but not all of what it stands for is chosen. |
| `disabled` | boolean |  |  |

## Callbacks

- `onChange`: Whether it is checked now.

## Example

```tsx
<Checkbox label="Include photos" description="They take longer to copy." checked onChange={…} />
```
