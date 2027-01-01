# Styling

Most apps need only a theme. When that is not enough, there are three more ways in, each a step further from what the library checks for you. Use the first one that does the job.

| What you want | Use | Checked for contrast |
|---|---|---|
| Your brand's colours, corners, font style and density, in light and dark | A theme | Yes |
| A different look in one part of the page | A scoped theme | Yes |
| One value the theme does not cover (a company font, a wider gutter) | A `--sf-*` variable on your own element | No |
| Room, placement or a border around one component | `className` | No |

The theme, the `--sf-*` variable names and `className` are the supported ways to restyle, and changing any of them is a breaking change. The `.sf-*` class names inside the components are not: they can change in any release. Do not write rules against them.

## A theme

A theme is a plain JSON document: a name, a palette for light and one for dark (background, surface, text, muted text, accent, text on the accent), a corner radius, a font style, a density, chart colours and code colours. Every other colour (the levels of background, label and fill, borders, focus, glass) is worked out from the palette and moved until it meets WCAG 2.2 AA contrast, so a theme you write cannot come out unreadable.

```tsx
import { ThemeProvider } from "@surfaces-ui/components";
import { presetByName } from "@surfaces-ui/tokens";
import "@surfaces-ui/components/styles.css";

<ThemeProvider initialTheme={presetByName("Harbor")} initialMode="system">
  <App />
</ThemeProvider>;
```

- **Start from a preset.** There are eight: Ink (the default), Aurora, Sand, Berry, Harbor, Moss, Mono and High contrast. Copy one and change the accent before writing a palette from scratch.
- **Looks.** Five built-in themes make a page read as a printed thing (`Broadsheet`, `Swiss`, `Zine`, `Atlas`, `Logbook`), and [looks.md](looks.md) explains the fields behind them and how to write your own.
- **Quieter charts, a data face, an outlined cell.** `chartTone` in a theme request (`muted`, `ink`) gives chart colours that lead with the accent and keep the rest quiet: dusty hues, or greys of the text first. They are checked like any set and often hold four colours where the full set holds eight; A theme whose accent is a grey has no colour to lead with, so a request for a tone there is reported in `problems` and the theme keeps its charts ([looks.md](looks.md)). `dataFace: "display"` sets a figure's label, a table's cells and a chart's axis text in the display face, and `chrome: "outlines"` draws each figure, card and table in a hairline box with no fill.
- **A report, not a dashboard.** Two more theme fields change the kind of page it reads as. `display` sets headings and headline figures in a named face (`didone`, `grotesque`, `condensed`, `old-style`, `mono`; system faces, never a font file), and `chrome: "rules"` draws every figure, card and table with lines alone where `"panes"`, the default, gives each its box. One component can be drawn that way alone with `plain` (`Metric`, `DataGrid`). Five pages over the same views, each in a look of its own, are in [docs/plans/evidence/html-elements/looks](plans/evidence/html-elements/looks).
- **Let people choose.** `ThemePicker` gives a person the presets, the accent, radius, font, density and mode, and `ThemeProvider` remembers their choice.
- **Charts keep their own colours.** `charts.light` and `charts.dark` hold the series colours (a tested set, in an order that keeps neighbours apart for colour-blind readers), one hue for magnitude and two poles for above and below. Data is drawn in these, never in the accent, so a brand colour does not make one series look special.
- **Your own named themes.** Give `ThemeProvider` your brand's themes (`themes={[acme]}`, each through `parseTheme` first) and they are chosen by name like the presets: a page's `theme` (`{ "preset": "Acme" }`), an agent's surface, and `ThemePicker`, which lists them after the built-in ones. A provider inside another keeps the outer one's. A built-in name always means the built-in theme. Outside React, pass the same list as `applyThemeRequest(request, current, { themes })` and `editPage(page, edits, catalog, { themes })`. The `ThemeSwitch` catalog component still takes the built-in names only, as its catalog entry lists them.
- **Themes from elsewhere are checked.** A theme from storage, a URL or an agent goes through `parseTheme(input, fallback)`, and an agent's request (`applyThemeRequest`) can change only what makes sense: a preset, the mode, the accent, radius, font, density, the display face, the data face, chrome, the chart tone and the chart order.
- **More contrast.** `contrast: "more"` in a theme draws it as the system's increased-contrast setting would, whatever the person's own setting.

## A scoped theme

`scope="scoped"` themes one region instead of the whole page, so a panel can be dark on a light page, or an embed can follow a host:

```tsx
<ThemeProvider scope="scoped" initialTheme={presetByName("Aurora")} initialMode="dark">
  <AnalyticsPanel />
</ThemeProvider>
```

## A variable on your own element

Every size, colour, font and timing the components use is a `--sf-*` CSS variable. A variable set on an element of yours applies to every component inside it, and beats the theme there because it is closer:

```css
.reports {
  --sf-font: "Acme Sans", system-ui, sans-serif;   /* a font the theme's four choices do not cover */
  --sf-space-4: 1.25rem;
}
```

