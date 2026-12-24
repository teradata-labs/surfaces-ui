# Catalog components as HTML elements

Status: a spike, built and run in Chromium, in a Claude artifact, and by two fresh sessions writing pages from the draft skill alone. Not released, not in the plugin.

## The question

Does React hold a model back from designing freely in plain HTML, and is rebuilding the components in HTML and JavaScript worth it?

React is not the limit. A model never writes React here: it writes a document against the catalog, and the catalog's layout components (Column, Row, Grid, Card, Tabs) are the only layout it has. A rewrite of about 33,500 lines of components would leave that exactly where it is. What frees the layout is letting the page's own HTML do it, with the same components placed in it.

## What was built

`surfaces.defineElements(options)` in `@surfaces-ui/page` (`packages/page/src/elements.tsx`). Every catalog component that does not lay other components out gets a custom element: `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>`, `<sf-filter-bar>`, `<sf-pivot-table>` and the rest, named from the catalog, with attributes read by each prop's own schema. Nothing is defined twice (rule 5).

- **One surface, many places.** Every element on the page is a child of one hidden root component of one surface, drawn into its own element. So they share a data model, a `FilterBar` or a chart's `select` drives every view bound to the same path, and each element is checked against the catalog before it is drawn. `SurfaceView` is unchanged and has no new way in.
- **The page's own script can join in.** `setData(path, value)` writes the shared model and an `sf-data` event reports it, so a control written in plain HTML filters the charts. `sf-action` and `sf-problem` carry events and refusals.
- **The theme covers the document**, so the page's own CSS uses the same `--sf-*` variables as the components, in light and dark.
- **A page can add components of its own.** `components: { RouteMap: { props, required, draw } }` gives `<sf-route-map>`: props written as JSON Schema, checked like a catalog component's, with a binding accepted wherever a value is, and `draw(box, props, api)` in plain DOM (or `render` in React). It joins the same surface, so it reads and writes the same data model. It is drawn again only when the values of its own props change. It holds no other elements.
- **Sort, filter and page stay in SQL** (rule 2): the elements are the same components over the same `DataSource`.

Cost: one file of about 390 lines. A page's own components added no schema library to the script (JSON Schema is read by what the catalog already carries). The page script is 456 KB gzipped with it (budget 460); its size before was not measured in this change.

## What was run

`docs/plans/evidence/html-elements/ferry.html`, a season report laid out by hand: a serif headline, a "departures board" that is a component of the page's own (`<sf-departures>`, plain DOM, bound to the filter list), three metrics, two charts and a grid inside a `<details>`. In Chromium from `file://`, with no console errors or refusals:

- Pressing a route on the board filtered the metrics, both charts and the grid; pressing a bar did the same and the board followed.
- Dark mode and 390 px width (`desktop-dark-route-chosen.png`, `phone-light.png`).
- From the keyboard, Enter on a route filtered the views and the focus stayed on that route. The demo's `draw` puts the focus back itself; see finding 6.
- Unit tests in jsdom (`elements.test.tsx`): attribute reading, a refused prop shown as a notice in its element, the shared model, a changed attribute and an element added later; a component of the page's own drawn, refused on a wrong or unknown attribute, writing the model, not redrawn by an unrelated write, and the definitions that are refused.

Axe (WCAG 2.2 AA tags) found no violations on the ferry page in light and dark at 1280 and 390 px. Not run: the connected script (a live database), axe on the two trial pages, and `pnpm eval:apps` comparing it with a page document.

## What the spike showed is missing

1. **Components bring their own boxes.** Done for the summary figures: `plain` on `Metric` and `Stat` (a catalog prop, so `<sf-metric plain>`) draws the label and the number with no card, and the page sizes the number with `--sf-figure-size`. `Sparkline` already had no box. The other components still draw as they do in a dashboard.
2. **Chart colours did not follow the palette.** Done: a theme given with no `charts` takes the tested series order that leads with its accent's hue (`chartColorsNear`), so the demo's teal page has teal bars. It picks among the six tested orders; it does not make colours from the accent, so a red or yellow accent gets its nearest order, not its own hue.
3. **One typeface choice.** `Theme.font` is one of four. A display face is the page's own CSS today, which works, but it is outside the theme.
4. **An element cannot sit inline.** It is a container (`container-type: inline-size`), so a live figure inside a sentence is not possible yet. That is the layout a page document can least do and the one people will ask for first.
5. **JSON in attributes is awkward.** `y='[{"column":…}]'` works and a model writes it correctly, but shorthand for the common case (`y="passengers:sum"`) would cut mistakes. Measure before adding.

