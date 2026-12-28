---
name: document-artifacts
description: Use this when the Surfaces documents plugin is installed and someone wants a slide deck, a presentation, a written report or a laid-out one-pager made as something they can keep editing, and always when they name Surfaces UI or this skill. It publishes the document as a Claude artifact with its own editor (a canvas to drag things on, layouts to switch, charts and tables over rows kept with the document), a full screen view to present from, and files for PowerPoint, Word, Excel, CSV, HTML and Markdown. Use it again for every later change to that document (rewording, a new slide, a different layout, moving things), which you make by writing one small record, not by republishing the page. Do not use it for a dashboard or a live data page; if a file format is named (a .pptx, a .docx) and no editable page is wanted, use that format's own skill.
---

# Documents in a Claude artifact

A Surfaces document is JSON: a **deck** (slides shown one at a time) or a **report** (headings, text and figures read top to bottom). A script from a public CDN draws it inside a Claude artifact, with an editor. You write the document. You never write slide HTML, chart code or CSS.

The person and you work on the same copy. The page keeps the document in the artifact's database, **one record for each slide or block**. When the person drags something, the page writes that one record. When they ask you for a change, you read that one record and write it back. The open page shows your change within a second or so.

What the person gets that a hand-written page does not: every text editable in place, a canvas with a grid, snapping, grouping and undo, five fixed layouts and a free one, uploads with shaping steps, a presenting view, and real PowerPoint, Word and Excel files.

## Method

1. **Choose deck or report.** Something shown to a room, one idea at a time, is a deck. Something read alone, with paragraphs, is a report. Ask only if it is truly unclear.
2. **Write the document** from `reference/documents.md`. For a free slide's or a figure's components, search `reference/catalog.md` for the heading of each one you use (`### Chart`) and read that section. Do not guess a prop.
3. **Publish the page** (see "Publishing"). The page is the same for every document: you change only its title and search line.
4. **Choose how it looks** (see "A look for the document"). One choice, in `head`, before the slides.
5. **Write the records** (see "The records"). This is where the document goes.
6. **Ask the person to open the page**, then read `status/main` (see "Checking"). Fix its `problems`, then what its `layout` lists.
7. **Say what you did not check.** You cannot see the page. The page measures what it can for you (see "Checking"); say what that covered, and ask them to tell you about anything else that looks wrong.

## A look for the document

A document with no `theme` is drawn in the page's plain default, which suits nothing in particular. Give every new document a look, with one `theme` in `head`:

- **The person's brand, if they gave one** (colours, a style guide): a theme of the document's own (see "Changing how the whole document looks").
- **Otherwise a built-in theme that suits the subject and the room**, named as the `preset` (the names are in "A theme" in the reference). Say which you chose and that they can change it in the page's Look section.
- **Set the opening and closing slides apart**: give the first slide and the last `"tone": "accent"`, which draws them on the theme's accent colour with their words in the colour that reads there. Never on a slide with a chart or a table.
- **A slide's title says what the slide found** ("Stores bring 70% of revenue"), not what it is about ("Revenue by channel").
- **A list is a list, not a row of cards.** A `title` or `split` slide draws its `points` as a card each, which suits two to four ideas of equal weight, such as takeaways: the point's `title` is the takeaway in a few words and its `text` the one thing to do about it. For steps in order or a ranking, give the slide `"list": "numbered"`: one plain numbered list with no cards. `"list": "bullets"` is the same with bullets. On a free slide, a `Markdown` with lines that start `1.` or `-`. All of these stay real lists in the PowerPoint and Word files.
- **Headline numbers go on a `stats` slide, and one chart or one table on a `figure` slide.** Both set themselves out: the tiles and the chart fill the slide at a size read from the back of a room, with no positions to work out. Give every tile a `note` or none of them, so the tiles match. On a `figure` slide add two or three short `points` that say what the figure shows: they are drawn on a panel beside it. Use a free slide only for an arrangement those cannot make (two charts side by side).
- **Fill the slide.** On a free slide, a row of figures, a table or a chart takes the room the slide has; do not leave half of it empty.
- **One look, set once.** Never colours on single components, and no decoration a slide does not need.
- **In a chart, let the data lead**: bars across named categories read best with `horizontal` when the names are long or there are more than five; put the largest first; one accent, not a colour for each bar. A second figure for each bar (a share, a margin) goes beside its amount with a `y` entry marked `"show": "label"`, not in a second chart or a table beside it.

