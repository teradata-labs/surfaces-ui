---
"@surfaces-ui/components": minor
---

A list that has to scroll sideways keeps what it is read by in view.

- **Changed: a `DataGrid` that scrolls puts its sorted columns and its number columns in view first.** The first column, pinned and sorted columns come first, then the numbers, then the other text in its own order while it fits; the text that would be cut off goes behind the scroll. A grid that fits, or whose key columns are already in view, is drawn as written, `pinned` is never touched, and a column a person moves ends the rearranging.
- **Changed: the footer's refresh time reads "As of 8:24 AM"** in place of a bare clock.
