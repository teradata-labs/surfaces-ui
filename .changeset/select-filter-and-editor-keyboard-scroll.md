---
"@surfaces-ui/components": minor
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
---

A select filter for a page, and an editor a keyboard can scroll. `FilterSelect` is a labelled choice of one column's values (a select, a bar of up to six with `display: "segmented"`, or chips with `multiple`) that writes an `eq` or `in` filter into a page's shared filter list, beside `FilterSearch` and `DateRangePicker`; the choices are `options` or the column's distinct values read by the database, and `words` shows codes as words. A catalog component can check props together with `refine`. An SQL or code editor whose text is taller or wider than its box is now a keyboard stop, so what is out of view can be reached without a mouse.
