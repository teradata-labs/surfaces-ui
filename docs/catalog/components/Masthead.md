# Masthead

What opens a page that should read as a report, not a dashboard: a title in the theme's display face, with a kicker over it, a standfirst under it and a row of short facts. `layout` draws it as one of the built-in looks does; leave it out and it follows the look named by the theme (`Broadsheet`, `Swiss`, `Zine`, `Atlas`, `Logbook`), or is plain under any other. One to a page, first.

## Props

- `title`: string | binding | call
- `kicker` (optional): string | binding | call — A short line over the title: the publication, the series, the edition.
- `standfirst` (optional): string | binding | call — A sentence or two that says what the page shows.
- `meta` (optional): array of string — Short facts in a row: a date, a source, an issue number.
- `layout` (optional): "plain" | "broadsheet" | "swiss" | "zine" | "atlas" | "logbook" — How it is drawn. Defaults to the look the theme names, or `plain`.
- `level` (optional): integer, 1 to 4 — The title's heading level. Defaults to 1.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Masthead
  kicker="The retail ledger"
  title="Orders held through the autumn"
  standfirst="Twelve months of orders by channel, with the stores still far ahead."
  meta={["December 2026", "Sample data"]}
  layout="broadsheet"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "masthead",
  "component": "Masthead",
  "kicker": "The retail ledger",
  "title": "Orders held through the autumn",
  "standfirst": "Twelve months of orders by channel, with the stores still far ahead.",
  "meta": [
    "December 2026",
    "Sample data"
  ],
  "layout": "broadsheet"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "masthead",
  "elements": {
    "masthead": {
      "type": "Masthead",
      "props": {
        "kicker": "The retail ledger",
        "title": "Orders held through the autumn",
        "standfirst": "Twelve months of orders by channel, with the stores still far ahead.",
        "meta": [
          "December 2026",
          "Sample data"
        ],
        "layout": "broadsheet"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-masthead
  kicker="The retail ledger"
  title="Orders held through the autumn"
  standfirst="Twelve months of orders by channel, with the stores still far ahead."
  meta='["December 2026","Sample data"]'
  layout="broadsheet"
></sf-masthead>
```
