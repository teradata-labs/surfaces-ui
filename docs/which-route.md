# Which route to use

There are three ways to get a page of data drawn with Surfaces UI. They use the same components, the same theme and the same checks. They differ in who does the layout, and that decides how designed the page can look and what it costs to write.

| Route | Who lays the page out | Choose it when |
|---|---|---|
| **A catalog surface** (an A2UI surface or a page document) | The library. The author names components; the catalog arranges them. | An agent answers in a chat, people rearrange the page by hand, or the page must be checked whole before it is drawn. The cheapest to write and the hardest to get wrong. |
| **A custom page in plain HTML** ([html-elements.md](html-elements.md)) | The author, in HTML and CSS, with components placed as tags (`<sf-chart>`, `<sf-metric>`). | The layout is the point: a report, a landing page, a one-off that should not look like a dashboard. A whole file or artifact, never a chat reply. |
| **Your own React** | The author, in JSX around `@surfaces-ui/components`. | You are building an app and want the same freedom as the HTML page inside it. |

If you are not sure, start with a catalog surface and give it a look (below). Move to a custom page when you find yourself wanting something the catalog has no component for.

## What each route gives and costs

| | Catalog surface | Custom page in plain HTML | Plain HTML with no components |
|---|---|---|---|
| Layout, type and words | The catalog's | Yours | Yours |
| Charts, tables, filters, accessibility | The library's | The library's | Yours to write and to get right |
| Can be drawn inside a chat reply | Yes | No | No |
| A person can rearrange it afterwards | Yes | No | No |
| Checked before it is drawn | The whole page | Each tag's props | Nothing |
| Output an agent writes for one page | About 2,300 tokens | About 5,400 tokens | About 7,600 tokens |
| Accessibility findings on nine pages | 0 | 0 | 24 |

The last two rows are from one small run: one model (Claude Sonnet), three briefs (a report, a landing page, a dashboard), three runs each, with output tokens estimated from the length of the reply. Read them as a ratio, not a benchmark.


### How the pages were judged

Nine pages per route were scored blind, three at a time for one brief, from 1 to 5, by two reviewers per comparison (18 reviews). The reviewer was a model (Claude Sonnet), so read these as a direction, not a measurement.

| | Catalog surface | Custom page in plain HTML | Plain HTML with no library |
|---|---|---|---|
| Looks designed for its subject | 2.4 | 3.9 | 4.7 |
| Reading order | 3.2 | 4.3 | 4.4 |
| Charts and figures | 3.2 | 3.9 | 4.1 |
| Finish (nothing cut off or overlapping) | 2.8 | 3.9 | 3.7 |
| Chosen to ship, of 18 | 0 | 8 | 10 |

A catalog surface is the cheapest and the safest, and the plainest: it was never the page a reviewer chose. Giving it a lead figure, numbered figures, bars over written numbers and, on the landing page, live charts through the pages catalog moved its scores by a few tenths and no further. What reviewers marked it down for was the page, not the parts: a headline far larger than anything under it, no bands or rules between sections, figures spread across the full width, and steps, questions and footers left as plain text. When how the page looks is what matters, write a custom page in plain HTML; it kept the catalog's zero accessibility findings.
### What a follow-up change costs

In a chat, the page is changed after it is drawn. Each route was given its own drawn page and one request ("add a section on causes"), nine times per route.

| | Catalog surface | Custom page in plain HTML | Plain HTML with no library |
|---|---|---|---|
| The change was made and passed its checks | 9 of 9 | 9 of 9 | 9 of 9 |
| Accessibility findings after the change | 0 | 0 | 5 |
| Size of the first draw, characters | 6,300 | 16,100 | 22,800 |
| Size of the change, characters | 1,650 | 18,400 | 25,200 |
| The change as a share of the first draw | 26% | 115% | 111% |

A catalog surface sends only the components that changed, 3 to 6 of a page's 18 to 38, and cannot alter the rest. An HTML page has no such form: the whole file is written again for every change, so the cost of a conversation grows with every change. This table is one change per page; the next is a conversation of five.

### A conversation of five changes

Three briefs (a report, a landing page and a dashboard) were each drawn and then changed five times in a row, twice per route: 18 sessions and 108 pages. The changes add a section, add a date filter, remove a chart, reword and reorder. The three kinds of result are kept apart.

**Does it still work after each change**

| | Catalog surface | Custom page in plain HTML | Plain HTML with no library |
|---|---|---|---|
| Checks passed on the first draw | 28 of 28 | 28 of 28 | 23 of 28 |
| Checks passed across the five changes | 34 of 34 | 34 of 34 | 27 of 34 |
| Earlier checks broken by a later change | 0 | 0 | 0 |
| Accessibility findings, all 36 pages | 0 | 0 | 18, on 12 pages |
| Replies the catalog or an HTML parser refused | 0 of 36 | 1 of 36 | 0 of 36 |
| Replies with a button that does nothing on a page with no agent | 12 of 36 | 0 of 36 | 0 of 36 |

