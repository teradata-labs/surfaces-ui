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

A page has a point of view. Before writing the document, settle three things, then set the theme and build to match.

1. Who reads it, and what are they deciding?
2. What must they see first: one figure, one finding or one action?
3. What look fits the subject? A ledger, a control room, a clinic and a product launch should not look alike.

A quiet page is a valid choice, but still a chosen typeface, neutral and density, not the unset defaults.

## The theme

A page document takes it as \`theme\`; an agent surface as \`surfaces_theme\` in \`createSurface.metadata.extensions\`. Every setting is optional and checked; an unreadable choice is refused.

- \`preset\`: ${list(f.presets)}.
- \`mode\`: ${list(f.modes)}. Leave it out to follow the reader. Dark only for a wall monitor or a reader who asked; keep data colours few.
- \`accent\`: a hue name (gray, red, orange, amber, green, teal, blue, indigo, purple, pink, brown) or a hex colour.
- \`neutral\`: the tint of the greys: ${list(f.neutrals)}, or a hex ground colour.
- \`typeface\`: one family, or \`{ "display": "...", "body": "..." }\`. Sans: ${list(sans)}. Serif: ${list(SERIF)}. Condensed: ${list(CONDENSED)}. Mono: ${list(MONO)}.
- \`scale\`: ${list(f.scales)}: how far titles and headline figures stand above body text.
- \`density\`: ${list(f.densities)}.
- \`corners\`: ${list(f.corners)}.
- \`seriesOrder\`: ${list(f.seriesOrders)}. Accent leads with the accent and a grey, for charts that should stay quiet.
- \`layout\`: ${list(f.layouts)}. Dashboard is full width and dense; editorial is a centred reading measure with a large title; landing is spacious bands.

Examples, each for a different subject. Do not copy one whole.

${DESIGN_GUIDE_EXAMPLES.map((e) => `- ${e.subject}: \`${JSON.stringify(e.theme)}\``).join("\n")}

Use one typeface, or two that clearly differ: a display face for titles and big figures, a body face for the rest. A serif suits a report to be read, a condensed display face suits big numbers and short titles, mono is for code and ids only. Use \`bold\` for reports and landing pages, where the title and lead figure should dominate; \`compact\` is for dense working tools only, never a page a manager reads.

## Colour

- One accent, for actions and the one thing to notice.
- Colour means something: late is red (\`danger\`), at risk amber (\`warning\`), on track green (\`success\`), done or neutral grey (\`neutral\`; \`info\` for notes); never \`negative\` or \`good\`. Set it once in one \`values\` map in the data model and bind it to every Chart and DataGrid badge, so a status looks the same everywhere.
- Colour categories only when the colours are their identity. One measure is one colour; \`colorBy: "category"\` is for that case. \`splitBy\` with \`stacked\` splits a total into parts that matter.
- Mark only what passes a limit: a \`references\` line with \`emphasize\`, or a DataGrid \`rules\` entry with a \`label\`. If everything is highlighted, nothing is.
- A flow chart is grey unless its nodes are mapped: map the status nodes in \`values\` with tones.

## Title and words

- The title states the finding with its number when the data supports one ("Returns doubled in March, led by one supplier"). Otherwise it names the question, not the page. A lead paragraph gives the scope and period.
- A Chart \`title\` says what to see; \`caption\` reads it in a sentence.
- Sentence-case labels, verbs on buttons ("Save changes"), status in words as well as colour.

## Figures must agree

- Define each counted condition once, in the page's words ("late means more than 5 days past due"), and print the definition in a caption beside the figure.
- Compute the headline figure and the chart from the same condition. Where views share a query, put its text in the data model and bind each \`sql\` to it (\`"sql": { "@path": "/sql/late" }\`), so they cannot differ.
- Do not state the same figures in two places.

## Showing numbers

- Compare with bars, not tiles: bars largest first (\`horizontal\` for long names) or a DataGrid with \`bars\`. 
- A headline figure carries context: the earlier period, its share of the whole or a one-line definition; a bare tile is a last resort. To show this period beside the earlier one, give the Metric a \`compare\` with a \`label\` (and \`current\`): the earlier figure is drawn beside it.
- Label marks directly with a \`unit\` or \`yFormat\`, not a legend to decode. Keep one format per measure across the page.
- A DataGrid draws its count and total line and keeps status in view itself; leave \`footer\` and \`summary\` alone unless a report needs them off.

## Layout

- Headline figures first, then charts side by side, then detail. A page with filters shows them as visible controls with a way to clear them, beside or under the headline figures, not above them.
- A list shows the six to nine columns a reader scans (the name or id that identifies the row first, status, the ranked figure); the rest belongs in the opened row.
- A reader's page filters with FilterSelect (\`display: "segmented"\` for a few choices), FilterSearch and DateRangePicker. FilterBar is a query builder for open-ended exploring; a manager's page has none.
- No empty panels: show a detail only once there is something to show (\`visibleWhen\`).
- Tabs are for alternative views of the same data, never to hide the main point.
- In a Form, show facts that follow from other answers as \`readOnly\` fields, KeyValue or Stat, not disabled controls. Mark every required field or none; if all are, say "All fields are required" once.
- Landing pages: a Hero with one promise and two to four key figures in its \`aside\`, not repeated in the first Section; Sections that alternate tone, Figures or Steps as proof, Faq for questions, Plans with one highlight, one closing call to action.

## Restraint

One idea per section, the same units and names throughout, nothing that is neither data nor structure. Spend boldness in one place and keep the rest quiet.

Before replying, check that:

- the theme was chosen for this subject, not copied;
- the title states the finding or the question, and one figure leads;
- colours carry meaning and match across charts and badges;
- each counted thing has one definition and one number;
- there is no empty panel, repeated figure or decoration;
- every component and prop is in the catalog.
`;
}
