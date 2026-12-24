---
"@surfaces-ui/components": patch
"@surfaces-ui/spec": patch
"@surfaces-ui/runtime": patch
---

A Metric with a named earlier period now reads as one row on a shared baseline: the number, its change right after it, and the earlier figure at the end, in columns that line up across cards. A card narrower than 18rem keeps the one change line instead. A Metric beside one that already shows its earlier period keeps the change line, so the figure is not drawn twice. In an editorial layout these Metrics read as the rows of a table. Ranked `Figures` now fill the section's width, with the largest number a step bolder. A renderer can look at another component of the surface with `peer(id)`.
