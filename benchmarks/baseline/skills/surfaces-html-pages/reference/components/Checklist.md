# Checklist
A list of steps showing which are done.
- `items`: array of { label: string | binding | call, done?: boolean }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"plan","component":"Checklist","items":[{"label":"Find the tables","done":true},{"label":"Check the join"}]}`
As a tag:
```html
<sf-checklist
  items='[{"label":"Find the tables","done":true},{"label":"Check the join"}]'
></sf-checklist>
```