## Publishing

1. Copy `assets/document.html`, `assets/surfaces-page-1.css` and `assets/surfaces-page-2.css` into your working or scratch folder, side by side. Keep the stylesheets' names. Name the page `index.html`.
2. In the page, replace the `<title>` with a two to four word name and fill the `claude:search` line. Change nothing else. Do not put the document in the page.
3. Publish it as an artifact from those three files. An artifact cannot load this stylesheet from a CDN, so without both parts the page is unstyled.
4. Declare these capabilities on the artifact: `{ "db": {}, "downloads": true, "sample": {}, "assets": {} }`. `db` keeps the document, `downloads` saves files, `sample` runs the deck's Chat panel, and `assets` keeps pictures the person adds.
5. Do not change the script addresses or versions. They are a matched pair.

If your artifact tool cannot publish files beside a page, or has no database, this route does not work there. Say so, and offer the document another way.

## Data from a database

The document keeps a copy of every table it shows, so it draws and exports the same numbers with no database at hand. A person can still fill a table from a database of theirs, and read it again before an export, when the page is given a connector:

1. Only when the person asks for it, and names the connector. For a page that is already published, step 2 alone is enough: the page lists the connectors it was granted and offers each in the Data panel, with no change to the page. For a new page, or to say more of a source, set `sources` in the page, one entry per database: `{ id: "td", server: "Teradata", dialect: "teradata" }`. `server` is the connector's name exactly as the person's Claude lists it; `dialect` is `teradata`, `postgres`, `mysql` or `duckdb`; `id` is yours to choose, and not `page`. Add `tool` when the connector's query tool is not found by its shape.
2. Declare `mcp` beside the other capabilities, naming the connector and only the tools that read: `{ "mcp": { "servers": [{ "server": "Teradata", "tools": ["<its query tool>"] }] } }`. Never a tool that writes, changes, deletes or sends: the page can call whatever it is granted. Any connector that answers with data will do, not only a database. One with a tool that takes SQL is sent the person's query as written. One without (a search, a report, an API) is read with the page's model choosing among the granted tools for what the person asked in plain words, so grant the few read tools that matter; and where an answer is in a form the page does not know, the model says where the rows are and the page takes the values from the answer itself.
3. Until then the Data panel says no database is connected and to ask you. After, it has **From a source** (a query the person writes, kept with the table) and **Refresh**. The person presses them; the page runs no query by itself, and neither do you through the page. A query should total and filter in the database: a document keeps 250,000 rows of a table at most, and a record 256 KB, so keep a table to what its charts need.

You can also put rows in yourself: run the query with the connector in the conversation, when the person asks, and write the result as a `tables/<name>` record.

## The records

Write these with your artifact tool's database write. All of them can go in one call, up to 50 records; a longer document takes two calls, with `doc/main` in the last.

| Path | Body | What it is |
|---|---|---|
| `doc/main` | `{ "kind": "deck" or "report", "head": { … }, "order": ["id", …] }` | The document without its slides or blocks, and their ids in order |
| `parts/<id>` | `{ "id": "<id>", "value": { … } }` | One slide of a deck, or one block of a report |
| `tables/<name>` | `{ "name": "<name>", "table": { "rows": [ … ] } }` | One table of rows that charts and tables read |
| `themes/<key>` | `{ name, theme }` | A theme of the document's own, such as a brand's |
| `present/main` | written by the page | Which slide is on show while the deck is presented (`over` once that window stopped), so every window presenting it shows the same one. Never write it |
| `status/main` | written by the page | Whether the records make a valid document and why not, and what looks wrong on it as drawn |

