---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/tokens": minor
"@surfaces-ui/document": minor
---

A `values` map can colour a category by name: a Red line is `red`, a Green line `green`, any other category a distinct colour of its own, in a chart and a grid badge alike.

- **New: `color` takes a name.** In a `values` map, on `Chart`, `FilterSelect` or a grid `formats` entry: `gray`, `red`, `orange`, `amber`, `green`, `teal`, `blue`, `indigo`, `purple`, `pink` or `brown`, or still a slot from 1 to 12. There is no yellow: one that reaches 3:1 on a white ground reads as mustard or amber. The names are tokens, `--sf-hue-gray` to `--sf-hue-brown`, set for every preset in light and dark, each at 3:1 on the page and its panes, and told apart from each other (tested). A named colour is the same in a chart's bar, line or area and in a badge's mark. A theme you made keeps its slots and gets the names as well.
- **Changed for a host:** `FormattedCell.slot`, `ColumnFormat.values` entries' `color` and `ValueEntry.color` are `number | string` (a slot or a hue name); code that switches on `slot` being a number should check.
- **Changed: the agent prompt** tells a model to colour a breakdown by names that fit the values, and prints the names only; the slot numbers are not offered, and still validate.
