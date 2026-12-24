# Styling

Most apps need only a theme. When that is not enough, there are three more ways in, each a step further from what the library checks for you. Use the first one that does the job.

| What you want | Use | Checked for contrast |
|---|---|---|
| Your brand's colours, corners, typeface, type scale, ground and density, in light and dark | A theme | Yes |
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
- **Let people choose.** `ThemePicker` gives a person the presets, the accent, radius, font, density and mode, and `ThemeProvider` remembers their choice.
- **Charts keep their own colours.** `charts.light` and `charts.dark` hold the series colours (a tested set, in an order that keeps neighbours apart for colour-blind readers), one hue for magnitude and two poles for above and below. Data is drawn in these, never in the accent, so a brand colour does not make one series look special.
- **Your own named themes.** Give `ThemeProvider` your brand's themes (`themes={[acme]}`, each through `parseTheme` first) and they are chosen by name like the presets: a page's `theme` (`{ "preset": "Acme" }`), an agent's surface, and `ThemePicker`, which lists them after the built-in ones. A provider inside another keeps the outer one's. A built-in name always means the built-in theme. Outside React, pass the same list as `applyThemeRequest(request, current, { themes })` and `editPage(page, edits, catalog, { themes })`. The `ThemeSwitch` catalog component still takes the built-in names only, as its catalog entry lists them.
- **Themes from elsewhere are checked.** A theme from storage, a URL or an agent goes through `parseTheme(input, fallback)`, and an agent's request (`applyThemeRequest`) can change only what makes sense: a preset, the mode, the accent (a hex colour, or a colour name such as `teal` or `indigo`, in which case the accent is that hue made to hold contrast on this theme's ground, with its button text readable in light and dark), radius, font, density and chart order.
- **More contrast.** `contrast: "more"` draws the theme as the system's increased-contrast setting would, whatever the person's own setting.

## Typeface, scale, ground and corners

A page of data reads best when it has a voice: a typeface for titles and one for text, titles that stand well above the text, a ground tinted to the subject, corners that match. A theme takes each as a choice from a short list the library has checked, so none of them can make a page hard to read. They are fields of a theme request (`ThemeRequest`, the `theme` of a page document, the `surfaces_theme` of a surface), and `THEME_REQUEST_FIELDS` lists every value for an agent's tool.

| Field | Values | What it does |
|---|---|---|
| `typeface` | a name, or `{ display, body }` | One name sets titles and text; `display` is for titles and big figures. Sans: Inter, Archivo, Figtree, Hanken Grotesk, IBM Plex Sans, Manrope, Space Grotesk. Condensed: Barlow Condensed, Saira Condensed, Big Shoulders Display. Serif: Source Serif 4, Fraunces, Newsreader. Mono: JetBrains Mono. It wins over `font`. |
| `scale` | `compact`, `standard`, `bold` | `standard` is the long-standing set of sizes. `bold` makes the page title (about 32 to 56px, following the width of its region), section titles and headline figures stand far above the text, which grows a pixel to 17px. `compact` tightens the top for dense tools. Nothing goes under the smallest text size. |
| `neutral` | `cool`, `warm`, `slate`, `stone`, `sage`, `plum`, `pure`, or a hex ground like `#F4EFE6` | Tints the page, the panes, the text and the secondary text in both modes and keeps the accent. A hex that cannot carry readable text is refused with a sentence. |
| `corners` | `square`, `soft`, `round` | A radius of 0, 8 or 16. It wins over `radius`. |
| `seriesOrder` | the named orders, or `Accent` | `Accent` draws the first series in the theme's accent, the second in a grey, then hues that stay apart for colour-blind readers: two series read as "this, against the rest". It follows the accent when a later request changes it. |

| `layout` | `dashboard`, `editorial`, `landing` | The shape of the page, set as `data-layout` on the themed region and expressed in CSS only. `dashboard` is the default: the full width, in panes. `editorial` is a report to be read: a centred measure (up to 72rem; the title, lead, figures, chart, table and read-out share its edges), the page's first heading large in the display face, cards drawn flat (a rule above, no fill, no box in a box), more space between the parts and prose at a reading measure. `landing` is a pitch: roomier bands, a larger opening, and, in a host that lets it, bands from edge to edge. |

