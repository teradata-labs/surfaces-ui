# ChipGroup

`import { ChipGroup } from "@surfaces-ui/components";`

A row of pills to filter or pick with one press: a time range, categories, people. One of them (radio buttons: one tab stop, arrows move the choice) or, with `multiple`, any number (check boxes; `value` is then a list). A chosen chip is filled and carries a check mark. `scroll` keeps the row on one line that scrolls sideways, as a phone's filter row does. It filters nothing itself: the host holds `value`. For filters over a query's own columns use `FilterBar`.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What the chips choose: "Time range". |
| `options` | object[] | yes | `{ value, label, disabled }` for each chip. |
| `multiple` | boolean |  | Any number of chips may be on; `value` is a list. |
| `scroll` | boolean |  | One line that scrolls sideways instead of wrapping. |

## Callbacks

- `onChange`: The chosen value, or the list of them with `multiple`.

## Example

```tsx
<ChipGroup
  label="Time range"
  options={[{"value":"week","label":"This week"},{"value":"month","label":"This month"},{"value":"year","label":"This year"},{"value":"all","label":"All"}]}
  onChange={…}
/>
```
