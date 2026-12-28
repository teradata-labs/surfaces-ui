---
"@surfaces-ui/components": patch
"@surfaces-ui/page": patch
---

Charts and tabs fit a phone-width page. Found by drawing model-written pages 390 px wide.

- **Funnel**: stage names take the room the longest needs and wrap; they were cut off at the chart's edge.
- **Legend**: one that does not fit a line wraps onto up to three lines before it pages; a paged legend cut its last name mid-word.
- **Axis numbers**: an axis that reaches ten thousand writes every tick short ("3K 6K 9K 12K"), and numbers under bars on their side no longer run into one another.
- **Tabs**: more tabs than the width holds scroll inside the strip; a fourth tab made the whole page scroll sideways.
- **Series order**: a split chart's series come in the same order, and the same colours, on every load; they followed whatever order the database returned rows in.