- `head` is the whole document with `slides` (deck) or `blocks` (report) left out. A report's `components` stay in `head`.
- A part's `value.id` is the same as its record's `id` and its path. Ids are letters, digits, `-` and `_`.
- A part that `order` does not name is not shown. A name in `order` with no part is a problem. So **to add**, write the part and then `doc/main` with the new `order`, in one call. **To remove**, write `doc/main` without the id and delete the part, in one call.
- A record holds 256 KB at most. Keep a table to the rows the document shows: group and total before you write it.
- Never write `pictures/…` records. Pictures are added in the page, by the person.

## Changing a document later

This is most of the work, and it is cheap when done right.

1. **Read before you write.** Read `doc/main` to see the order, and the one part you will change. The person may have edited it by hand since you last wrote it. Never write from memory of an earlier turn.
2. **Change the smallest thing.** Rewording a slide is one `parts/<id>` write. Reordering is one `doc/main` write. Do not rewrite the document.
3. **Write with the version you read**, so that a change the person made in the meantime is not lost. If the write is refused because the record changed, read it again and redo your change on the new copy.
4. **Keep what you did not change**, exactly. On a free slide that means every item's position and size: the person placed them.
5. **Then check** `status/main`, if the page is open.

"This slide" means the one they name by title or number. `order` gives the numbers. If you cannot tell which, ask.

### Changing how the whole document looks

"Make it match our brand", "use our orange", "a serif face", "make it look like a newspaper": set `theme` in `head` (see "A theme" in the reference) with one `doc/main` write. Do not restyle slide by slide, and do not put colours on components. The PowerPoint and Word files follow the theme. Given a brand's colours (a palette, a style guide), write them as a theme of the document's own, `themes/<key>`, and name it as the `preset` ("A theme of the document's own" in the reference). Say what a theme cannot carry (a typeface by name) when that is what was asked.

### Changing a layout

- Between `title`, `media` and `split`: change `layout` and add or drop `media`. Keep the title, text and points.
- To `stats`: each figure becomes `{ "label", "value", "note"? }`. To `figure`: the chart or table becomes the one component in `figure`, and the words beside it `text` and `points`.
- To `free`: write a `canvas` that places the same words as items (see the reference for sizes). The person can also do this themselves with "Unlock" in the page, which keeps the look exactly; suggest that when they only want to nudge things.
- "Move the chart to the left", "make the heading bigger", "line these up": change the items' `x`, `y`, `w`, `h` or `scale` on that slide's canvas. Stay on multiples of 20 and inside the board.

## Checking

The open page checks the records each time they change and writes the result to `status/main`: `{ "ok": true, "problems": [], "layout": [], "theme": [] }`. The page keeps showing the last good document until the problems are gone.

- Read it after your first write and after any change that adds a component or changes how much a slide says. Give the page a few seconds first: it looks about a second after a change.
- If there is no `status/main`, nobody has opened the page yet. Ask them to.
- `problems` are why the records make no valid document: a prop the catalog refused, a missing part, a bad id, an item placed off its slide. Fix that record. Do not rewrite the rest.
- A problem at a slide's `layout`, `tone` or `list` on a `stats` or `figure` slide, or on one with `"tone"` or `"list"`, means the page's script is older than this skill. Write that slide as `title`, `split` or `free` without those two fields, and tell the person the tiles, the figure layout and the accent slides come with a newer page.

### How it looks

`ok` says the document can be drawn, not that it looks right. `layout` is what the page found wrong on the slides as it drew them, each `{ "kind", "part", "number", "item"?, "message" }`: the slide's id and number, the item or field, and a sentence saying what to change. It is empty while there are `problems`.

