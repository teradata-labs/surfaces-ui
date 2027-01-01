# Callout

A note set apart from the text around it: a note, a tip or a warning. Its kind is its heading, so it is never told by colour alone. The text is Markdown. With `figure` it is the one finding a page leads with: the number large, and a sentence saying what it means.

## Props

- `tone` (optional): "note" | "tip" | "warning"
- `title` (optional): string | binding | call
- `figure` (optional): string | binding | call — One number the note is about, drawn large: "$115 million", "51%".
- `text`: string | binding | call
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Callout
  tone="warning"
  text="A full refresh **rebuilds every table**. Run it outside working hours."
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "careful",
  "component": "Callout",
  "tone": "warning",
  "text": "A full refresh **rebuilds every table**. Run it outside working hours."
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "careful",
  "elements": {
    "careful": {
      "type": "Callout",
      "props": {
        "tone": "warning",
        "text": "A full refresh **rebuilds every table**. Run it outside working hours."
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-callout
  tone="warning"
  text="A full refresh **rebuilds every table**. Run it outside working hours."
></sf-callout>
```
