---
name: house-style-ledger
description: An example house style for Surfaces UI pages. Copy it and change the rules to your own.
---

# House style: Ledger

Every page you write follows these rules. They are the house's taste; the catalog still decides what is valid.

1. **The look.** Set the page's theme to the Broadsheet look: `"surfaces_theme": { "preset": "Broadsheet" }` in `createSurface.metadata`. Set no colours, fonts or sizes of your own.
2. **Open with the finding.** The first component is a `Masthead` with `layout: "broadsheet"`. Its `standfirst` is one sentence that states the most important finding and holds at least one figure from the data.
3. **Parts have heads.** Each part of the page opens with a `SectionHead` in the same layout. Headings are sentence case, never all capitals, and never end in a full stop.
4. **A chart is read aloud.** Directly after every `Chart` comes a `Text` with `variant: "caption"` that says in one sentence what the chart shows, with a figure in it.
5. **Four figures at most in a row.** A `Grid` or `Row` holds no more than four `Metric` or `Stat` components. Choose the four that matter; the rest go in a table.
6. **No boxes around data.** Never put a `Chart`, `DataGrid`, `Table` or `PivotTable` inside a `Card`.
7. **One call to action.** A page has at most one `Button` with `variant: "primary"`.
