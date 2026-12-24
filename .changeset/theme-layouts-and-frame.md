---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/document": minor
"@surfaces-ui/page": minor
---

Pages have a shape and a voice: a theme's `layout` and type choices now change how a page is drawn, and a themed page fills the window with its own ground.

- **New: `layout` is drawn.** `editorial` sets a report in a centred measure (up to 1100px) with a large first heading, flat cards (a rule above, no box in a box), more space between parts and prose at a reading measure; `landing` gives bands more room and the opening larger type. Each is a few rules that hold for every component; `dashboard` is as before.
- **New: titles and figures use the display face and the scale.** Text headings, a hero's and a section's title, chart and card titles, and the figures of a Metric, a Stat and Figures take `--sf-font-display`, and the page title and headline figures follow `scale`. With neither set, only the first title is a little larger.
- **Changed: `Markdown` has a reading measure (72ch) and a gap between list items**, so a read-out no longer runs the width of a wide page in small, dense text.
- **New: `ground`** on `mountPage` and `mountApp`, `paintDocument` on `ThemeProvider` and `documentGround` on `SurfaceView`: the document behind a page that fills the window takes the page theme's ground and colour scheme, in place of the host's.
- **Changed: the page prompt** describes the new fields with three short examples, and asks for a look chosen for the subject and reader.