6. **A page's own component is unchecked past its props.** Its `draw` replaces what it drew, so a control inside it loses keyboard focus on every redraw unless the page puts it back. Nothing themes it, and no accessibility check covers it. The skill has to say so, or `draw` needs a way to update in place.

## The blind trial: can a model use it from the skill alone

Two fresh sessions were each given the draft skill, the catalog reference and a brief, and told to read nothing else in the repo. Pages and screenshots are in [evidence/html-elements/trial](evidence/html-elements/trial).

- **A library's annual report** (`library.html`): serif on paper in one oxblood colour, a shelf of book spines as the branch picker (its own component), three plain figures, two charts, a pivot as the ledger. Everything follows one filter list, written by the shelf or by a bar.
- **A grid operator's duty desk** (`grid.html`): monospace, ruled bays, amber on near-black, six readouts, five charts in four kinds, a bullet graph, a data grid with rules, and two components of its own (a day stepper and a channel picker) that write one filter list per table.

Both drew with no console error, at 1280 and 390 px, in light and dark, and both filtered when pressed. Neither looks like the other, like the ferry page, or like a dashboard from a page document. Neither session broke a rule of the skill to get there. So the answer to the question at the top is yes: with elements placed in its own HTML, a model makes a page with a look of its own, and the data work stays ours.

What they could not find out from the skill, now written into the draft:

- **The variable names.** Both guessed, got some wrong with no warning, and dumped the page's custom properties to find them. This was the largest gap.
- **The page's source runs only `SELECT * FROM <table>`**, and its refusal shows inside the element but not in the console or as `sf-problem`.
- **The `tables` option, the values `font` and `density` take, how the mode is chosen, and that `body` is not painted.**

What the library does not do, found by the trial and not fixed:

7. **An `eq` filter on a date column matches nothing, silently.** ISO text in the rows is held as a date; the filter's value stays text. Every view went to "No data" with no notice. The fix belongs in `memoryDataSource`.
8. **A refused query is not a problem event.** A `WHERE` on source `"page"` drew its message in the metric and nothing else heard of it.
9. **Chart colours were the loudest thing on a quiet page.** Done after the trial, see "Charts in the page's own colour" below. As found: An oxblood accent got orange bars with teal and purple beside them; an amber accent got an orange a step away from its own. Nearest tested order is not what either design wanted: one wanted its own hue and muted companions, the other wanted a colour per meaning (wind, solar, hydro, diesel). Both are against the rule that series colours are a tested set, so this is a decision, not a bug.
10. **No colour by meaning**, no unit on a metric, no month names for a grain's labels (`2026-01`), no way to drop a time chart's zoom slider, and the metric's number cannot take the page's display face.
11. **Prose cannot follow the data.** No figure inline in a sentence (finding 4), so both pages' words are fixed while the views filter.

## Charts in the page's own colour

Built after the trial, to see what happens. A theme given with no `charts` now leads with its accent itself (`chartColorsFrom` in tokens): the first series and the magnitude ramp are the accent, moved in lightness only until a mark is 3:1 on the theme's surfaces, and the companions are hues from the tested set, searched for an order that passes every error the series check has, in both modes. A grey, or an accent nothing passes with, falls back to the nearest named order. The catalog's `Chart` also takes `splitSlots`, which the component already had, so wind is the same colour in every chart.

The two trial pages were redrawn with no change to their HTML (`trial/library-own-hue.png`, `trial/grid-own-hue.png`): the library's bars and first line are its oxblood, the grid's are its amber, and the heatmap's ramp follows. Companions are still vivid (teal and purple beside oxblood); muting them is not done, and would need its own check for telling them apart.

This bends the rule that series colours are never made from the accent. What keeps it honest: only the first colour is the page's, the rest are the tested hues, and the set must pass the same check the named orders pass. Warnings for red-green colour blindness are not searched away.

## State

Probed in Chromium on the ferry page (24 December 2026):

