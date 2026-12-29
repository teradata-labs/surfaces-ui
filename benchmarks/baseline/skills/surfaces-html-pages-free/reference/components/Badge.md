# Badge
A small status label.
- `text`: string | binding | call
- `tone` (optional): "neutral" | "positive" | "negative" | "warning"
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"status","component":"Badge","text":"Up to date","tone":"positive"}`
As a tag:
```html
<sf-badge text="Up to date" tone="positive"></sf-badge>
```
