---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/tokens": minor
"@surfaces-ui/document": minor
"@surfaces-ui/page": minor
---

A landing page can be written in the site catalog: a hero with figures beside it, plans to compare, numbered steps, and one accent colour for the page. Existing site pages are drawn with more room.

- **New: `Hero` `aside`**, one component beside the words when the container is wide and under them when narrow (a hero with one is drawn from the start, whatever its `align`). **`Plans`**, one to four equal cards with a name, a `badge` ribbon, a summary, `figures`, `rows` and a button; one may be `highlight`ed and then needs a `badge`, so it is never told by colour alone. **`Steps`**, two to six numbered steps in an ordered list. **`Figures`** takes two to six items and `cards`; **`Section`** takes `eyebrow`, a kicker above the heading that is not a heading. **`NavBar`** takes `children` (a call to action at the end) and its `groups` are optional, as are **`Footer`**'s, which also takes a `note` of fine print. `ComponentDefinition.childProps` names a prop that holds a child's id (`aside`), so `validatePage` reports one that names nothing.
- **New: `accent` in `surfaces_theme`** takes a colour name (`"accent": "teal"`), for buttons, links and figures, and holds contrast in light and dark.
- **Changed: `align: "center"` on a `Section`** centres its heading, lead and a direct `Text`, `Button` or `Link`, and no longer centres a grid, cards or figures. A page that relied on the old centring of a grid must put the grid in a section of its own.
- **Changed: how existing site pages are drawn.** A `Section` and a `Hero` have more vertical padding, and a `Figures` of three, five or six steps down a column at a time on a narrow container where it used to stay in a row. A host that serves its own copy of the stylesheet must take the new one.
- **New in the prompt**: with the site catalog, `catalogPrompt` has one rule about how a landing page reads from top to bottom and one about `accent`.
