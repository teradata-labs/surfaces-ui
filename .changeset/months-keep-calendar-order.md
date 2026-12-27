---
"@surfaces-ui/components": patch
---

A chart whose x is a month keeps the months in calendar order. Before, a bar chart sorted its bars largest first even when the categories were "01" to "12" (read as "03, 02, 05, 04, 01, 06"), and "2025-03" codes were shuffled by size too.

- **Fixed:** a category that is a place in the calendar is drawn in calendar order, split or not, unless `sort: "value"` is given: a month's name ("Mar", "March"), a "YYYY-MM" or "YYYY-Qn" code, and a month of the year (1 to 12 as a number or "01" text) in a column whose name says month.
- **Fixed:** a category with no value is drawn under "null" when bars are sorted by x, as it is when sorted by size, rather than as a bar with no name.
