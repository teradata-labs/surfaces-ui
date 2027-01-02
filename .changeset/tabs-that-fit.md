---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": patch
---

Tabs that fit any width and any number: a new `Tabs` component, which the catalog's `Tabs` now draws. A bar too narrow for its tabs scrolls sideways with the chosen tab kept in sight, and seven tabs or more (or a bar more than twice as wide as its room) become one button that names the chosen tab and opens the list. The tab list also gains the arrow keys, Home and End. The catalog's `Tabs` takes `overflow` (`auto`, `scroll`, `menu`) so a page can name which it wants; the component also takes `menuFrom` (how many tabs make a menu) and `positionText` (the words for "2 of 9").
