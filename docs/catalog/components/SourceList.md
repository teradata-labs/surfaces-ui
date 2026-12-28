# SourceList

The data sources available, how each connects (by secret name only) and a button to test that its tables can be reached.

## Props

- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.SourceList />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "sources",
  "component": "SourceList"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "sources",
  "elements": {
    "sources": {
      "type": "SourceList"
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-source-list></sf-source-list>
```
