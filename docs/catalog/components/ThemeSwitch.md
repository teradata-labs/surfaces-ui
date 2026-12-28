# ThemeSwitch

Changes how the whole page looks, at once: a built-in theme, light or dark, the accent colour, corner radius, font, density, display face, chrome or chart colours. Leave out what should stay as it is. The person sees what changed and can undo it. To style only your own surface, put the same fields in `createSurface.theme` instead.

## Props

- `preset` (optional): "Ink" | "Aurora" | "Sand" | "Berry" | "Harbor" | "Moss" | "Mono" | "High contrast" | "Broadsheet" | "Swiss" | "Zine" | "Atlas" | "Logbook"
- `mode` (optional): "system" | "light" | "dark"
- `accent` (optional): string — A hex colour for buttons, links and selection.
- `radius` (optional): number, 0 to 28
- `font` (optional): "system" | "rounded" | "serif" | "mono"
- `density` (optional): "comfortable" | "compact"
- `display` (optional): "body" | "didone" | "grotesque" | "condensed" | "old-style" | "mono" — The face of headings and headline figures, from faces a device already has. "body" is the theme's own font.
- `chrome` (optional): "panes" | "rules" | "outlines" — "rules" draws figures, cards and tables with lines alone, for a report; "outlines" gives each a hairline box with no fill, for a form or a log; "panes" gives each its filled box, for a dashboard.
- `dataFace` (optional): "body" | "display" — "display" sets a figure's label, a table's headings and cells and a chart's axis text in the display face; "body" in the theme's own font.
- `chartTone` (optional): "full" | "muted" | "ink" — Chart colours led by the accent, with the colours beside it at full strength ("full"), quietened ("muted"), or greys of the text first ("ink"). A quiet set holds fewer colours, so use it where charts have four series or fewer.
- `seriesOrder` (optional): "Classic" | "Aurora" | "Sand" | "Ink" | "Berry" | "Moss" — A tested order of chart colours.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.ThemeSwitch preset="Aurora" mode="dark" />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "look",
  "component": "ThemeSwitch",
  "preset": "Aurora",
  "mode": "dark"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "look",
  "elements": {
    "look": {
      "type": "ThemeSwitch",
      "props": {
        "preset": "Aurora",
        "mode": "dark"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-theme-switch preset="Aurora" mode="dark"></sf-theme-switch>
```
