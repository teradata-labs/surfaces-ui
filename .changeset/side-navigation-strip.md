---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

`SideNav` collapses to a strip of icons instead of a menu button. A mouse over the strip, or the keyboard in it, opens it over the page, which does not move; it folds again when the pointer leaves, on Escape, or on a press elsewhere. "Keep open" and "Collapse" at its foot replace the pin at its top, and under 40rem that button opens and closes it. Items take `count` and `countOf`, one with no `icon` shows its first letter, and `footerItems` and `mark` are new; the catalog's `SideNav` takes `icon`, `count`, `countOf` and `footerItems` too. Existing props work as before.

What changes for an app that already uses it: not pinned, it takes 3.5rem beside the page where it took a button's width; it no longer opens as a modal dialog with a dimmed page, a close button and held focus; `header` and `footer` are hidden while it is folded, and a `header` gets a mark before it. `drawerBox`, `stageBox`, `SIDENAV_LEAST` and `NavBox` are removed, since nothing is placed over the window any more, and the buttons named "Show … navigation", "Close … navigation" and "Fold away" are gone.
