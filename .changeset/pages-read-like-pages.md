---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

Forms, tables, read-outs and a landing page's opening read like pages set by hand.

- **A form is a card in every layout**: a surface with several inputs takes a measure of about 42rem, centred, in the pane colour, whatever `layout` the theme names. Fields are as wide as what goes in them (a number, a date or a short code is narrow, a name or a choice medium, a paragraph the width of the form). A field right under a heading that says what its label says shows the words once; the field keeps its name for a screen reader.
- **One scheme for what is required.** A step whose inputs are all required says so once, unless the page's own words already say it (then it adds no line), and a page that wrote "(required)" itself keeps a mark on each field. A label that already ends in "(required)" is never marked a second time. A fact block waiting on a choice says what will appear ("Risk tier and average lead time will show once you choose the supplier").
- **The step indicator** shows a numbered circle for each step, a check for those done, the current one filled in the accent and a rule joining them.
- **Tables**: a table that is the page's main content shows 25 rows to a page when the author asked for fewer (a small page is kept only beside other content); a small table that shows every row and has no filters has no footer and no refresh time; rows that open something have a chevron and a first cell set as a link; when columns do not fit, those that cannot be drawn whole go behind the scroll, and none is half drawn.
- **Metrics**: one to three headline figures are cards about 22rem wide at the start, and four or more fill the row (two by two where four will not fit); an average of 10 or more shows one decimal.
- **A read-out** (`Markdown`) of two or more parts flows in two balanced columns on a wide page.
- **A landing page's hero aside** is a panel of figures in the display face, laid out as one, two across, three in a column or two by two, in a column as wide as they need; the bars of a comparison are a deeper step of the accent, at least 3:1 against their track.
