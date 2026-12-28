# ReportEditor

`import { ReportEditor } from "@surfaces-ui/spec/react";`

A written report to work on: the report as it will be read, with an outline, a panel for the block in hand, the charts and tables it can place, and its data. A report is headings, text, figures and page breaks in order; a figure is a catalog component with a caption. Every change is the whole report, checked against the catalog.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `height` | string |  | A CSS height. Defaults to the Workspace's. |
| `dataAsOf` | string |  | When the document's numbers were read, as an ISO date: said with them wherever they are shown. |
| `noSource` | string |  | Said in the Data panel where no source can be read: how a person gets a database connected. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `report` (required): **Report.** The `ReportDocument` to work on. On the page, a short sample with a chart and a table.
- `catalog` (required): **Catalog.** The catalog the document's components are checked against. On the page, the analytics catalog.
- `renderers` (required): **Renderers.** What draws each catalog component. On the page, the analytics renderers.
- `data`: **Data panel.** The rows kept with the document, with `onData`: a Data panel then takes files and shapes tables with steps, and charts and tables are drawn over them. On the page, the sample's tables.
- `sources`: **Sources to query.** The host's sources a table can be read from, with `runQuery` to run a query on one. On the page, a stand-in that answers from the sample's rows.

## Callbacks

- `onChange`: The whole report after each change, to save it.
- `onData`: The data after each change in the Data panel, to save it.

## Example

```tsx
<ReportEditor
  height="44rem"
  dataAsOf="2026-12-23T12:00:00.000Z"
  report={report}
  catalog={catalog}
  renderers={renderers}
  data={data}
  onChange={…}
  onData={…}
/>
```
