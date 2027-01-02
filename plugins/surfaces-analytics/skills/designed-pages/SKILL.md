---
name: designed-pages
description: Use this when someone wants a page where the design matters as much as the data and nobody will rearrange it afterwards: a landing page, a one-pager, a designed or editorial report, an annual review, a case study, a page "that looks like" a brand or a publication. You write the page as plain HTML, with your own layout, type and prose, and place Surfaces UI components in it as tags for every chart, figure and table, so those stay accessible, themed and correct. Triggers on "landing page", "one-pager", "designed report", "make it look like", "editorial", "microsite", "a page for our customers". Not for a dashboard a person will filter and rearrange, and not for a reply in a chat.
---

# Designed pages in plain HTML

A designed page is one HTML file. The masthead, the sections, the prose and the layout are your own markup and CSS. Every chart, figure and table is a Surfaces UI tag (`<sf-chart>`, `<sf-metric>`, `<sf-data-grid>`), so it follows the chart rules, the theme, and keyboard and screen-reader support without you writing any of that.

## Which route

| The person wants | Use |
|---|---|
| A dashboard or data page to explore, filter or go on editing | the `artifact-pages` skill |
| An answer drawn inside a chat reply | the catalog the host gives you |
| A whole page where the look carries the message | this skill |

If you are unsure, ask one question: "Will someone rearrange or filter this, or only read it?" Read means this skill.

## Method

1. **Name the reader and the one thing they should leave with.** Write it as a sentence. It becomes the headline or the lead figure.
2. **Plan the look before any markup.** Decide four things and say them in one short paragraph to yourself:
   - **A theme**: the ground, one accent, a display face and a text face. Start from a built-in look when one fits the subject and name it in `surfaces.defineElements({ theme })`; change it with a theme request when the person has a brand.
   - **A masthead**: what opens the page (a kicker, a headline that states the finding, a standfirst).
   - **How a section opens**: a number, a rule, a coloured band, a question. Use the same device every time.
   - **A voice**: who is speaking, and to whom. Write every heading and caption in it.
3. **Choose the smallest display for each number**, with the `chart-standards` skill: one number is a metric, a few compared amounts are sorted bars, a trend is a line. No pie charts.
4. **Write the page.** Layout and prose are yours; every data view is a tag. Tag names, attributes and the scripts to load are in the plain HTML guide (below). A component's props are in `../artifact-pages/reference/catalog.md` under its heading: an attribute is the prop's name in kebab case, and a list or object is written as JSON.
5. **Publish it, and say what you did not check.**

## Rules

- **Colours, type and spacing come from the theme's variables** (`var(--sf-color-accent)`, `var(--sf-font-display)`, `var(--sf-space-6)`). Put the palette in the theme, never as colour values in your CSS, so light and dark both work and the charts match the page.
- **Never draw a chart, a table or a big number by hand** where a tag exists. A hand-written chart is the one part of the page with no accessibility, no text reading and no theme.
- **One lead.** The page has one largest thing. Everything else is smaller than it.
- **Vary the rhythm.** Not every row is equal columns: a wide column beside a narrow one, a full-width band, a figure that breaks the measure.
- **A chart gets a caption that says what it shows and a source line.** Number the figures in a report.
- **Layout follows the container**: fluid grids (`repeat(auto-fit, minmax(...))`), no fixed widths, and check the page at phone width in your head before you publish.
- **Keep to WCAG 2.2 AA in your own markup**: one `h1`, headings in order, text contrast from the theme's text colours, links that say where they go, and nothing that moves unless `prefers-reduced-motion` allows it.
- **Write like a person.** Headlines state findings ("Stores are still far ahead of the web"), not topics ("Channel overview"). No filler sections.
- **How much of the data you read is the person's choice.** The levels and rules in `artifact-pages` ("What you may read") hold here too, and the page's caption says which level built it.

## Where the rules for tags are

The guide to tags, with a whole example page, the scripts to load and how rows are put in the page:
https://github.com/teradata-labs/surfaces-ui/blob/main/docs/html-elements.md

When to use this route and what each route costs:
https://github.com/teradata-labs/surfaces-ui/blob/main/docs/which-route.md

Pin an exact version of each script in a page the person will keep.
