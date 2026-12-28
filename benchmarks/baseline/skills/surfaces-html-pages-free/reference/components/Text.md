# Text
A heading, paragraph or caption. `color` sets it back ("muted") or picks it out in the theme's accent ("accent"); left out, each variant has its usual colour.
- `text`: string | binding | call
- `variant` (optional): "h1" | "h2" | "h3" | "h4" | "h5" | "body" | "caption"
- `color` (optional): "default" | "muted" | "accent" — The colour of the words: the text colour, a quieter one, or the theme's accent. Never the only way something is told apart.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"title","component":"Text","text":"Revenue this quarter","variant":"h2"}`
As a tag:
```html
<sf-text text="Revenue this quarter" variant="h2"></sf-text>
```
