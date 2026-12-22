---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

`DataGrid` cells can now be a readable date or a coloured badge, and a `date` format now writes a readable date where it used to write ISO text.

- **Changed: `date` and `datetime` write "Mar 5, 2026" and "Mar 5, 2026, 2:30 PM".** They did write `2026-03-05` and `2026-03-05 14:30:00`. The day is read in UTC, so it never shifts with the viewer's zone, and written in the components' locale; it applies to a date or time column and to text that is an ISO date (anything else is shown as it is). A host that gives the React `DataGrid` a `formats` entry of `date` or `datetime`, or whose catalog documents use them, sees the new text. To keep the ISO text, change the format to `iso-date` or `iso-datetime`; a date column with no format is unchanged.
- **New: `badge`, and `labels` on `text`.** `{ "format": "badge", "labels": { "FAILED": "Failed" }, "tones": { "FAILED": "danger" } }` draws a status or plan code as a small badge: `labels` gives the words, `tones` one of `neutral`, `info`, `success`, `warning` or `danger` (neutral where not listed). Copy, export, the cell viewer and "Filter to this value" keep the stored value. A badge column is sized for its label and draws no bar.
- **Changed: `columns.hidden` in a document now means left out.** A column the page's author hides is no longer drawn, counted or offered back ("Show hidden columns" in the footer, the header menu), and it is left out of the row viewer and "Copy row as JSON". It is still fetched, so it is a display choice and not a way to keep a value private. In React, give the new `leftOut` prop for this; `columns.hidden` there is still what a person hides and can undo, and the catalog's renderers keep the two apart.
- **New: `month` writes "Mar 2026".** For a monthly table: the first of a month, a `2026-03` text and a date column all read as the month. A column is never turned into months by itself; a `date` column that holds only the first of each month gets a note for the author (`advice.grid`, below) and still prints the day.
