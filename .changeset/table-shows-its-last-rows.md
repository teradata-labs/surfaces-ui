---
"@surfaces-ui/components": patch
---

A table no longer hides its last row or two under its bottom edge. When a numeric `height` would cut off no more than three rows, the table grows to show them; with more cut off it keeps to `height` and scrolls as before.
