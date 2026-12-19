---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/data": patch
"@surfaces-ui/tokens": patch
---

Pages drawn from documents read as well as hand-written ones. A website's navigation runs across the top as a `NavBar`, and a `NavBar` group with no label puts its links straight on the bar instead of folding them into "More". Site blocks keep to a centred measure, a button in a section is as wide as its words, and a hero's button and link line up. A month axis labels January as "Jan 2026", not "2026". Bars may be up to 96px wide. A page's date-only columns are dates, so grids no longer show midnight times. `PivotTable` measures and `DataGrid` columns take a `format` (currency and the rest), and whole amounts of money are written without cents. `FilterBar` takes `labels`, keeps its `columns` in the order given, and starts a text column on "is". A filter written as a day matches a page's date column in the in-memory source, and money under a thousand in a `Metric` or `BulletGraph` is written whole when it is whole ($300, not $300.00).
