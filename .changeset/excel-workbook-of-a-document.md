---
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

A document's data can be saved as an Excel workbook. `workbookToXlsx(tables, charts)` and `documentToXlsx(document, { rows })` (`@surfaces-ui/spec/xlsx`) write a sheet for each table with a table of Excel's own, a sheet for each plain chart with its numbers and a chart of Excel's own in the theme's colours, and a first sheet that lists them with the query each came from. In a document page, a deck and a report both have an "Excel" button.
