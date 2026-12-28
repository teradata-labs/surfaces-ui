# DecisionCard
Asks a person to choose between options before you continue. Mark the option you recommend. The chosen option's id is sent back in the event context as `choice`.
- `title`: string | binding | call
- `detail` (optional): string | binding | call
- `options`: array of { id: string, label: string, description?: string, recommended?: boolean }
- `action`: { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **choose**: When an option is chosen. Adds `choice` (the option's id), `label` (the option's label).
Example: `{"id":"grain","component":"DecisionCard","title":"Which revenue should I use?","detail":"The two tables disagree for March.","options":[{"id":"ledger","label":"Finance ledger","description":"Certified, updated nightly.","recommended":true},{"id":"orders","label":"Orders table","description":"Live, but includes returns."}],"action":{"event":{"name":"decide"}}}`
As a tag:
```html
<sf-decision-card
  title="Which revenue should I use?"
  detail="The two tables disagree for March."
  options='[{"id":"ledger","label":"Finance ledger","description":"Certified, updated nightly.","recommended":true},{"id":"orders","label":"Orders table","description":"Live, but includes returns."}]'
  action='{"event":{"name":"decide"}}'
></sf-decision-card>
```
