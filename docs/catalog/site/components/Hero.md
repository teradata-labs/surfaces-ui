# Hero

The opening of a page: a large title that scales with the room it has, a lead of one or two sentences, and its actions (Buttons or Links; the first is the primary one) as its children. One per page, first; `inverse` makes it a dark band. `aside` is one component beside the words when wide, under them when narrow.

## Props

- `title`: string | binding | call
- `lead` (optional): string | binding | call
- `eyebrow` (optional): string | binding | call — A short line above the title: a product name, a release.
- `children` (optional): array of string | { componentId: string, path: string } — The actions: Buttons or Links, the primary one first. One to three.
- `aside` (optional): string — One component beside the words.
- `align` (optional): "center" | "start"
- `tone` (optional): "default" | "muted" | "accent" | "inverse" — The ground: default, muted (the subtle surface), accent (the accent tint) or inverse (dark on a light page). Any but default is a band as wide as the page.
- `level` (optional): 1 | 2 | 3 | 4 — The title's heading level. Defaults to 1; use 2 when the host's page already has a title.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `siteMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Hero
  eyebrow="Plotline"
  title="Plan the work, then do it"
  lead="One timeline for every project your team has on the go."
  aside="hero-facts"
>
  {/* start is not in the surface */}
  {/* tour is not in the surface */}
</Ui.Hero>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "hero",
  "component": "Hero",
  "eyebrow": "Plotline",
  "title": "Plan the work, then do it",
  "lead": "One timeline for every project your team has on the go.",
  "children": [
    "start",
    "tour"
  ],
  "aside": "hero-facts"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "hero",
  "elements": {
    "hero": {
      "type": "Hero",
      "props": {
        "eyebrow": "Plotline",
        "title": "Plan the work, then do it",
        "lead": "One timeline for every project your team has on the go.",
        "aside": "hero-facts"
      },
      "children": [
        "start",
        "tour"
      ]
    }
  }
}
```
