# Looks

A look makes a page of data read as a kind of printed thing: a newspaper's front page, a poster, a log sheet. The components are the same ones a dashboard uses, with the same checks. What changes is the theme and the page's own headings.

See the five built-in looks live, with a control for each field, on the [Looks page](https://surfaces-ui.com/looks/) of the playground.

Not sure whether a look on a dashboard is enough, or the page should be written by hand? [which-route.md](which-route.md) compares the routes.

## What a look is made of

A look has two halves, and they do not travel equally.

| Half | What it holds | Where it works |
|---|---|---|
| The theme | Colours, a display face, a data face, chrome, chart tone | Everywhere a theme does: a React app, a plain HTML page, a page document, an agent's surface |
| The furniture | A masthead, how a section opens, captions, the voice of the writing | Written freely where the page is yours (a React app, a plain HTML page). Everywhere else, two components: `Masthead` and `SectionHead` |

So an agent's dashboard in a chat can take a look's theme by name and get its colours, faces, rules and quiet charts. Nothing outside the catalog is drawn inside a surface, so its nameplate and section heads are the two furniture components, in one of a few tested layouts.

## The four theme fields

Each is optional, and a theme without them is a dashboard as before.

| Field | Values | What it does |
|---|---|---|
| `display` | `body`, `didone`, `grotesque`, `condensed`, `old-style`, `mono` | The face of headings and headline figures. A name, never a font string, and always a face a device already has. |
| `dataFace` | `body`, `display` | `display` sets a figure's label, a table's headings and cells, and a chart's axis and legend text in the display face too. It suits `mono` and `grotesque`. |
| `chrome` | `panes`, `rules`, `outlines` | `panes` gives each figure, card and table a filled box. `rules` draws them with lines alone. `outlines` gives each a hairline box with no fill. |
| `chartTone` | `full`, `muted`, `ink` | The colours beside the accent in a chart: the tested hues as they are, the same hues quietened, or greys of the text colour first. |

`display`, `dataFace` and `chrome` are stored in the theme. `chartTone` is a request: it writes the chart colours it makes into the theme's `charts`.

### Chart tone has a cost

A chart's first colour is the theme's accent. The colours beside it must still be told apart, including by people with red-green colour blindness, so a quiet set is searched and checked the same way the full set is. It comes out smaller:

- `full` gives seven or eight colours on the built-in themes.
- `muted` and `ink` most often give four, and at most eight.
- **Beside a quiet accent, a quiet hue may be a little deeper or paler.** A brass or a salmon sits among the dusty hues, where too few stand apart from it at their own lightness. Each hue is then also tried slightly deeper and slightly paler, still quiet and still 3:1 on the theme's surfaces. Atlas and Broadsheet get their colours this way.
- **A grey accent leads no charts.** A tone starts from a coloured accent, so on Mono and High contrast (and any theme whose accent is a grey, black or white) a `chartTone` in a request is not used: the theme keeps the chart colours it has, and `problems` says so. The same is said in the rare case where fewer than four colours can be told apart beside an accent. `chartColorsFrom`, called directly, then answers with the full tested colours nearest the accent, and `chartColorsLedBy` answers with nothing.

Use a quiet tone where no chart has more than four series. Greys are told apart by lightness alone, so name the lines at their ends or keep the legend.

## The built-in looks

Five looks are built-in themes, chosen by name like any preset.

| Name | Reads as | Display | Chrome | Chart tone |
|---|---|---|---|---|
| `Broadsheet` | A newspaper's front page: newsprint and one oxblood red | `didone` | `rules` | `muted` |
| `Swiss` | A poster: black, white and one red | `grotesque` | `rules` | `ink` |
| `Zine` | A photocopied trade zine: typewriter text on manila | `condensed` | `rules` | `full` |
| `Atlas` | A night atlas: brass on blue-black | `old-style` | `rules` | `muted` |
| `Logbook` | A log sheet: mono throughout, every figure in a cell | `mono`, with `dataFace: "display"` | `outlines` | `ink` |

Each has a light and a dark palette and passes the same contrast and chart-colour tests as the other presets.

The chart tone in the table is what each look asks for, and each gets it: its charts lead with its own accent (Broadsheet's oxblood, Atlas's brass) with the colours beside it in that tone. A test holds every built-in theme with a coloured accent to this in every tone, light and dark.

## Using a look

In a React app:

```tsx
import { ThemeProvider } from "@surfaces-ui/components";
import { presetByName } from "@surfaces-ui/tokens";

<ThemeProvider initialTheme={presetByName("Broadsheet")}>…</ThemeProvider>
```

In a page document, or an agent's surface (`surfaces_theme`), as a theme request:

```json
{ "theme": { "preset": "Logbook", "mode": "dark" } }
```

In a plain HTML page:

```html
<script>surfaces.defineElements({ theme: "Swiss", tables: { orders: rows } })</script>
```

## Making your own

Start from a preset and change fields with a theme request, or write a whole theme.

```ts
import { applyThemeRequest, presetByName } from "@surfaces-ui/tokens";

const { theme, problems } = applyThemeRequest(
  { accent: "#0B5D6B", display: "old-style", chrome: "rules", chartTone: "muted" },
  presetByName("Sand")!,
);
```

A request cannot make a page unreadable. An accent too close to a background is moved, lighter or darker, until it can be seen (3:1) there, and `problems` says so and names the colour used in its place: white on Ink gives "That accent is too faint against the light background, so #8F8F8F is used in its place there.", and dark keeps the white. Each such entry is also in `adjusted`, which sets what was changed apart from what was refused. A value that is not one of a field's choices, an accent that is not a hex colour, a chart tone on a theme whose accent is a grey, and chart colours that cannot be told apart are left out and named in `problems`.

Where a request is drawn, its problems are shown: above a surface, a page, a deck or a report (`SurfaceTheme`), beside a `ThemeSwitch`, and under the accent box of a document's Look section. `editPage`, `editDeck` and `editReport` refuse a theme edit for what a theme refuses, and keep one that was only adjusted.

A plain HTML page with colours of its own writes its theme out whole and may give `chartTone` beside it:

```js
surfaces.defineElements({
  theme: {
    name: "Harbour report", radius: 0, font: "serif", density: "comfortable",
    display: "old-style", chrome: "rules", chartTone: "muted",
    light: { background: "#F6F4EE", surface: "#FFFFFF", text: "#16202A", muted: "#55606B", accent: "#0B5D6B", onAccent: "#FFFFFF" },
    dark: { background: "#0C1416", surface: "#121C1F", text: "#E8EEF0", muted: "#9AA8AD", accent: "#5CC4D2", onAccent: "#06262B" },
  },
});
```

## Furniture as components

`Masthead` opens a page and `SectionHead` opens each part of it. Both are in every catalog, so they work in a React app, a page document, an agent's surface and as elements in a plain page.

| Component | Props |
|---|---|
| `Masthead` | `title`, `kicker`, `standfirst`, `meta` (a row of short facts), `layout`, `level` |
| `SectionHead` | `title`, `label` (a number or short label), `caption`, `layout`, `level` |

`layout` is `plain`, `broadsheet`, `swiss`, `zine`, `atlas` or `logbook`. Leave it out and each follows the theme: under a built-in look it takes that look's layout, and under any other theme it is plain.

```tsx
<ThemeProvider initialTheme={presetByName("Swiss")}>
  <Masthead kicker="Retail ledger" title="Orders" standfirst="Twelve months by channel." meta={["December 2026"]} />
  <SectionHead label="01" title="By month" caption="Stores, web and app." />
  <Chart … />
</ThemeProvider>
```

```html
<sf-masthead kicker="Retail ledger" title="Orders" layout="swiss"></sf-masthead>
<sf-section-head label="01" title="By month"></sf-section-head>
```

These are a short fixed list. A page that wants furniture nobody else has writes its own, below.

## Writing the furniture yourself

The masthead, the section device and the headings do most of the work: five pages over the same seven data views did not look related once those three changed. They are your own HTML and CSS, styled with the theme's variables so they follow the look:

A whole page written this way is a custom page: [html-elements.md](html-elements.md).

- **Headings in the display face**: `font-family: var(--sf-font-display)`, so your headings and the figures inside the components are one face.
- **Colours and spacing from `--sf-*`** (`--sf-color-text`, `--sf-color-accent-text`, `--sf-color-divider`, `--sf-space-4`), never a value of your own, so light and dark both work.
- **A figure's size** is `--sf-figure-size`, set on or above a `Metric`.

Before writing any markup, write the look down in this form:

```
Name:       one or two words
Theme:      a preset's name, or the fields above
Masthead:   what opens the page, and what it is made of
Sections:   how a section opens and how it is laid out
Headings:   face, case, weight, how fast the sizes fall
Captions:   how a figure and a table are labelled
Voice:      one line on who is speaking
```

## One component at a time

`plain` on a `Metric`, a `Stat` or a `DataGrid` draws that one component as `chrome: "rules"` would, inside a theme of panes. Use the theme field when the whole page should change, and `plain` for a single figure set into a layout of your own.

## What a look cannot change

- A chart's axis type, its grid lines, and where its legend sits.
- A table's date format.
- A hue of your own for a chart's second series. The companions are the library's tested hues or greys.
- Anything inside a component by its class name. The `.sf-*` classes are internal; see [styling.md](styling.md).
