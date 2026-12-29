# SectionHead
What opens a part of a page under a Masthead: a heading in the theme's display face, with a number or short label and a caption. `layout` works as a Masthead's does; use the same one down a page.
- `title`: string | binding | call
- `label` (optional): string | binding | call — A number or short label set with the heading: "02", "Plate IV", "Markets".
- `caption` (optional): string | binding | call — A line under the heading.
- `layout` (optional): "plain" | "broadsheet" | "swiss" | "zine" | "atlas" | "logbook" — How it is drawn. Defaults to the look the theme names, or `plain`.
- `level` (optional): integer, 1 to 4 — The heading's level. Defaults to 2.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"trend-head","component":"SectionHead","label":"02","title":"Orders by month","caption":"Stores, web and app, January to December.","layout":"swiss"}`
As a tag:
```html
<sf-section-head
  label="02"
  title="Orders by month"
  caption="Stores, web and app, January to December."
  layout="swiss"
></sf-section-head>
```
