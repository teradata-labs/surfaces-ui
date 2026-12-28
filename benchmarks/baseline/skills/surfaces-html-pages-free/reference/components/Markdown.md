# Markdown
Formatted text: headings, lists, tables, links and code. Use it for explanations longer than a line.
- `text`: string | binding | call
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"notes","component":"Markdown","text":"Revenue is **up 5%**.\n\n- Europe leads\n- Returns are flat"}`
As a tag:
```html
<sf-markdown
  text="Revenue is **up 5%**.

- Europe leads
- Returns are flat"
></sf-markdown>
```