- The custom page's numbers are with the date filter fix in [#378](https://github.com/teradata-labs/surfaces-ui/pull/378). Before it, a date filter added by the third change blanked every chart and figure on the dashboard: 30 of 34, with 24 earlier checks broken on 6 pages. The fault was the library's, not the route's or the model's, and the pages were redrawn from the same replies.
- The catalog's 12 are its two landing page sessions, at every turn. Each call to action is a `Button` that sends an event back to the agent, as the catalog's prompt says a button does. In a chat that is right: the agent hears it. On a page saved and shown with no agent, pressing it does nothing, and no later change altered it. A page meant to stand alone needs a link or a function in its place (`openUrl`, `setValue`); nothing in the brief said which kind of page this was. `unheardEvents` finds such buttons.
- Two checks were dropped for every route as the checker's faults: one asked the landing page for five rewards where the data holds four, and one counted a chart's own table as a table left on the report.
- One plain HTML report showed "The summary could not load" from its first draw through all five changes. Nothing told the model, so it was never repaired.

**What it costs**, in characters written by the model, mean of six sessions per route. Dollars and seconds were not metered.

| | Catalog surface | Custom page in plain HTML | Plain HTML with no library |
|---|---|---|---|
| First draw | 4,486 | 10,148 | 19,970 |
| Each change, mean | 1,077 | 12,364 | 25,310 |
| Whole session | 9,869 | 71,966 | 146,521 |
| Whole session, against the catalog's | 1× | 7.3× | 14.8× |
| Whole session, against its own first draw | 2.2× | 7.1× | 7.3× |
| Prompt read at the fifth change | 80,372 | 178,540 | 140,451 |

A surface's change stays the same size however long the conversation runs (between 820 and 1,310 characters at each of the five turns), and a surface was never sent again whole. An HTML page is written again whole at every turn, and the page so far is read again with it. The catalog's prompt is the largest part of what a surface reads; plain HTML starts smallest, at 19,051 characters, and passes the catalog by the third change.

**How it looks** was not judged on the changed pages.

**The landing page again, with this prompt.** The two catalog landing page sessions above used the site catalog's prompt as it was before the look section and the figure components. Run again with the prompt as it is now, the floor is the same (every check passed at every turn, nothing broken by a later change, no accessibility findings, and the same buttons that send an event). What changed is the page: both first draws now set a theme, and between them use `Stat` six times, `BarList` twice, a `Figure` and a `Footer`, none of which the earlier two did. A whole session was 10,935 characters against 10,543, and the prompt it reads is 16% longer (46,887 characters against 40,287).

What this does not show: two sessions per brief is a small sample, and the checks are the harness's own. On changes that only add something, the custom pages changed 0 to 4 other lines; plain HTML changed 3 or fewer in eight of ten and rewrote existing chart code in the other two. Only three of those differences were read in full.

## Making a catalog surface look designed

A surface with no theme of its own comes out as a plain dashboard in the host's theme. That is right for an answer in a chat, and it is the wrong default for a page of its own. Four things change it, and the catalog's prompt asks an agent for each (the section called "The look"):

1. **A theme for the subject.** A surface takes a theme request in the `surfaces_theme` extension of `createSurface`'s `metadata`; a page document takes the same request as `theme`.

   ```json
   { "preset": "Harbor", "accent": "#1F4E79", "display": "condensed", "chrome": "rules", "chartTone": "muted" }
   ```

   | Field | What it sets |
   |---|---|
   | `preset` | A built-in theme by name: a preset, or one of the five [looks](looks.md) |
   | `accent` | One hex colour for buttons, links and the first chart colour. One too faint to read is moved, and the page says so where the mode it was moved for is the one drawn. |
   | `display` | The face of headings and headline figures: `body`, `didone`, `grotesque`, `condensed`, `old-style`, `mono` |
   | `chrome` | `panes` gives each figure, card and table a filled box; `rules` draws them with lines alone; `outlines` gives each a hairline box |
   | `chartTone` | The chart colours beside the accent: `full`, `muted` or `ink`. A quiet tone holds fewer colours. |
   | `mode`, `radius`, `density`, `font`, `dataFace` | Light or dark, corner radius, spacing, the body font, and whether labels and table cells take the display face |

2. **A `Masthead` and `SectionHead`s**, on a dashboard as much as a report. A landing page opens with a `Hero` and sets its parts in `Section`s; their headings take the theme's display face, and a `FeatureGrid`'s tiles follow its chrome.
3. **Filters that show their choices.** A `FilterSelect` is a dropdown unless asked: `display: "segmented"` draws up to six choices as one bar, and `multiple` draws them as chips.
4. **Fewer boxes.** A `Card` sets one thing apart. A page with every figure in a card reads as a template.

Left to itself a model settles on one look for every subject (in our runs: the Swiss look, a grotesque face and rules). If pages should differ, or should match a brand, name the theme in the request or pass a theme of your own to the host (`ThemeProvider`'s `themes`); the prompt tells the agent to use a theme it is given and change nothing in it.

## What a catalog surface cannot do yet

These need a component the catalog does not have, so a prompt cannot get them. If a page needs one, write a custom page.

- A footnote at the foot of the page. (A numbered caption under a chart is `Figure`.)
- A layout that is not rows and columns: text set beside a chart at its own measure, a figure that breaks the grid.
- Any markup or CSS of the author's own. Nothing outside the catalog is drawn in a surface.

## For an agent

- In a chat, or when a person will go on editing the page: a catalog surface, with the `artifact-pages` skill for a page document.
- For a whole page where the design matters and nobody will rearrange it: a custom page, written as [html-elements.md](html-elements.md) says. Plan the look first (a theme, a masthead, how a section opens, a voice), put the palette in a theme, and write CSS with the theme's variables only. The plugin's `designed-pages` skill holds this method and is what a request such as "make a landing page" or "a designed report" reaches.
- Never plain HTML with hand-written charts where a component exists: it costs the most to write and is the only route where accessibility is not handled for you.