| `kind` | What the page found | What to do |
|---|---|---|
| `cut-off` | Words or a figure larger than the box or the layout holds, so the end is not seen. Measured on the drawn slide. | On a `title`, `media`, `split`, `stats` or `figure` slide: fewer words, or move points to another slide. On a free slide: a larger `h` or `w`, a smaller `scale`, or fewer words. |
| `split-word` | One word or number broken across two lines ("$7,277,70" over "5"), because its box is narrower than it. Measured on the drawn slide. | On a free slide: a larger `w`, a smaller `scale`, or a shorter form ("$7.28M"). On a `title`, `media` or `split` slide: write it shorter. |
| `unfilled` | Words that take under half the height of a tall item: figures or a table small at the top of a big box, so the slide looks half empty. Measured on the drawn slide. | The `scale` the note gives, which draws the item larger in the same box, or a smaller `h` with the room used for something else. |
| `query` | A chart, grid or table reads the document's tables with a query the page does not run, or names a table that is not there. It shows an error in place of its rows. | `"sql": "SELECT * FROM <table>"` and nothing else. For other columns, an order or a sum, write a `tables/<name>` record that already holds them. |
| `overlap` | Two items that both hold words, one over the other | Move or size one. Leave it if it is meant (a label on a card), and say so. |
| `near-edge` | Words closer than 20 to the slide's edge | Move the item in. 40 is the margin to keep. |
| `placeholder` | Words that stand in for words: "Lorem ipsum", "TODO", "[insert …]" | Write the real words, or take the item out. Ask the person if you do not have them. |

- **Fix what it lists, read it once more, then stop.** One round puts most things right. If a note is still there after your second try, tell the person which slide and what the note says; do not keep rewriting the slide.
- **A note is advice, not a refusal.** The document is saved, shown and exported with notes on it. Never remove content only to clear one: say what does not fit and let the person choose.
- **Tell the person what was checked**: "The page found nothing cut off, broken across lines or overlapping on any slide", or what it found and what you changed.
- **What it does not check:** whether a chart reads well, colours, a picture's crop, how the PowerPoint or Word file looks in that program (its fonts differ a little, so text that only just fits here may wrap there: leave room). Say so.
- **`theme` in `status/main`** lists what the document's theme asked for and did not get as asked: a name that is no theme, an accent that is not a hex colour, a `chartTone` on a theme whose accent is a grey (fix or take out the value in `head`), and an accent too faint for the background, with the colour drawn in its place. For that last one the document is fine as it is: tell the person which colour is used, or give a stronger accent if they want their own.
- **No `layout` in `status/main`** means the page's script is older than this check. Say you could not check how it looks, and rely on the sizes in the reference.
- A report gets the `placeholder` check only: it flows, so nothing in it is placed.

## When something needs a code sandbox

Everything above needs only the artifact. A few requests need a place to run code (a sandbox with file tools), which some Claude apps have and some do not:

| The person wants | With a sandbox | Without one |
|---|---|---|
| A deck or report made **from a .pptx, .docx or .pdf** they give you | Read the file with that format's own skill, then write what it says as records here. Pictures do not come across: name each one that was there, and ask the person to add it in the page. | Say you cannot open the file here. Ask them to paste its text or an outline, and build from that. |
| **A PDF** of the document | They save the PowerPoint or Word file from the page and give it to you; convert it with the pdf or that format's skill. | Say so. They save the PowerPoint or Word file from the page and export a PDF from that program. |
| A check of **how the saved file looks** in PowerPoint or Word | They give you the saved file; render it with that format's skill and look. | Say it was not checked, and ask them to open it and tell you. |

- **Say it plainly, once, and carry on.** "I cannot run code in this conversation, so I cannot read the .pptx. Paste the outline and I will build the deck from it" and then do every other part of what they asked. A missing sandbox never stops the rest of the work, and is never a reason to leave this skill.
- Do not guess what a file you could not open says.

## What the person can do in the page

Tell them, briefly, the first time:

