# Section

A part of a page under its own heading, with room around it: one message per section. Its children follow the heading. Alternate `muted` with default between sections; use `inverse` for one band, usually the hero or the closing call to action. `align: center` centres a call to action.

## Props

- `heading`: string | binding | call
- `eyebrow` (optional): string | binding | call
- `lead` (optional): string | binding | call — A sentence under the heading.
- `children`: array of string | { componentId: string, path: string }
- `level` (optional): 1 | 2 | 3 | 4 — The heading's level. Defaults to 2.
- `tone` (optional): "default" | "muted" | "accent" | "inverse" — The ground: default, muted (the subtle surface), accent (the accent tint) or inverse (dark on a light page). Any but default is a band as wide as the page.
- `align` (optional): "start" | "center" — `center` centres the heading, lead and children. Defaults to start.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `siteMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Section
  heading="Showcase"
  tone="muted"
  lead="Setups for the people who work with data."
>
  {/* role-cards is not in the surface */}
</Ui.Section>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "roles",
  "component": "Section",
  "heading": "Showcase",
  "tone": "muted",
  "lead": "Setups for the people who work with data.",
  "children": [
    "role-cards"
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "roles",
  "elements": {
    "roles": {
      "type": "Section",
      "props": {
        "heading": "Showcase",
        "tone": "muted",
        "lead": "Setups for the people who work with data."
      },
      "children": [
        "role-cards"
      ]
    }
  }
}
```