- **Held:** a grid sorted by a header stays sorted when a route is chosen. An element added to the document later joins the one model and draws with the filter as it stands. A changed attribute redraws that element only. A removed element leaves the rest working.
- **Not kept:** everything is gone on reload. Nothing is written to storage or the address, and in an artifact a republish reloads the page for whoever has it open. `claude.hot` is not wired.
- **Two copies of one choice.** The grid trial kept its pickers' state at `/sel` beside the filter lists, and left the chart's `select` out because the two would disagree. The model has no derived values, so a page that wants one choice shown two ways has to write one list and read it everywhere. The skill now says so.
- **A draw owns no state.** A page's own component is redrawn from its props; anything it held in its DOM (focus, scroll, typed text) is the page's to put back (finding 6).
- **Writes from outside** go through `setData`; a person's own writes win over data handed in at the start, by design. Tested in jsdom, not probed here.
- **Not looked at:** two tabs, undo, and a model large enough for every write to be slow (each write re-renders the one surface).

## In a real Claude artifact

The ferry page was made a Claude artifact on 24 December 2026, with the page script and stylesheet built from this branch as the artifact's own files and ECharts 6.1.0 from jsDelivr. In the desktop app's artifact pane it drew in dark mode with the same figures as the local runs: the page's own `<sf-departures>`, three plain metrics, both charts. Not done: pressing a control there (the pane was read by screenshot only), the phone app, and the connected script.

## Five looks from one set of views

The question: how much of a page's look is the masthead, the sections and the headings, with the data views held the same. One table of made-up rows (`looks/data.js`, a roaster's wholesale year) and the same seven views on every page: three plain metrics, a line chart, a bar chart, a split line chart, a data grid and one control of the page's own. `plain.html` has no masthead or sections and is the baseline. Four fresh sessions each wrote one page from the draft skill and a paragraph naming a look: `broadsheet.html` (a nameplate, stories with kicker, deck and byline, column prose), `swiss.html` (one enormous word, hanging numerals on a twelve-column grid), `zine.html` (a block of accent in a slab face, butted ink-bordered panels with tabs) and `atlas.html` (dark, "plates" with margin sidenotes, italic headings). All drew at 1280 and 390 wide with no console error and the same three figures. Screenshots are beside them.

What it showed: the five pages do not look related, so the page's own HTML carries the look. What stayed the same on every page, named by all four writers unasked:

1. The data grid was the one box: filled header and footer, striped rows, an outer edge, a query time. **Fixed**: `plain` on `DataGrid`.
2. A metric's number could not take the page's display face or weight. **Fixed**: `--sf-figure-font` and `--sf-figure-weight`.
3. The companion chart colours are vivid on every palette (teal, violet, green beside a press red, a brass). Not fixed.
4. Chart furniture is fixed: the first month tick reads "2026", four lines get a top legend where the catalog says they are labelled at their ends, grid lines and axis type cannot be changed, and month ticks thin unevenly at 390. Not fixed.
5. A figure too wide for its cell breaks mid-number. Not fixed; the pages sized it down.
6. A grid's date column prints with a time, and hiding it adds "Show 1 hidden column" to the footer. Not fixed.

**A look in the theme.** The first two fixes were per element, so they became two theme fields: `display` (a named face for headings and headline figures) and `chrome` (`panes` or `rules`). The four pages now name both in their themes and carry no `plain` and no figure face of their own, and draw as before. `looks/document.html` is the same views as a page document with no HTML of its own, its look from `theme: { preset, accent, radius, font, display: "didone", chrome: "rules" }`: the JSON route gets the display face and the rules, and none of the furniture. That is the line between the two routes: a theme carries palette, faces and chrome anywhere; a masthead, sections and voice need the page's own HTML.

**What a look is.** Settled as three parts (`skill-draft/reference/looks.md`): a theme, which the library checks and which works on every route; furniture (masthead, section device, headings, captions), which is the page's own HTML and works only there; and a voice. The four pages are its worked examples, named in the skill and not built into the library. A look asked of a page document or a chat surface is its theme alone, and the skill says so.