A bad value is left out and reported, and the rest still apply. A page's reader is told nothing about it, since the page still draws; the agent that wrote it is told which part was left out.

Titles, section headings, the hero's title and the figures of a metric or stat are set in `--sf-font-display`, with `--sf-font-weight-display` and `--sf-letter-spacing-display`; with no `display` typeface these are the body's face, so a page that names none looks as it always did. Each typeface has its own display weight and letter spacing (condensed faces heavier, large serif titles tighter) and a fallback stack close to it in width, so a page reads properly where the file does not load. Figures and table numbers keep tabular numerals.

### Where the font files come from

No font file is part of this repository or of any package. A theme that names a typeface loads that family (its Latin subset, with `font-display: swap`) at run time from jsDelivr, at an exact pinned version of its Fontsource package, and only the families the theme names. If the file cannot load (offline, a strict content policy), the page stays readable in the fallback stack and the reader is shown nothing about it. `@font-face` rules are added to the document once per page, not once per scope.

- **`ThemeProvider` loads nothing unless the host asks**, since a library should not call a third-party host from an app that did not choose it: `fonts="cdn"` for jsDelivr, `fonts={{ base: "/assets/fonts" }}` for your own copy of the same files (the `.woff2` files from each Fontsource package's `files/`, flat, under that address; `fontFiles(face)` lists the names), or `fonts={false}` (the default). A scoped provider inside another takes its host's setting unless given its own.
- **`mountPage` and `mountApp` default to `"cdn"`**, since the script that draws the page comes from jsDelivr itself. Pass `fonts: false` or `fonts: { base }` to change it.
- Outside React, `themeFontCss(theme.typeface, "cdn")` returns the rules.

### When the page fills the window

A themed surface that fills the page would otherwise show a strip of the host's own ground around it (a dark page inside a white frame), and a band would stop where the host's own container stops. `mountPage` and `mountApp` take `ground: true` to paint the document behind the page with the page theme's ground and colour scheme, and a page that is a landing layout needs no cap or padding of its own around it (the artifact template does both). A host that mounts a `Surface` itself passes `documentGround` to its `SurfaceView` and `paintDocument` to its `ThemeProvider`, and puts no width cap or padding around a `landing` surface, so the document and the bands take the theme's ground right to the window's edges.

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
- The variables are listed in `themeCss` from `@surfaces-ui/tokens`, by group: `--sf-color-*` (the levels of background, label, fill and gray, the track behind segments and tabs (`--sf-color-track`), accent, borders, focus and status), `--sf-series-*`, `--sf-sequential-*` and `--sf-diverging-*` (charts), `--sf-hue-*` (eleven named colours, `gray` to `brown`, that a `values` map names for a category: the same in a chart and a badge), `--sf-code-*`, `--sf-font*` and `--sf-line-height*`, `--sf-space-*`, `--sf-radius*`, `--sf-icon-stroke` (the weight of every icon's lines), `--sf-control-size` and `--sf-target-min`, `--sf-duration*` and `--sf-ease*`, and `--sf-glass-*`.
- The marks drawn while a component is dragged in Arrange (the line, the bars, the new column's half, the bands) and the chip by the pointer take the theme's accent. An editor whose own colour is not the page's sets `--sf-arrange-mark` and `--sf-arrange-on-mark` (what is drawn on it, such as the words "New column") on `:root` or around the surface: `:root { --sf-arrange-mark: var(--sf-color-accent); --sf-arrange-on-mark: var(--sf-color-on-accent); }` takes them from the editor's theme. No theme gives these two, so a page with a theme of its own inside does not change them. Set both, with at least 4.5:1 between them and 3:1 to the page; nothing checks a host's own.
- A collapsed `SideNav` is a strip of icons 3.5rem wide (`--sf-sidenav-strip`) where the navigation was, so you reserve no room for it. Open, it is `--sf-sidenav-wide` (16rem, and never more than 85% of what holds it); over the page it covers only what is beside it, never the window, so inside a surface it stays inside that surface. It is a flex item as tall as its row, and its panel sticks below `--sf-sticky-top`.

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
