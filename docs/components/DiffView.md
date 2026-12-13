# DiffView

`import { DiffView } from "@surfaces-ui/components";`

A change to text, line by line: what was added and what was taken out. Each changed line carries a plus or a minus as well as its colour and is read as added or removed, and a count of each comes first. It scrolls sideways instead of wrapping, so indentation stays true, and can be scrolled by keyboard. `diffLines(before, after)` makes the lines from two texts (with a gap where unchanged lines are left out) and `parseUnifiedDiff(patch)` from a patch.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What changed: the file's name. |
| `lines` | object[] | yes | `{ kind: "same" \| "added" \| "removed" \| "gap", text }` for each line. |
| `numbers` | boolean |  | Number the lines. |
| `clipped` | boolean |  | The lines were cut short; says so beneath them. |
| `maxHeight` | number |  | The most it grows to, in pixels, before it scrolls. |

## Example

```tsx
<DiffView
  label="shopping.txt"
  numbers
  lines={[{"kind":"same","text":"milk"},{"kind":"removed","text":"white bread"},{"kind":"added","text":"brown bread"},{"kind":"added","text":"eggs"},{"kind":"same","text":"apples"}]}
/>
```
