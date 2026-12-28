---
"@surfaces-ui/components": patch
---

`NavBar` folds its sections into the menu whenever they do not fit beside the brand and the actions, not only under 48rem, so a site with many sections never has them overlap. Before it folds it marks itself `data-compact`, so a host can shrink what it put in `actions` to icons first.
