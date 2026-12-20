# Styling

Most apps need only a theme. When that is not enough, there are three more ways in, each a step further from what the library checks for you. Use the first one that does the job.

| What you want | Use | Checked for contrast |
|---|---|---|
| Your brand's colours, corners, typeface and density, in light and dark | A theme (generated as a stylesheet for pages without React) | Yes |
| A different look in one part of the page | A scoped theme | Yes |
| One value the theme does not cover (a wider gutter) | A `--sf-*` variable on your own element | No |
| Room, placement or a border around one component | `className` | No |

The theme, the `--sf-*` variable names and `className` are the supported ways to restyle, and changing any of them is a breaking change. The `.sf-*` class names inside the components are not: they can change in any release. Do not write rules against them.

## A theme

A theme is a plain JSON document: a name, a palette for light and one for dark (background, surface, text, muted text, accent, text on the accent), a corner radius, a font style and optionally a typeface of your own, a density, chart colours and code colours. Every other colour (the levels of background, label and fill, borders, focus, glass) is worked out from the palette and moved until it meets WCAG 2.2 AA contrast, so a theme you write cannot come out unreadable.

```tsx
import { ThemeProvider } from "@surfaces-ui/components";
import { presetByName } from "@surfaces-ui/tokens";
import "@surfaces-ui/components/styles.css";

<ThemeProvider initialTheme={presetByName("Harbor")} initialMode="system">
  <App />
</ThemeProvider>;
```

- **Start from a preset.** There are eight: Ink (the default), Aurora, Sand, Berry, Harbor, Moss, Mono and High contrast. Copy one and change the accent before writing a palette from scratch.
- **Let people choose.** `ThemePicker` gives a person the presets, the accent, radius, font and their own font, density and mode, and `ThemeProvider` remembers their choice. With `level="full"` it sets everything a theme holds: its name, the page, panel and text colours of each mode, fonts for headings and code and the files to load, and more contrast. With `exports={["json", "css", "tokens"]}` it lets them take the theme away, copied or downloaded, with its contrast checks beside it. Together, a designer can build the brand theme in your own app and hand it to a developer whole.
- **Charts keep their own colours.** `charts.light` and `charts.dark` hold the series colours (a tested set, in an order that keeps neighbours apart for colour-blind readers), one hue for magnitude and two poles for above and below. Data is drawn in these, never in the accent, so a brand colour does not make one series look special.
- **Your own named themes.** Give `ThemeProvider` your brand's themes (`themes={[acme]}`, each through `parseTheme` first) and they are chosen by name like the presets: a page's `theme` (`{ "preset": "Acme" }`), an agent's surface, and `ThemePicker`, which lists them after the built-in ones. A provider inside another keeps the outer one's. A built-in name always means the built-in theme. Outside React, pass the same list as `applyThemeRequest(request, current, { themes })` and `editPage(page, edits, catalog, { themes })`. The `ThemeSwitch` catalog component still takes the built-in names only, as its catalog entry lists them.
- **Your typeface.** `font` picks a style (`system`, `rounded`, `serif`, `mono`); `typeface` adds fonts of your own for body text, headings and code, each a CSS font-family list, with that style's stack after it as the fallback. Fonts the page already loads need only their names; a theme can also bring its files as `faces`, written out as `@font-face` with `font-display: swap`, so text shows at once in the fallback:

  ```json
  "typeface": {
    "body": "\"Acme Sans\"",
    "heading": "\"Acme Display\"",
    "faces": [
      { "family": "Acme Sans", "src": "/fonts/acme-sans.woff2", "weight": "100 900" },
      { "family": "Acme Display", "src": "https://fonts.acme.com/display.woff2", "weight": "700" }
    ]
  }
  ```

  Headings and titles use `--sf-font-heading` (the body font unless the theme names one). `ThemeProvider` loads font files from your own site only, so a theme from storage or a document cannot make the page fetch from anywhere else; name other places with `fontOrigins={["https://fonts.acme.com"]}`. A font list holds names and commas only, and a file is a path on your site or an https address; `parseTheme` refuses anything else.
- **Themes from elsewhere are checked.** A theme from storage, a URL or an agent goes through `parseTheme(input, fallback)`, and an agent's request (`applyThemeRequest`) can change only what makes sense: a preset, the mode, the accent, radius, font, density and chart order.
- **More contrast.** `contrast: "more"` draws the theme as the system's increased-contrast setting would, whatever the person's own setting.

## Your own theme, generated

A theme your team writes is a JSON file, and `surfaces-tokens`, the command in `@surfaces-ui/tokens`, turns it into a stylesheet or design tokens. It starts from a preset (Ink unless `--preset` names another), lays the file over it (a whole `Theme` or any part of one, read through `parseTheme`), then the options, and checks the result the way the presets are tested: text at 4.5:1 on the page and on panes, text on the accent at 4.5:1, focus at 3:1, chart colours that can be told apart. A theme with an error is not written; `check` lists every issue and exits 1, so it can run in CI. Run it where `@surfaces-ui/tokens` is installed (`npm i -D @surfaces-ui/tokens`), or anywhere with `npx -p @surfaces-ui/tokens surfaces-tokens …`.