**The look write-up, used cold.** A fresh session given the skill, `looks.md` and one example page wrote a sixth page for another subject (`looks/observatory.html`, an observatory's year) with a look of its own, "Red lamp log": a ruled form for a masthead, log entries hung on a margin rule, nearly flat mono headings. It used the theme's `display` and `chrome` and no `plain`, its first draft drew with no refusal, and it had no console error at 1280 and 390, light and dark, with a filter on. It named fourteen places it guessed; the ones that were gaps in the skill are fixed there (the display variable missing from the list, who sets the heading face, a bare attribute for true or false, what `rules` does to a figure, column widths, what `select` and a hidden column add, what `compact` changes, when to fix the mode). What the theme could not do for it: mono in table cells and axis labels without making the prose mono, a ruled cell around a figure, and the later series colours.

**The three it could not do, done.** `chartTone` (`muted`, `ink`) quietens the colours beside the accent, checked like any set and holding about four colours; `dataFace: "display"` takes the display face to labels, table cells and chart text; `chrome: "outlines"` draws a hairline cell. The observatory page now uses all three, the Swiss page `ink`, and the broadsheet and the page document `muted`; each drew with no console error. Greys are told apart by lightness alone, so a chart of greys leans on its end labels or legend.

Not run on these pages: the region control pressed (the broadsheet only), dark mode on the three light pages, axe.

## The safety boundary

A page document holds no handler and no script, which is why one from an agent or from storage is safe to draw anywhere. An HTML page is the opposite: it is a script-bearing document a model wrote. So this mode is for a whole document in a frame of its own (a Claude artifact, a file, an MCP frame, a site page), never inline in a chat thread or inside `SurfaceView`. The rule "nothing outside the catalog is drawn" still holds inside each element; it says nothing about the HTML around them, and nothing here adds a raw-HTML component to the catalog.

What is given up outside the elements: checks on the page's own markup. Accessibility, contrast of hand-picked colours (unless they come from the theme), and responsiveness of the page's own layout depend on the skill and on checking the result.

## Anthropic's frontend-design skill

Read at version 1.1.1 (the `frontend-design` plugin in Claude's official marketplace, Apache-2.0). It is one `SKILL.md` of about 1,300 words: no scripts, no templates, no components. It is a method and a list of habits to avoid, not a design system.

| What it says | Use here |
|---|---|
| Two passes: a plan (4 to 6 named colours, typefaces and roles, a layout idea with ASCII wireframes, principles), reviewed against the brief, then the build | Take it whole. The plan's colours are exactly a `Theme` palette (six per mode), so the plan lands in `defineElements({ theme })` and the library keeps it readable. This is the best fit between the two |
| Ground the design in the subject | Take it. For a data page the subject is the data's domain; the skill draft says so |
| Habits that mark a generated page: identical rounded cards, all-caps eyebrow labels, monospace for small labels, numbered markers on what is not a sequence, a single accented word | Take as a review list. It caught two in our own demo (monospace pier labels, removed; metric cards, finding 1). Our components should not force any of them |
| One orchestrated motion at most, reduced motion respected | Already our rule 10 |
| Quality floor: responsive, visible focus, accessible | Ours is stricter and tested (WCAG 2.2 AA, `--sf-target-min`); ours wins inside elements, and the skill draft restates it for the page's own controls |
| Critique with screenshots, remove one thing | Take it, and make it concrete: the `sf-problem` event and console warnings are what to read |
| Copy: plain verbs, sentence case, say what a control does, errors that direct | Same as ours. Nothing to add |
| "Take aesthetic risk", typefaces chosen per brief, colour as named hex values | Limit it. Inside a chart `chart-standards` wins (no decoration, bars from zero). Hex values belong in the theme only (rule 4). Web fonts may not load in an artifact, so a display face is a system stack unless the host allows one |
| Confirm the subject with the client before designing | Only when the request gives no data. With a table in hand the subject is known |

**How to use it: compose, do not copy.** Skills load side by side. Our skill owns the constraints (elements, theme, data rules, what was read) and says: if a design skill is loaded, follow its two passes and put the palette in the theme. Copying its text in would go stale at its next version and is not ours to restate. It must not be required either: the plugin's skills have to work alone.

What it does not give us: anything about data display, tables, filters, or density. `chart-standards` and `dashboard-design` stay the authority there.

## Next steps, in order

1. Done: the plain figures and chart colours that follow the accent (findings 1 and 2).
2. Run the demo in a real Claude artifact, and with `surfaces-connected.js` over a database.
3. Ship the skill (`docs/plans/evidence/html-elements/skill-draft/SKILL.md`) in `surfaces-analytics` only after a release carries `defineElements`, since its template pins a published version. Generate the element reference from the catalog with `pnpm docs:gen`.
4. Give a fresh agent only the skill and three briefs, as was done for `artifact-pages`, then `pnpm eval:apps` with an HTML arm: refusals, axe violations and whether the page is told apart from a catalog page.
5. Decide on inline elements and attribute shorthand from what step 4 shows.
