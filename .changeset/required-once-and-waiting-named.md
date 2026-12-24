---
"@surfaces-ui/components": patch
"@surfaces-ui/spec": patch
---

A required mark is never doubled, and a list waiting for a choice names it.

- **Fixed: a field or choice whose label or heading already ends by saying it is required is not marked a second time,** with or without brackets, in any case (`statesRequired`). A list or table chosen from, under a heading that says "(required)", shows the heading's words alone.
- **Fixed: a list, sparkline, bullet graph or other component waiting on a choice says "Choose supplier first"** where the control it waits on has a label, as a table does, not "Make a choice above to see this."
