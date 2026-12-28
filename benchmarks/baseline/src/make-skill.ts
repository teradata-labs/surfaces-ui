// Writes the catalog as a skill: a short SKILL.md (how to write a page, and one line per component) with one reference file
// per component, read only when the page uses it. Everything about a component comes from the catalog (`elementDocs`), so
// the skill cannot drift from what the elements accept. Run: node src/make-skill.ts [out dir]
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { elementDocs, elementIndex, elementNames } from "./elementdocs.ts";
import { ELEMENTS_GUIDE_FILES, REPO } from "./prompts.ts";

const out = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../skills/surfaces-html-pages"));
const names = elementNames();

const [skillFile, looksFile] = ELEMENTS_GUIDE_FILES.map((f) => readFileSync(path.join(REPO, f), "utf8"));
const body = skillFile!.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "").trim();
const POINTER = "Names and props are the catalog's (`reference/catalog.md`)";
if (!body.includes(POINTER)) throw new Error("The library's skill no longer names reference/catalog.md as this script expects.");

const LEAN_DROPS = [
  "Headings step down clearly",
  "A landing page shows its numbers",
  "Each control says what it changes",
  "A dashboard is dense",
  "Nothing said twice",
  "A wide page uses its width",
  "No ornament without a job",
  "A chart's title is its finding",
];

