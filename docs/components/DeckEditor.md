# DeckEditor

`import { DeckEditor } from "@surfaces-ui/spec/react";`

A slide deck to work on: the slides in a list, the one in view on a stage, and panels for its content, layout, look and data. A slide in a fixed layout is filled in by its fields; a free slide is a canvas where a person drags, resizes, lines up and groups what is on it. With `ask`, a Chat panel sends what a person asks to any model the host has and applies the edits it answers with, so the editor needs no particular assistant. Every change is the whole deck, checked against the catalog.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `height` | string |  | A CSS height. Defaults to the Workspace's. |
| `dataAsOf` | string |  | When the document's numbers were read, as an ISO date: said with them wherever they are shown. |
| `print` | boolean |  | Whether "Print or save as PDF" is offered. Left out, it is; `false` for a host whose pages cannot print. |
| `noSource` | string |  | Said in the Data panel where no source can be read: how a person gets a database connected. |
| `defaultCurrent` | string |  | The id of the slide to start on. Left out, the first. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `deck` (required): **Deck.** The `DeckDocument` to work on. On the page, a three slide sample with made-up numbers.
- `catalog` (required): **Catalog.** The catalog the document's components are checked against. On the page, the analytics catalog.
- `renderers` (required): **Renderers.** What draws each catalog component. On the page, the analytics renderers.
- `data`: **Data panel.** The rows kept with the document, with `onData`: a Data panel then takes files and shapes tables with steps, and charts and tables are drawn over them. On the page, the sample's tables.
- `sources`: **Sources to query.** The host's sources a table can be read from, with `runQuery` to run a query on one. On the page, a stand-in that answers from the sample's rows.
- `ask`: **Chat with a model.** A function from a request (what the model is told, then the conversation) to the model's text, or to `{ text, model }` so the chat says which model answered under the reply. On the page, the model picked for the playground; with none picked, a stand-in that says so and changes nothing.

## Callbacks

- `onChange`: The whole deck after each change, to save it.
- `onData`: The data after each change in the Data panel, to save it.
- `onCurrent`: The id of the slide a person moved to.

## Example

```tsx
<DeckEditor
  height="44rem"
  dataAsOf="2026-12-23T12:00:00.000Z"
  deck={deck}
  catalog={catalog}
  renderers={renderers}
  data={data}
  onChange={…}
  onData={…}
  onCurrent={…}
/>
```
