# ExpectationsPanel
Data quality rules for a pipeline with how many records passed and failed each, worst first. Counts come from the engine.
- `expectations`: array of { name: string, dataset: string, constraint: string, action: "warn" | "drop" | "fail", passedRecords: number, 0 or more, failedRecords: number, 0 or more }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"quality","component":"ExpectationsPanel","expectations":[{"name":"valid_amount","dataset":"orders_clean","constraint":"amount >= 0","action":"drop","passedRecords":960,"failedRecords":40}]}`
As a tag:
```html
<sf-expectations-panel
  expectations='[{"name":"valid_amount","dataset":"orders_clean","constraint":"amount >= 0","action":"drop","passedRecords":960,"failedRecords":40}]'
></sf-expectations-panel>
```
