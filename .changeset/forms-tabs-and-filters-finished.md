---
"@surfaces-ui/components": patch
"@surfaces-ui/spec": patch
---

Forms, page tabs and rows of filters are drawn finished.

- **Changed: a form is a raised card with a 1px edge on a muted ground, set down from the top** by a share of the window, 40rem wide. Fields one under another share the column's width; short codes are narrower only when side by side in a Row.
- **Fixed: every field label in a form has one style.** A small heading directly over a field is drawn as that field's label.
- **Changed: a step's name never wraps.** The rules between steps give up room first, then a name ends in an ellipsis. A waiting button is an outline with readable words, with "Still needed" beside it, and a waiting fact is a quiet outlined panel. A select's arrow has room.
- **Changed: page tabs are a strip of body-size words over a full-width rule,** the open one in strong text with an accent line under it.
- **Changed: a select in a row of filters, or alone in a column, is as wide as its longest choice (10rem to 20rem),** a search box at most 24rem, and a segmented bar, a select and a search box share one height and one baseline.
