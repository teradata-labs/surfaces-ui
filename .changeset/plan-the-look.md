---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/tokens": minor
"@surfaces-ui/components": patch
---

A catalog's prompt now says how a page should look. `catalogPrompt` writes a section, "The look", for a catalog that draws whole pages: a theme chosen for the subject (with the fields a theme request takes, which the prompt did not list before), a `Masthead` and `SectionHead`s on a dashboard as much as a report, a `Footer` on a page people arrive at, filters that show their choices, a `Card` only to set one thing apart, and headings that say something. It also says how to write a rate as one measure over two sums. A `Hero`'s title and a `Section`'s heading take the theme's display face, and a `FeatureGrid`'s tiles follow its chrome. A surface no longer tells its reader an accent was moved for the mode that is not drawn (`applyThemeRequest` reports `adjustedModes`). A `FilterSelect` drawn as a bar no longer stops the page when the bar does not fit and the select's box is wider than the bar's was. New guide: `docs/which-route.md`, on choosing between a catalog surface, a custom page in plain HTML and your own React.
