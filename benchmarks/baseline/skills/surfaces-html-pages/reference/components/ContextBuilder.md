# ContextBuilder
Lets a person assemble the tables, columns and notes an agent should work from, and preview exactly what the agent will receive.
- `name` (optional): string
- `tables` (optional): array of { sourceId: string, table: string }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"context","component":"ContextBuilder","name":"Sales analysis","tables":[{"sourceId":"lake","table":"orders"}]}`
As a tag:
```html
<sf-context-builder
  name="Sales analysis"
  tables='[{"sourceId":"lake","table":"orders"}]'
></sf-context-builder>
```
