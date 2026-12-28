# Table
A small table of values you already have (at most 100 rows). For query results use DataGrid, which pages in the database.
- `columns`: array of string
- `rows`: array of array
- `caption` (optional): string
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"top","component":"Table","columns":["Region","Revenue"],"rows":[["Europe",1200],["Asia Pacific",950]],"caption":"Top regions"}`
As a tag:
```html
<sf-table
  columns='["Region","Revenue"]'
  rows='[["Europe",1200],["Asia Pacific",950]]'
  caption="Top regions"
></sf-table>
```
