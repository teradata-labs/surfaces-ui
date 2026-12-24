import { THEME_REQUEST_FIELDS } from "@surfaces-ui/tokens";

/**
 * The look of each example page, one line of theme settings. Every value is a real setting (`design-guide.test.ts`
 * runs each through `checkThemeRequest`), and no two share a preset and a typeface.
 */
export const DESIGN_GUIDE_EXAMPLES: readonly { subject: string; theme: Record<string, unknown> }[] = [
  { subject: "Wall monitor (dark, dense)", theme: { preset: "Ink", mode: "dark", accent: "teal", neutral: "slate", typeface: "IBM Plex Sans", scale: "compact", density: "compact", layout: "dashboard" } },
  { subject: "Finance report (serif)", theme: { preset: "Sand", neutral: "warm", typeface: { display: "Fraunces", body: "Source Serif 4" }, scale: "bold", corners: "square", seriesOrder: "Accent", layout: "editorial" } },
  { subject: "Race results (condensed)", theme: { preset: "Berry", accent: "red", neutral: "plum", typeface: { display: "Barlow Condensed", body: "Hanken Grotesk" }, scale: "bold", corners: "square", layout: "dashboard" } },
  { subject: "Support queue (compact)", theme: { preset: "Mono", accent: "orange", neutral: "pure", typeface: "Archivo", scale: "compact", density: "compact", layout: "dashboard" } },
  { subject: "Clinic (calm, soft)", theme: { preset: "Harbor", accent: "blue", neutral: "cool", typeface: "Figtree", density: "comfortable", corners: "soft", layout: "dashboard" } },
  { subject: "Product landing page", theme: { preset: "Aurora", accent: "indigo", typeface: { display: "Space Grotesk", body: "Inter" }, scale: "bold", corners: "round", layout: "landing" } },
];

const SERIF = ["Source Serif 4", "Fraunces", "Newsreader"];
const CONDENSED = ["Barlow Condensed", "Saira Condensed", "Big Shoulders Display"];
const MONO = ["JetBrains Mono"];

const list = (names: readonly string[]) => names.join(", ");

/**
 * A short guide for a model that is about to write a page: how to choose its look (the theme settings) and its
 * structure (title, hierarchy, layout, words). The lists come from the theme contract, so a renamed or added setting
 * changes the guide. Generated into `docs/catalog/design-guide.md` and the `page-design` skill by `pnpm docs:gen`.
 */
export function designGuide(): string {
  const f = THEME_REQUEST_FIELDS;
  const sans = f.typefaces.filter((t) => ![...SERIF, ...CONDENSED, ...MONO].includes(t));
  return `# Page design

A page has a point of view. Settle three things, then set the theme and build to match.

1. Who reads it, and what are they deciding?
2. What must they see first: one figure, one finding or one action?
3. What look fits the subject? A ledger, a control room, a clinic and a launch should not look alike.

A quiet page is fine, but with a chosen typeface, neutral and density.

## The theme

A page document takes it as \`theme\`; an agent surface as \`surfaces_theme\` in \`createSurface.metadata.extensions\`. Every setting is optional.

- \`preset\`: ${list(f.presets)}.
- \`mode\`: ${list(f.modes)}. Leave it out to follow the reader. Dark only for a wall monitor or on request; keep data colours few.
- \`accent\`: a hue name (gray, red, orange, amber, green, teal, blue, indigo, purple, pink, brown) or a hex colour.
- \`neutral\`: the tint of the greys: ${list(f.neutrals)}, or a hex ground colour.
- \`typeface\`: one family, or \`{ "display": "...", "body": "..." }\`. Sans: ${list(sans)}. Serif: ${list(SERIF)}. Condensed: ${list(CONDENSED)}. Mono: ${list(MONO)}.
- \`scale\`: ${list(f.scales)}: how far titles and headline figures stand above body text.
- \`density\`: ${list(f.densities)}.
- \`corners\`: ${list(f.corners)}.
- \`seriesOrder\`: ${list(f.seriesOrders)}. Accent leads with the accent and a grey, for charts that should stay quiet.
- \`layout\`: ${list(f.layouts)}. Dashboard is full width and dense, editorial a centred reading measure with a large title, landing spacious bands.

Examples; do not copy one whole.

${DESIGN_GUIDE_EXAMPLES.map((e) => `- ${e.subject}: \`${JSON.stringify(e.theme)}\``).join("\n")}

