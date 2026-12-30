# Surfaces Documents

Make a slide deck or a written report with Claude, and keep working on it yourself. The document opens as a Claude artifact with its own editor, drawn by [Surfaces UI](https://surfaces-ui.com) components. You change it by hand, or you ask Claude, and both work on the same copy.

It is for anyone who writes decks and reports from data or notes: a solutions architect, an analyst, a designer sketching a layout.

## What you can ask

- "Make a six slide deck from these notes."
- "Turn slide 3 into a free slide and put the chart on the left."
- "Add a slide with a bar chart of this CSV."
- "Write this up as a report with a summary, the chart and next steps."
- "Shorten every title, then tell me what you changed."
- "Use the Berry theme with our orange, #E4572E, and a serif face."
- "Here are our brand colours. Make the deck match them."

## What you can do in the page

- **Edit by hand.** Type over any text. On a free slide, drag, resize, line up and group what is on the canvas, with a grid and snapping you can turn off. Switch a slide between its layouts, or unlock a layout onto the canvas.
- **Add data.** Upload a CSV, TSV or JSON file, shape it with steps (filter, group, join), and draw charts and tables from it.
- **Present.** "Present" shows a deck one slide at a time, and "Full screen" fills the screen. "Read" shows a report as it will be read.
- **Save files.** One button for the main file (PowerPoint for a deck, Word for a report) and a "Save and export" menu with the rest: HTML and Markdown for a report, the data as an Excel workbook or CSV files, and the document's own JSON file, which opens again here or in any app built with Surfaces UI.
- **Turn a report into slides.** For a report, the same menu saves it as PowerPoint slides, or as a deck to open here and go on editing.
- **Ask in the page.** A deck's Chat panel changes the deck in view.

## What is in it

Two skills. `document-artifacts` tells Claude how to write the document, publish the page, and change it later a slide or a block at a time. `document-brand-example` is a worked example of putting a document in a brand's colours, for an invented brand, to copy and change to your own.

## What it runs, reads and sends

- **Runs:** nothing on your computer unless you ask for the brand check. It has no MCP server and no hooks. One script, `count-pptx.mjs` in `document-brand-example`, runs only when asked: it reads the one PowerPoint file you name, prints the colours and typefaces in it, and sends nothing. The page loads two scripts from `cdn.jsdelivr.net` at exact versions: Surfaces UI and the ECharts chart library.
- **Reads:** what you give Claude in the conversation, and the document's saved copy when you ask for a change.
- **Sends:** the document is saved in the artifact's own storage, on Claude. Anyone you share the artifact with can read all of it, rows and pictures included, so do not put in data they should not see. The Chat panel sends the deck to Claude. Nothing goes anywhere else.

## Limits

- The "Save and export" menu, the Excel and CSV files, a report as slides and the `stats` and `figure` slide layouts are newer than the page script this plugin loads (`@surfaces-ui/page` 0.13.0). Until a release moves that version, the page has a button for each file (PowerPoint for a deck; Word, HTML and Markdown for a report; the document's own file for both) and four slide layouts.
- It needs a Claude app that can publish an artifact with files beside the page and a database. Where that is missing, Claude will say so.
- One slide, block or table can be 256 KB at most. Keep large tables summarised.
- A page inside Claude cannot print, so there is no PDF button. Save the PowerPoint or Word file and make the PDF from that.
- Charts that are not plain bar, line, area or pie charts are pictures in PowerPoint and Word.
- A theme is a built-in one or a brand's own colours, with one of four typefaces. A typeface by name cannot be set, and a heading face is not carried into PowerPoint or Word.

## Install

```
/plugin marketplace add teradata-labs/surfaces-ui
/plugin install surfaces-documents@surfaces-ui
```

It works on its own. For dashboards, live data pages and analytics skills, the same marketplace has [`surfaces-analytics`](https://github.com/teradata-labs/surfaces-ui/blob/main/plugins/surfaces-analytics/README.md); what to install for what is in [Surfaces UI in Claude](https://github.com/teradata-labs/surfaces-ui/blob/main/docs/claude.md#what-to-install).

## License

Apache-2.0. See `LICENSE`.