- **Edit**: press any text to type over it. Slides are down the left as thumbnails, a toolbar is above the slide, and the rail on the right brings one panel forward at a time: content, components, what every slide carries, data, chat.
- **Canvas**: on a free slide, drag, resize, select several with Shift, group, line up, undo.
- **Data**: in the Data panel, upload a CSV, TSV or JSON file, or start a table and type in its cells; cells copied from a spreadsheet paste in, and pasted into a column's name they bring their headings. Steps shape a table, and a chart or table is drawn from it.
- **Present** (deck) or **Read** (report), and **Full screen**. Presenting, the keys work at once: Right, Down, Space or Page Down goes forward (a slide that builds brings its next point first), Left, Up, Shift+Space or Page Up goes back, Home and End go to the first and last slide, and Esc returns to the editor. **Notes**, or the N key, shows the slide's `notes` under it; they start hidden, so a room looking at a shared screen sees them only when the presenter asks. To keep the notes from the room, the person opens the deck in two windows and presses Present in both: the one the room sees, and their own, where they also press **Presenter view** (the notes stay open, with what comes next and a clock). The second window goes to the slide the first is on, and from then both stay on the same slide whichever one the keys are pressed in: at once when both are windows of the same browser, and up to half a minute apart when they are different browsers or computers, which is as fast as the page is told. So for a talk, both windows in one browser. The page cannot open the second window itself. A page whose script is 0.14.0 follows only through the slower way, and its second window starts at the first slide and takes the first with it. A page whose script is 0.13.0 or older has no Notes button and no Presenter view: there only Left, Right, Page Up, Page Down, Home and End work, after a press on the slide, and the notes are read from the PowerPoint file. If the person says a key or the notes do not work, say that and do not look for a fault in the deck.
- **Files**: the bar at the top has one file a press away (PowerPoint for a deck, Word for a report) and a "Save and export" menu with the rest: HTML and Markdown for a report, "Save as JSON" for the document itself and "Open a JSON file" to load one. A page on an older script has a button for each file and no menu, no Excel or CSV and no report as slides: if the person cannot find the menu, say so.
- **The data**: the menu has "Excel workbook" (a sheet for each table as a table of Excel's own, each plain chart as a chart of Excel's own on its numbers, and a first sheet listing them) and "CSV files" (a file for each table, zipped when there are several). When someone asks for "the numbers" or "the data behind this", point them there; do not write a spreadsheet by hand.
- **A report as slides**: for a report the menu also has "PowerPoint slides" and "Deck to edit" (a deck file to open here and go on working on). Each figure becomes a slide with the words before it, a row of `Stat` numbers a slide of tiles, and a part that is only words a slide of points. So when someone wants both a report and a deck of the same findings, write the report and tell them about these; do not write the deck a second time.
- **Chat** (deck): ask for a change to the slide in view or to a table's rows, in the page. It works from the rows the person gives it and never invents figures.

A page inside Claude cannot print. For a PDF, they save the PowerPoint or Word file and export from there.

## Rules

- **No invented data.** Numbers in a document come from the person, or are marked as sample.
- **Everyone the artifact is shared with can read every record**, shown or not. Write only the rows the document uses, and keep personal data out unless the person asked for it and knows who can open the page.
- **One idea a slide.** A title someone could repeat, at most six points. A report says its finding first.
- **Text on a slide is plain.** No Markdown or HTML. A report's text blocks are Markdown.
- **Never write a picture's address.** A picture is named, and only a name the page already has works. If you need one, ask the person to add it in the page, then read `doc/main` and the part to find its name.
- **Do not republish the page to change the document.** Republishing reloads it for everyone and changes nothing in the records.

## Checklist

- [ ] The page is the template, unchanged apart from the title and the search line, with both stylesheets beside it.
- [ ] The four capabilities are declared.
- [ ] The document has a `theme`: the person's brand, or a built-in theme you chose and named to them.
- [ ] A deck's first and last slides have `"tone": "accent"`.
- [ ] `sources` is empty, or names only connectors the person asked for, each declared under `mcp` with its query tool.
- [ ] `doc/main` names every part in order, and every part's `value.id` matches its record.
- [ ] Every component and prop is in `reference/catalog.md`.
- [ ] For a change: you read the record first and wrote back only what changed.
- [ ] You read `status/main`, or said the page has not been opened yet. Its `problems` are empty, and each `layout` note is fixed or told to the person.
- [ ] Anything that needed a code sandbox you did not have was said, and the rest was still done.
- [ ] You told the person what you could not verify.
