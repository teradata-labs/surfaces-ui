---
"@surfaces-ui/components": patch
---

A page that fills the window keeps a margin of its own, so a host adds none.

- **Changed: a themed region that paints the document (`paintDocument`, or `ground: true` in the page script) has an outer margin that grows with the width:** 16px on a phone, about 24px in the middle, up to 40px on a wide screen. Only the innermost such region has it, and a landing layout, whose bands reach the edges, has none. The page template for artifacts no longer pads its wrapper.
