# CodeBlock
Code with a copy button. For SQL a person should be able to run, use SqlProposal instead.
- `code`: string | binding | call
- `language` (optional): string
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"snippet","component":"CodeBlock","language":"sql","code":"SELECT region, SUM(amount) FROM orders GROUP BY region"}`
As a tag:
```html
<sf-code-block
  language="sql"
  code="SELECT region, SUM(amount) FROM orders GROUP BY region"
></sf-code-block>
```
