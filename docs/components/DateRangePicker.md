# DateRangePicker

`import { DateRangePicker } from "@surfaces-ui/components";`

A button that says the range in force and opens the ways to change it: the usual relative ranges, and "Custom", which shows a calendar drawn with the theme to press a first and a last day on, with the two days beside it to type. A relative range stays relative in a saved page. `dateRangeFilters(column, range)` turns the value into the filters every data component takes, with the whole last day included.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | What the range is of: "Order date". |
| `value` | object |  | A `preset`, or fixed days as ISO dates; neither means all time. |
| `presets` | string[] |  | The presets offered, in this order. Defaults to all of them. |
| `min` | string |  | The earliest day that may be picked, as an ISO date. |
| `max` | string |  | The latest day that may be picked. |
| `required` | boolean |  | Leave out "All time", for a view that must always have a range. |
| `align` | "start" \| "end" |  | Which edge of the button the panel lines up with. |
| `disabled` | boolean |  |  |

## Callbacks

- `onChange`: The range chosen: a preset, fixed days, or undefined for all time. Never called with days in the wrong order.

## Example

```tsx
<DateRangePicker label="Order date" value={{"preset":"30d"}} onChange={…} />
```