const SCRIPTS = [
  "## The page's scripts",
  "",
  "Every page loads these, in this order, at the end of `<body>`. ECharts must be version 6 or later: with an older one the charts draw with no axis labels.",
  "",
  "```html",
  '<link rel="stylesheet" href="surfaces/surfaces-page.css" />  <!-- in <head> -->',
  "",
  '<script src="https://cdn.jsdelivr.net/npm/echarts@6/dist/echarts.min.js"></script>',
  '<script src="surfaces/surfaces-page.js"></script>',
  "<script>",
  "  // fetch or read the rows, then once:",
  "  surfaces.defineElements({ theme, tables: { orders: rows }, data: { filters: [] } });",
  "</script>",
  "```",
  "",
  "Use the paths the request gives for the stylesheet and the script when it gives them.",
  "",
  "## What the page may do to the rows",
  "",
  "A page that fetches its rows may shape them before it hands them to `defineElements`: add a column (a year, a status in words, a `stage_order` number to order stages by), or build a small table of totals. That is setting the data out, and it is expected. What a page must not do is draw its own charts or tables from the rows, or work figures out in script that a `<sf-metric>` or `<sf-chart>` could ask for.",
  "",
  "Rows handed over in `tables` are read with `source-id=\"page\"` and `sql=\"SELECT * FROM <table name>\"`, whether they came from `fetch()` or from a `<script type=\"application/json\" data-sf-table=\"name\">` in the page.",
  "",
  "## Charts a reader can take numbers from",
  "",
  "- Bars with up to 24 bars print their amounts, a funnel names each stage with its amount and share, and a heat map writes each cell's number when its cells are wide enough for it. Do not add your own labels for these.",
  "- A heat map needs room: give it the page's full width, and keep it to about twelve columns in half a page (a year of months, not two). With narrower cells it shows shade alone, so never say in a caption that the cells print numbers; name the highest cell and its figure instead (not \"the darkest\": on a dark page the strongest cell is the lightest), and say what an empty cell means.",
  "- When the page is one colour and greys, charts are too: set the theme's chart tone to `ink` (greys of the text colour, then the accent's companions), and give the series that matters `slot` 1. Two bright hues in a chart break a one-colour page.",
  "",
  "## Show the point, do not leave it to the reader",
  "",
  "A chart that only draws the data loses to one that draws the finding. Reviewers preferred pages that did these, every time:",
  "",
  "- **A target or a limit marks what passes it.** Give the reference line `flag` (`references='[{\"value\":800,\"label\":\"Target 800 days\",\"flag\":\"above\"}]'`): what passes it is drawn in the flag colour with a legend entry, and named in a sentence under the chart. The flag colour is the theme's danger colour; with `chartTone: \"ink\"` it is the page's accent, and the bars are then greys, so the accent on that chart means one thing. With two periods, list the earlier one first: it is the last series whose bars are coloured. Never draw a target line without it, and do not write your own legend or list of months beside it: the chart prints both, and a second copy under it reads as a mistake.",
  "- **Two periods are compared in one place.** One row of `<sf-metric>` for the current period, each with `compare` to the earlier one and `\"beside\":true` in it: the element then draws the earlier figure under the current one with its name, and the change (\"Up 38.6%\"). `compare`'s `label` is only the earlier period's name (`\"label\":\"H1 2025\"`): never a number, never \"vs\". Give money a currency `format`. Never two rows of boxes, one for each period.",
  "- **In a chart of two periods, list the earlier one first and set no `slot`.** With `chartTone: \"ink\"` the periods are told apart by tone, not by two bright hues, which would say \"two categories\", not \"then and now\".",
  "- **A share is shown, not only said.** Late, at risk and on time out of a total is one stacked bar on its side (`stacked`, `horizontal`, one row), with the sentence under it.",
  "- **A chart's title is its finding** (\"Three months went over the 800-day target\"), with what is plotted in the caption.",
  "- **Headings step down clearly**: the page title, then section headings at least `--sf-font-size-title-2` in the display face, then chart titles. A section heading near body size makes the page read as one column of text.",
  "",
  "- **A chart that is hard to read says so on the page, to the reader.** A note is printed under a chart with more than 40 bars (categories times series), more than 5 lines, more than 5 stacked segments or more than 6 funnel stages. You cannot see it, so count before you place the chart: many months of two series is a line chart, not bars.",
  "- **Stages in the order things move through them**: a `funnel` (drawn as centred bars, each as long as its count, with the count and its share beside it) when the point is how many are left at each stage, and horizontal bars with `orderBy` for a measure at each stage (average days late). Give either `\"slot\":2` on a page whose accent is meant to be sparing.",
  "- **The page starts at reading size** (16px text, 14px chart text, large figures). Keep captions and notes at `0.875rem` or more, section headings at `1.25rem` or more, and muted grey for captions only, never a paragraph.",
  "- **A headline figure says what it is out of.** Its label or a line under it gives the whole or the period: \"of 124 work orders\", \"lines promised in 2025 and 2026\". A bare number over a two-word label makes the reader hunt for what it counts.",
  "- **A headline total and the chart that breaks it down come from the same table and the same filters.** If days of delay are charted by month from one table, the headline total of days of delay is the sum of that table under the same control, never a total from another table that happens to have a column of the same name: two totals that disagree make a reader trust neither.",
  "- **Headline figures are the largest thing in their section.** They are already large; set `--sf-figure-size` on their row only to change that. Give the row the full width and never repeat a figure in small type nearby.",
  "- **A landing page shows its numbers.** Every number the request names for a section is on the page as a figure (`<sf-metric>` or a labelled chart), never only inside a sentence; the one that makes the section's point is set largest. A chart there is as wide as its column, and no column is left empty beside it.",
  "- **A table is drawn as rules alone.** `plain=\"false\"` gives an application's grid (filled header, footer, query time) for a table people work in.",
  "- **Each control says what it changes, and each figure answers to one control.** Put the controls together at the top of what they drive, each with one line under its label (\"Changes the delay charts, late lines and days of delay\"). A figure goes with the control whose subject it measures and takes that control's `filters`: a total of delay belongs to the control that drives the delay charts, so it agrees with the charts under it. Group the figures by control under a short label (\"For the plant you choose\"), and never put a figure under a control that does not change it.",
  "- **A dashboard is dense, with margins.** At a desk-wide screen its charts sit two across and the whole of it is about two screens tall; one chart to a row is an article. Its content still keeps at least `1.5rem` clear of the window's edges, and its headline figures are one row at the top, not boxes beside a chart.",
  "- **Charts take the page's colours.** The theme's accent is the first chart colour. When the art direction is one accent, or an accent used sparingly, use `chartTone: \"ink\"`: do not pick slots that bring in other hues, and do not style status in red yourself. A chart whose every bar would be the accent (a plain ranking, a funnel, stage delays) is not sparing: give its one measure `\"slot\":2`, a grey, and keep the accent for a flagged line and a headline figure (with `chartTone: \"ink\"` a heat view is drawn in greys by itself). Status marks in a table and the arrow on a figure's change take the danger and success colours, a red and a green: on a one-accent page put `--sf-color-danger: var(--sf-color-accent); --sf-color-success: var(--sf-color-text)` on `body` so nothing brings in a second colour.",
  "",
  "## Before you finish, read the page as its reader",
  "",
  "These are what reviewers marked pages down for; check each one.",
  "",
  "- **The first screen shows a figure.** A title is not so large that the first number is below the fold.",
  "- **No orphan in a row.** Five things in a grid are five across or three and two, never four and one; say the columns, do not leave it to wrapping.",
  "- **Nothing said twice.** Do not repeat a chart's numbers as a row of cards under it, or print a figure in the masthead and again in the first section.",
  "- **Every sentence about a number agrees with the data.** Work each figure in a caption out from the rows you were given; if you have not worked it out, do not write it. Better, write the sentence from the page's script, out of the same rows the elements read: a typed total that differs from the figure above it by a few cases is where a reader stops trusting the page.",
  "- **Every chart and table has a title of its own.** Each chart already folds its numbers under it (\"Show as table\").",
  "- **Money is written as money**: `format=\"currency\"` on a figure and `yFormat: \"currency\"` on a chart, never `compact`, which prints \"55M\" with no sign.",
  "- **The display face is for large type**: the page title, section headings and headline figures. A chart title, a card heading or a question in a list is the body face at weight 600; a heavy or condensed display face at that size clots.",
  "- **A wide page uses its width.** Beside a hero's words sits a figure, a chart or the headline numbers, never an empty half; a section of prose with a chart is two columns that end together; a list of questions is two columns or open, not one narrow strip. The numbers that should alarm the reader are larger than the ones that set the scene.",
  "- **No ornament without a job**: no empty circles, tags, corner marks or rules that carry nothing.",
  "- **Small text is still text**: nothing a reader needs is smaller than `--sf-font-size-caption`, and nothing is in the faint colour on a tinted ground.",
  "- A table with more than four columns needs the full width of its section; its columns fit the box, and long headers go onto two lines.",
  "- Put categories in a set order (stages, months as words) with the chart's `order-by` and a number column; never number the labels (\"01 Created\").",
  "- A month written as text (`2026-03`) works with `x-grain=\"month\"`. Use it for every time series.",
  "- Leave a grid's column `widths` out: each column fits its header.",
  "- Say what each chart shows in one sentence beneath it, with the figure that matters.",
  "",
]
  // SKILL_LEAN=1 keeps how the elements are used and drops the rules about how a page is composed (which the design
  // skill, given to both arms, already covers). An experiment: rounds 25 to 28 lost on pages that followed these.
  .filter((line) => !process.env.SKILL_LEAN || !LEAN_DROPS.some((start) => line.startsWith(`- **${start}`)))
  .join("\n");

