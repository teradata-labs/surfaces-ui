# Switch

`import { Switch } from "@surfaces-ui/components";`

A switch with its label and an optional line of explanation: a setting that is on or off and takes effect at once. As a `row` (the default) the words sit at the start and the switch at the end of a full-width row, which is a settings list's row; `inline` puts the switch first. A press anywhere on the words switches it. For something that waits for a Save button use `Checkbox`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What is switched on: "Keep the computer awake". |
| `description` | string |  | A line under the label saying what it does. |
| `checked` | boolean | yes |  |
| `layout` | "row" \| "inline" |  | Words first and the switch at the end of the row, or the switch first. |
| `disabled` | boolean |  |  |

## Callbacks

- `onChange`: Whether it is on now.

## Example

```tsx
<Switch
  label="Keep the computer awake"
  description="While it is plugged in, so your assistant can always answer."
  checked
  onChange={…}
/>
```
