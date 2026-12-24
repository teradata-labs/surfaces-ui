---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/tokens": minor
---

A site page can have bands of colour from edge to edge, a row of proof points and a recommended card, and a site page now looks different even where nothing in it changed.

- **New: `tone` on `Hero` and `Section`** (`default`, `muted`, `accent`, `inverse`): a toned one is a full-width band whose text, links, buttons, cards and focus rings are recoloured to keep their contrast in light and dark. The theme's CSS gains rules under `[data-band]` for this, so a host that serves its own copy of the stylesheet must take the new one. `Section` also takes `align: "center"`.
- **New: `Figures`**, two to four large numbers with their words beneath, in four, two or one columns by the room; `FeatureGrid` items take `badge`, which rings and tints the recommended card and says so in words.
- **Changed: how existing site pages are drawn.** A `Hero`, `Section` and `Footer` are held to 72rem and centred, so on a wide screen they no longer reach the edges; a `Column` that holds a band has no gap or block padding, so bands touch; a `Button` that is a section's child is as wide as its words; a `Markdown` or `Table` table fills its width, with numeric columns aligned; a `Button`'s label is centred.
