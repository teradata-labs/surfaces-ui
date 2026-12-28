# SchemaDiff
How incoming data differs from the table it loads into: new, missing and retyped columns.
- `changes`: array of { column: string, change: "added" | "removed" | "typeChanged", before?: string, after?: string }
- `rescuedCount` (optional): number, 0 or more
- `mode` (optional): string — How new columns are treated, e.g. addNewColumns, rescue, failOnNewColumns.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"drift","component":"SchemaDiff","mode":"rescue","rescuedCount":12,"changes":[{"column":"coupon_code","change":"added","after":"string"}]}`
As a tag:
```html
<sf-schema-diff
  mode="rescue"
  rescued-count="12"
  changes='[{"column":"coupon_code","change":"added","after":"string"}]'
></sf-schema-diff>
```