- Set variables on your own wrapper, not on `:root`: the theme writes its own values on `:root`, and which one wins there depends on load order.
- Colours set this way skip the contrast checks a theme gets. Change colours through the theme where you can.
- The variables are listed in `themeCss` from `@surfaces-ui/tokens`, by group: `--sf-color-*` (the levels of background, label, fill and gray, the track behind segments and tabs (`--sf-color-track`), accent, borders, focus and status), `--sf-series-*`, `--sf-sequential-*` and `--sf-diverging-*` (charts), `--sf-code-*`, `--sf-font*` and `--sf-line-height*`, `--sf-space-*` (`half`, `1`, `2`, `3`, `4`, `6`, `8`: steps of 4px, or 3px in a compact theme, with `half` the smallest gap, 2px in both), `--sf-radius*`, `--sf-icon-stroke` (the weight of every icon's lines), `--sf-control-size` and `--sf-target-min`, `--sf-duration*` and `--sf-ease*`, and `--sf-glass-*`.
- The marks drawn while a component is dragged in Arrange (the line, the bars, the new column's half, the bands) and the chip by the pointer take the theme's accent. An editor whose own colour is not the page's sets `--sf-arrange-mark` and `--sf-arrange-on-mark` (what is drawn on it, such as the words "New column") on `:root` or around the surface: `:root { --sf-arrange-mark: var(--sf-color-accent); --sf-arrange-on-mark: var(--sf-color-on-accent); }` takes them from the editor's theme. No theme gives these two, so a page with a theme of its own inside does not change them. Set both, with at least 4.5:1 between them and 3:1 to the page; nothing checks a host's own.
- A collapsed `SideNav` is a strip of icons 3.5rem wide (`--sf-sidenav-strip`) where the navigation was, so you reserve no room for it. Open, it is `--sf-sidenav-wide` (16rem, and never more than 85% of what holds it); over the page it covers only what is beside it, never the window, so inside a surface it stays inside that surface. It is a flex item as tall as its row, and its panel sticks below `--sf-sticky-top`.
- A headline figure (`Metric`, and `Stat` in a page) is 26px. Set `--sf-figure-size` on it, or on anything around it, to make it the size your page wants. With `plain` it is drawn with no card, for a page that lays its figures out itself.

## A theme as a design file, for plain markup

For a small request no component does the work of (a heading and two paragraphs, a callout, three figures you already have), an agent can write plain HTML that still follows the theme. `designFile(theme)` writes the theme in the DESIGN.md format: YAML tokens in front, then prose, with every token named after the CSS variable that holds it. `checkTokenUse(markup)` then lists what will not follow the theme.

```ts
import { checkTokenUse, defaultTheme, designFile } from "@surfaces-ui/tokens";

const guide = designFile(defaultTheme);        // give this to the agent with the request
const problems = checkTokenUse(replyHtml);     // [] when every colour, size and font is a variable
```

- The file is guidance; only the check holds. Send `problems` back to the agent, each says what to write instead.
- It names about forty variables, the ones plain markup needs, not every variable of the theme. `DESIGN_FILE_VARIABLES` lists them.
- `checkTokenUse` finds a colour or a length written out, a `--sf-` variable the theme lacks, a `.sf-` class, and a named font. Pass `allow` for variables of your own.
- Anything that reads data, takes input or draws a chart is still a component's job, and the file says so.
- Not yet run against a live model: how closely agents follow the file is not measured.

## `className`

Most components take `className`, added to their outermost element. Use it for what is outside the component: its margin, its place in your grid, a width, a border around it. Do not use it to reach inside a component, since the elements and classes in there are not part of the API.

## Which stylesheet

There are two, with the same rules in each. Import one.

```ts
import "@surfaces-ui/components/styles.css";        // or
import "@surfaces-ui/components/styles.layer.css";  // the same, inside @layer surfaces
```

- **`styles.css`** is the default. Its class selectors beat element selectors, so a page's own resets and global rules (`button { … }`, `a { color: inherit }`) cannot undo the components. To override one of its rules you need a selector at least as specific, loaded after it.
- **`styles.layer.css`** puts every rule inside `@layer surfaces`. Anything your app writes outside a layer wins over it with no specificity to match, and that includes global resets, so use it only when your own CSS is written to live beside a library.

With Tailwind or another tool that uses layers, name the order once, before the imports, so your utilities win and the library still wins over the reset:

```css
@layer theme, base, surfaces, components, utilities;
@import "tailwindcss";
@import "@surfaces-ui/components/styles.layer.css";
```

A layer that is named nowhere comes after the ones that are, and later layers win, so without that line the library would beat your utilities.

## What not to do

- Hard-coded colours or sizes. Use a theme or a variable, so light, dark, density and high contrast keep working.
- Rules against `.sf-*` classes or the structure inside a component. They are not stable.
- Turning off focus outlines, or shrinking controls below `--sf-target-min`. Both are part of meeting WCAG 2.2 AA; see [accessibility.md](accessibility.md).