One typeface, or two that clearly differ: display for titles and big figures, body for the rest. A serif suits a report, a condensed display face big numbers and short titles; mono is for code and ids only. On a dashboard the title is one line of finding, not a banner; keep \`bold\` for reports and landing pages; \`compact\` is for dense working tools only, never a page a manager reads.

## Colour

- One accent, for actions and the one thing to notice.
- Colour means something: late is red (\`danger\`), at risk amber (\`warning\`), on track green (\`success\`), done or neutral grey (\`neutral\`, \`info\` for notes); never \`negative\` or \`good\`. Set it once in one \`values\` map in the data model and bind it to every Chart and DataGrid badge.
- Colour categories only when colours are their identity (\`colorBy: "category"\`); one measure is one colour. \`splitBy\` with \`stacked\` splits a total into parts that matter.
- Mark only what passes a limit: a \`references\` line with \`emphasize\`, or a DataGrid \`rules\` entry with a \`label\`.
- A flow wants at most about 6 nodes a column and 3 columns; grey unless its nodes mean something (status), mapped in \`values\` with tones.

## Title and words

- The title states the finding with its number when the data has one ("Returns doubled in March, led by one supplier"), else it names the question, not the page. A lead paragraph gives the scope and period.
- A Chart \`title\` says what to see; \`caption\` reads it in a sentence. Sentence-case labels, verbs on buttons ("Save"), status in words as well as colour.

## Figures must agree

- Define each counted condition once, in the page's words ("late means more than 5 days past due"), print it in a caption beside the figure, and compute the headline figure and the chart from it. Define a figure shown by a headline, a chart and a sentence as a measure, named in each; where views share only a query, bind each \`sql\` to one text in the data model (\`"sql": { "@path": "/sql/late" }\`).
- Two counts that differ on purpose are named for what each counts; a chart totalling other rows than the headline says so in its title.
- Count a measure from the table that defines it (the one whose description gives the count or total), not from a detail table that lists only some of its rows. A figure covers the whole table unless its label names a period or a filter, and a control changes only the figures its label says it drives.

## Showing numbers

- Compare with bars, not tiles: largest first (\`horizontal\` for long names) or a DataGrid with \`bars\`. Sort a table by the figure the page is about, largest first, not by name. Head a status column with what it judges ("Against target, 2026"), not only the period.
- A heat map with many columns takes the full width of the page. Do not add small charts that repeat what a larger chart on the same view already shows.
- A headline figure carries context: the earlier period, its share of the whole or a one-line definition; a bare tile is a last resort. Figures with an earlier figure are Metrics with \`compare\` and a \`label\` (and \`current\`), two to eight in one Row or Column, named in a few words, never hand-built rows.
- In SQL name a null category (\`COALESCE(region, 'Unknown')\`); a null date or number is left out of the marks and noted.
- Label marks directly (\`unit\`, \`yFormat\`), not with a legend to decode; one format per measure.
- A DataGrid draws its count and total line and keeps status in view itself; leave \`footer\` and \`summary\` alone unless a report needs them off.

## Layout

- A dashboard needs no layout code: a title, a line under it, one Grid of Metrics (the first leads), then Grids of charts, most important first; headings start ruled sections.
- Filters are visible controls with a way to clear them, under the title or by the headline figures, in one Row with no explicit \`align\`, never each in its own Card or Row.
- A list shows the six to nine columns a reader scans (name or id first, status, the ranked figure); the rest belongs in the opened row. A table that must scroll keeps numbers, dates and short text in view, long text last; a detail panel's caption goes above it, not beside; a table in a card has a \`height\` of at least 400 or none.
- Filter with FilterSelect (\`display: "segmented"\` for a few choices), FilterSearch and DateRangePicker; FilterBar is a query builder for open-ended exploring, not for a manager's page.
- No empty panels: show a detail only once it has content (\`visibleWhen\`).
- Tabs are for alternative views of the same data, not to hide the main point.
- In a Form, show facts that follow from other answers as \`readOnly\` fields, KeyValue or Stat, not disabled controls. Mark each required field; the library writes the mark, so do not repeat it in the label or a sentence. A button that depends on inputs stays enabled: say what is missing with \`requires\`. A form page is one card: title, StepFlow, fields, one primary button, a fact panel only when it will be filled.
- Landing pages: a Hero with a headline under about 60 characters, one primary action and at most one secondary, and an \`aside\` of one to four key figures (one Figures with cards, not repeated below), Sections that alternate tone, Figures or Steps as proof, Faq, Plans with one highlight, one closing call to action.

One idea per section, the same units and names throughout, nothing that is neither data nor structure. Spend boldness in one place.

Before replying, check that the theme fits the subject, the title states the finding or question, one figure leads, colours carry meaning and match, each counted thing has one definition and one number, nothing is empty or repeated, and every component and prop is in the catalog.
`;
}
