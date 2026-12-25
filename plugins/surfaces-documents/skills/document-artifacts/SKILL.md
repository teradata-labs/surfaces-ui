---
name: document-artifacts
description: Use this when the Surfaces documents plugin is installed and someone wants a slide deck, a presentation, a written report or a laid-out one-pager made as something they can keep editing, and always when they name Surfaces UI or this skill. It publishes the document as a Claude artifact with its own editor (a canvas to drag things on, layouts to switch, charts and tables over rows kept with the document), a full screen view to present from, and files for PowerPoint, Word, HTML and Markdown. Use it again for every later change to that document (rewording, a new slide, a different layout, moving things), which you make by writing one small record, not by republishing the page. Do not use it for a dashboard or a live data page; if a file format is named (a .pptx, a .docx) and no editable page is wanted, use that format's own skill.
---

# Documents in a Claude artifact

A Surfaces document is JSON: a **deck** (slides shown one at a time) or a **report** (headings, text and figures read top to bottom). A script from a public CDN draws it inside a Claude artifact, with an editor. You write the document. You never write slide HTML, chart code or CSS.

The person and you work on the same copy. The page keeps the document in the artifact's database, **one record for each slide or block**. When the person drags something, the page writes that one record. When they ask you for a change, you read that one record and write it back. The open page shows your change within a second or so.

What the person gets that a hand-written page does not: every text editable in place, a canvas with a grid, snapping, grouping and undo, three fixed layouts and a free one, uploads with shaping steps, a presenting view, and real PowerPoint and Word files.

## Method

1. **Choose deck or report.** Something shown to a room, one idea at a time, is a deck. Something read alone, with paragraphs, is a report. Ask only if it is truly unclear.
2. **Write the document** from `reference/documents.md`. For a free slide's or a figure's components, search `reference/catalog.md` for the heading of each one you use (`### Chart`) and read that section. Do not guess a prop.
3. **Publish the page** (see "Publishing"). The page is the same for every document: you change only its title and search line.
4. **Write the records** (see "The records"). This is where the document goes.
5. **Ask the person to open the page**, then read `status/main` (see "Checking"). Fix what it lists.
6. **Say what you did not check.** You cannot see the page. Say so, and ask them to tell you about anything that looks wrong.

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
| `status/main` | written by the page | Whether the records make a valid document, and why not |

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

### Changing a layout

- Between `title`, `media` and `split`: change `layout` and add or drop `media`. Keep the title, text and points.
- To `free`: write a `canvas` that places the same words as items (see the reference for sizes). The person can also do this themselves with "Unlock" in the page, which keeps the look exactly; suggest that when they only want to nudge things.
- "Move the chart to the left", "make the heading bigger", "line these up": change the items' `x`, `y`, `w`, `h` or `scale` on that slide's canvas. Stay on multiples of 20 and inside the board.

## Checking

The open page checks the records each time they change and writes the result to `status/main`: `{ "ok": true, "problems": [] }`, or the problems, each with the record or the path it is about. The page keeps showing the last good document until the problems are gone.

- Read it after your first write and after any change that adds a component.
- If there is no `status/main`, nobody has opened the page yet. Ask them to.
- A problem names a prop the catalog refused, a missing part or a bad id. Fix that record. Do not rewrite the rest.

## What the person can do in the page

Tell them, briefly, the first time:

- **Edit**: press any text to type over it. Slides are down the left as thumbnails, a toolbar is above the slide, and the rail on the right brings one panel forward at a time: content, components, what every slide carries, data, chat.
- **Canvas**: on a free slide, drag, resize, select several with Shift, group, line up, undo.
- **Data**: in the Data panel, upload a CSV, TSV or JSON file, or start a table and type in its cells; cells copied from a spreadsheet paste in, and pasted into a column's name they bring their headings. Steps shape a table, and a chart or table is drawn from it.
- **Present** (deck) or **Read** (report), and **Full screen**.
- **Files**: PowerPoint for a deck; Word, HTML and Markdown for a report; "Save file" for the document itself.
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
- [ ] `sources` is empty, or names only connectors the person asked for, each declared under `mcp` with its query tool.
- [ ] `doc/main` names every part in order, and every part's `value.id` matches its record.
- [ ] Every component and prop is in `reference/catalog.md`.
- [ ] For a change: you read the record first and wrote back only what changed.
- [ ] You read `status/main`, or said the page has not been opened yet.
- [ ] You told the person what you could not verify.