```bash
npx surfaces-tokens css --preset Harbor --accent "#0F62FE" --radius 6 --name Acme --out acme.css
npx surfaces-tokens css acme.json --out acme.css           # a theme file of your own
npx surfaces-tokens css acme.json --selector .reports      # one region of a page
npx surfaces-tokens css --font-family '"Acme Sans"' --heading-family '"Acme Display"'
npx surfaces-tokens tokens acme.json --out acme.tokens.json
npx surfaces-tokens check acme.json
```

In code the same are `themeCss(theme)`, `designTokens(theme)` and `checkTheme(theme)`. `--accent` is moved until it is visible on the page in both modes, as `ThemePicker` moves it; the theme's own palette is not moved, so a text colour that is too faint is an error to fix rather than something quietly changed. `ThemePicker` with `exports` does the same in your own app, and the playground's theme editor shows it.

A theme saved by an earlier release still works: `parseTheme` fills what it lacks (chart and code colours) and moves a chart order or a preset's greys that have since been retuned to their current form, keeping any colour a person chose.

## Without React

`@surfaces-ui/tokens` has the theme as files, for a page with no build step, a Tailwind project, another component library or a design tool. Each is written from the same theme as `ThemeProvider` uses, when the package is built.

| File | What it is |
|---|---|
| `@surfaces-ui/tokens/css/<preset>.css` | Every `--sf-*` variable for one preset (`ink`, `aurora`, `sand`, `berry`, `harbor`, `moss`, `mono`, `high-contrast`), with light and dark, touch targets, reduced motion, reduced transparency and more contrast |
| `@surfaces-ui/tokens/tailwind.css` | Tailwind v4 names for the variables: `bg-sf-bg-2`, `text-sf-label-1`, `border-sf-border`, `fill-sf-series-3`, `rounded-sf`, `p-sf-3`, `h-sf-control`, `font-sf`, `font-sf-heading`, `text-sf-title-2`, `font-sf-semibold`, `ease-sf-out`, `shadow-sf-glass` |
| `@surfaces-ui/tokens/shadcn.css` | shadcn/ui's variables (`--background`, `--primary`, `--ring`, `--chart-1` and the rest) set from the theme, for shadcn and other libraries that read them |
| `@surfaces-ui/tokens/tokens/<preset>.json` | The preset as design tokens (W3C Design Tokens Format, 2025.10) for Style Dictionary, Figma plugins and native apps: `color.light`, `color.dark`, `size`, `font`, `motion` |

A plain HTML page:

```html
<html data-theme="dark"> <!-- optional: without data-theme the page follows the system -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@surfaces-ui/tokens@0.12/dist/css/harbor.css">
<style>
  .card { background: var(--sf-color-bg-2); color: var(--sf-color-label-1); border-radius: var(--sf-radius); padding: var(--sf-space-4); }
</style>
```

Tailwind v4. The bridge holds no values, so load a theme too: a preset's file, your generated one, or `ThemeProvider`.

```css
@import "tailwindcss";
@import "@surfaces-ui/tokens/css/harbor.css";
@import "@surfaces-ui/tokens/tailwind.css";
```

Each utility reads the variable where it is used, so it follows the theme live: the mode, density, a scoped theme and a person's choice in `ThemePicker`. Utilities are under `sf` so they never take Tailwind's own names. Dark mode needs no `dark:` variant, since the variables change; glass is `bg-sf-glass-regular` with `[backdrop-filter:var(--sf-glass-filter)]`.

shadcn/ui. Replace the `:root` and `.dark` blocks of its `globals.css` with the bridge, and keep its `@theme inline` block:

```css
@import "@surfaces-ui/tokens/css/harbor.css";
@import "@surfaces-ui/tokens/shadcn.css";
```

Its components then take the Surfaces UI theme, and dark mode follows the theme (the system, or `data-theme`) rather than a `.dark` class. The bridge declares its names on `:root` and on every region `ThemeProvider` themes on its own, so a scoped theme reaches them too.

The files cover the presets. For your own theme, generate its stylesheet and tokens as above; the Tailwind and shadcn bridges are the same for every theme.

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
  --sf-space-4: 1.25rem;   /* a wider gutter */
}
```

- Set variables on your own wrapper, not on `:root`: the theme writes its own values on `:root`, and which one wins there depends on load order.
- Colours set this way skip the contrast checks a theme gets. Change colours through the theme where you can.
- The variables are listed in `themeCss` from `@surfaces-ui/tokens`, by group: `--sf-color-*` (the levels of background, label, fill and gray, the track behind segments and tabs (`--sf-color-track`), accent, borders, focus and status), `--sf-series-*`, `--sf-sequential-*` and `--sf-diverging-*` (charts), `--sf-code-*`, `--sf-font*` and `--sf-line-height*`, `--sf-space-*`, `--sf-radius*`, `--sf-icon-stroke` (the weight of every icon's lines), `--sf-control-size` and `--sf-target-min`, `--sf-duration*` and `--sf-ease*`, and `--sf-glass-*`.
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
