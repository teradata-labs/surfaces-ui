# Tabs
Switches between several children, one visible at a time.
- `tabs`: array of { title: string | binding | call, child: string }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"views","component":"Tabs","tabs":[{"title":"Chart","child":"chart"},{"title":"Table","child":"table"}]}`
As a tag:
```html
<sf-tabs
  tabs='[{"title":"Chart","child":"chart"},{"title":"Table","child":"table"}]'
></sf-tabs>
```
