# Text

A heading, paragraph or caption. `color` sets it back ("muted") or picks it out in the theme's accent ("accent"); left out, each variant has its usual colour.

## Props

- `text`: string | binding | call
- `variant` (optional): "h1" | "h2" | "h3" | "h4" | "h5" | "body" | "caption"
- `color` (optional): "default" | "muted" | "accent" — The colour of the words: the text colour, a quieter one, or the theme's accent. Never the only way something is told apart.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Text text="Revenue this quarter" variant="h2" />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "title",
  "component": "Text",
  "text": "Revenue this quarter",
  "variant": "h2"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "title",
  "elements": {
    "title": {
      "type": "Text",
      "props": {
        "text": "Revenue this quarter",
        "variant": "h2"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-text text="Revenue this quarter" variant="h2"></sf-text>
```