// SKILL_INLINE=1 writes the three components nearly every page is made of out in full and names the rest: 39 pages over
// thirteen rounds placed 310 metrics, charts and tables and 16 of anything else, and each reference file read one at a
// time was another turn. The builder then reads a file only for something unusual.
const CORE = ["Metric", "Chart", "DataGrid"];
const index = (process.env.SKILL_INLINE
  ? [
      "## The components",
      "",
      "Most data pages are made of three, written out here in full: you need no other file for them. Never guess a prop.",
      "",
      ...CORE.map((name) => elementDocs(name).trim() + "\n"),
      "### The rest, by name",
      "",
      "For anything else, read `reference/components/<Name>.md` first (its props, what it sends, an example as a tag); read several at once if you need several. The tag is the name in kebab case with `sf-` before it (`FilterBar` is `<sf-filter-bar>`).",
      "",
      "The ones a page most often wants beside the three: FilterBar and DateRangePicker (controls that write the shared filter list), Chips (a choice a reader presses), Tabs, PivotTable (rows by columns), KeyValue and Stat (values you already have), Badge (a status in words), BulletGraph (a figure against its target), Sparkline, SmallMultiples (one small chart per group), UnitChart (counts as marks), DecisionCard (approve or reject), Form and RecordForm, ExportButton.",
      "",
      "All of them: " + names.filter((name) => !CORE.includes(name)).join(", ") + ".",
    ]
  : [
      "## The components",
      "",
      "One line each. **Before you place one, read its file**, `reference/components/<Name>.md`: its props, what it sends and an example as a tag. Read only the ones your page uses, and never guess a prop.",
      "",
      elementIndex(),
    ]
).join("\n");

const skill = [
  "---",
  "name: surfaces-html-pages",
  "description: Draft. Use when someone wants a data page with a layout or look of its own (an editorial report, a branded dashboard, a page that mixes prose and live figures). You write the page as plain HTML and CSS and place Surfaces UI components in it as elements, `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>`. The components are listed here one line each; each has a reference file to read before use.",
  "---",
  "",
  body.replace(POINTER, "Names and props are the catalog's (the list under \"The components\" below, and one file for each in `reference/components/`)"),
  "",
  SCRIPTS,
  index,
].join("\n");

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, "reference/components"), { recursive: true });
writeFileSync(path.join(out, "SKILL.md"), `${skill.trim()}\n`);
writeFileSync(path.join(out, "reference/looks.md"), looksFile!);
for (const name of names) writeFileSync(path.join(out, "reference/components", `${name}.md`), `${elementDocs(name).replace(/^### /, "# ")}\n`);
const sizes = names.map((n) => elementDocs(n).length).sort((a, b) => a - b);
console.log(JSON.stringify({ out, skillChars: skill.length, components: names.length, componentFileChars: { median: sizes[Math.floor(sizes.length / 2)], largest: sizes.at(-1), total: sizes.reduce((a, b) => a + b, 0) } }));
