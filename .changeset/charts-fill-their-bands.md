---
"@surfaces-ui/components": patch
"@surfaces-ui/spec": patch
---

Bars fill their band again, and the numbers on them read cleanly.

- **Bar thickness.** A lone bar fills three fifths of its band and bars side by side share three quarters of it with a small gap, up to 96px upright (36px across) and never under 3px. The hidden series that carries a stack's total is sized with the rest, so a stack is no longer held to its narrow first-paint width.
- **Value labels.** Grouped bars that are too close to carry a number each label the highest, the lowest and any bar a reference line marks, where no two labels touch. A part of a stack is written as a bare number, never clipped, and its total keeps the unit only where that fits. A unit the title, an axis or a measure's label already says ("days" under "Days of delay") is not written after every number; short units such as `%` still are.
- **Month names.** Categories such as "1 Jan", "01 Jan" or "2025-01 Jan", written to force an order, show the month's name alone, in calendar order.
- **Long category names.** A plain bar chart whose names would need turning is drawn with its bars running across instead.
- **Prompt.** A sankey over several steps is one chart over one query of source and target rows; month names keep their own order.
