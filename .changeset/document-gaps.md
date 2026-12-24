---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
---

Documents: joins, undo for data, a report file, and charts that can be edited in PowerPoint and Word.

- **Joins.** A table kept with a document takes a `join` step: it adds the columns of another of the document's tables where the `on` columns are equal ("inner", or "left" to keep rows with no match). The other table is read after its own steps. `shapeDocumentTable(data, name)` shapes one table with its joins, `applyTableSteps` takes a third argument that answers with another table's rows, and the Data panel has "Join another table". A table that another joins cannot be removed, and a rename is followed.
- **More rows.** A table kept with a document holds 250,000 rows (it was 50,000), which is what an engine answers with at most. A join stops at the same number.
- **Undo for data.** In the deck, canvas and report editors a change made in the Data panel (a table added, a step set, rows read again) is a step in the same history as a change to the document: Undo and Redo take them in the order they were made. `useHistory` takes the second value as `also`.
- **A report's package file.** `ReportPackage` (`parseReportPackage`, `validateReportPackage`, `reportImageNames`, `reportPackageAddress`, `reportPackageTables`, `reportPackageAsOf`, `refreshReportPackage`) is one JSON file with a report, the pictures its figures name and the rows it reads, as `DeckPackage` is for a deck.
- **Charts to edit in PowerPoint and Word.** Where the host gives `rows`, `deckToPptx` and `reportToDocx` write a bar, line, area or pie chart on one scale as a chart of the program's own, with its numbers in a workbook inside the file, so it can be restyled and its numbers changed there. The result lists them as `charted`. Such a chart is drawn by the program and does not look exactly as it does on the page; pass `charts: "pictures"` for pictures as before. A chart with no such form (a scatter, a heatmap, two scales, a calculation, dates in buckets) is still a picture. `@surfaces-ui/spec/office-chart` exports `officeChartData`, `officeChartXml` and `officeChartWorkbook`.
