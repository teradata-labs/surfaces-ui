# CanvasEditor

`import { CanvasEditor } from "@surfaces-ui/spec/react";`

A free board to lay out a mock-up on: words, shapes, pictures and catalog components placed anywhere, dragged, resized, lined up and grouped, with a grid and snapping. It is the canvas a deck's free slide uses, on its own. Every change is the whole canvas, checked against the catalog.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `height` | string |  | A CSS height. Defaults to the Workspace's. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `canvas` (required): **Canvas.** The `CanvasDocument` to work on. On the page, an empty board.
- `catalog` (required): **Catalog.** The catalog the document's components are checked against. On the page, the analytics catalog.
- `renderers` (required): **Renderers.** What draws each catalog component. On the page, the analytics renderers.
- `data`: **Data panel.** The rows kept with the document, with `onData`: a Data panel then takes files and shapes tables with steps, and charts and tables are drawn over them. On the page, the sample's tables.
- `sources`: **Sources to query.** The host's sources a table can be read from, with `runQuery` to run a query on one. On the page, a stand-in that answers from the sample's rows.

## Callbacks

- `onChange`: The whole canvas after each change, to save it.
- `onData`: The data after each change in the Data panel, to save it.
- `onPage`: The canvas as a page document, when a person asks for it as a page.

## Example

```tsx
<CanvasEditor
  height="44rem"
  canvas={canvas}
  catalog={catalog}
  renderers={renderers}
  data={data}
  onChange={…}
  onData={…}
  onPage={…}
/>
```
