import { type AppComponentDoc, type PropSchema, describeAppComponent } from "@surfaces-ui/components/app-components";
import type { CanvasEditorProps } from "./canvasEditor.js";
import type { DeckEditorProps } from "./deckEditor.js";
import type { ReportEditorProps } from "./reportEditor.js";

/*
 * The document editors as app components: described once, as data, like the ones in @surfaces-ui/components. The
 * playground draws a page for each from this and `pnpm docs:gen` writes docs/components.
 */

const SPEC = "@surfaces-ui/spec/react";
const GROUP = "Documents";
const height: PropSchema = { type: "string", description: "A CSS height. Defaults to the Workspace's." };
const noSource: PropSchema = { type: "string", description: "Said in the Data panel where no source can be read: how a person gets a database connected." };
const dataAsOf: PropSchema = { type: "string", description: "When the document's numbers were read, as an ISO date: said with them wherever they are shown." };

const catalog = { prop: "catalog", label: "Catalog", description: "The catalog the document's components are checked against. On the page, the analytics catalog.", required: true } as const;
const renderers = { prop: "renderers", label: "Renderers", description: "What draws each catalog component. On the page, the analytics renderers.", required: true } as const;
const data = {
  prop: "data",
  label: "Data panel",
  description: "The rows kept with the document, with `onData`: a Data panel then takes files and shapes tables with steps, and charts and tables are drawn over them. On the page, the sample's tables.",
  on: true,
} as const;
const sources = {
  prop: "sources",
  label: "Sources to query",
  description: "The host's sources a table can be read from, with `runQuery` to run a query on one. On the page, a stand-in that answers from the sample's rows.",
} as const;
const onData = { prop: "onData", description: "The data after each change in the Data panel, to save it." } as const;

export const deckEditorDoc = describeAppComponent<DeckEditorProps>()({
  name: "DeckEditor",
  from: SPEC,
  group: GROUP,
  description:
    "A slide deck to work on: the slides in a list, the one in view on a stage, and panels for its content, layout, look and data. A slide in a fixed layout is filled in by its fields; a free slide is a canvas where a person drags, resizes, lines up and groups what is on it. With `ask`, a Chat panel sends what a person asks to any model the host has and applies the edits it answers with, so the editor needs no particular assistant. Every change is the whole deck, checked against the catalog.",
  props: {
    type: "object",
    properties: {
      height,
      dataAsOf,
      print: { type: "boolean", description: 'Whether "Print or save as PDF" is offered. Left out, it is; `false` for a host whose pages cannot print.' },
      noSource,
      defaultCurrent: { type: "string", description: "The id of the slide to start on. Left out, the first." },
    },
  },
  parts: [
    { prop: "deck", label: "Deck", description: "The `DeckDocument` to work on. On the page, a three slide sample with made-up numbers.", required: true },
    catalog,
    renderers,
    data,
    sources,
    {
      prop: "ask",
      label: "Chat with a model",
      description:
        "A function from a request (what the model is told, then the conversation) to the model's text, or to `{ text, model }` so the chat says which model answered under the reply. On the page, the model picked for the playground; with none picked, a stand-in that says so and changes nothing.",
    },
  ],
  callbacks: [
    { prop: "onChange", description: "The whole deck after each change, to save it." },
    onData,
    { prop: "onCurrent", description: "The id of the slide a person moved to." },
  ],
  example: { height: "44rem", print: false, dataAsOf: "2026-12-23T12:00:00.000Z" },
});

export const reportEditorDoc = describeAppComponent<ReportEditorProps>()({
  name: "ReportEditor",
  from: SPEC,
  group: GROUP,
  description:
    "A written report to work on: the report as it will be read, with an outline, a panel for the block in hand, the charts and tables it can place, and its data. A report is headings, text, figures and page breaks in order; a figure is a catalog component with a caption. Every change is the whole report, checked against the catalog.",
  props: { type: "object", properties: { height, dataAsOf, noSource } },
  parts: [{ prop: "report", label: "Report", description: "The `ReportDocument` to work on. On the page, a short sample with a chart and a table.", required: true }, catalog, renderers, data, sources],
  callbacks: [{ prop: "onChange", description: "The whole report after each change, to save it." }, onData],
  example: { height: "44rem", dataAsOf: "2026-12-23T12:00:00.000Z" },
});

export const canvasEditorDoc = describeAppComponent<CanvasEditorProps>()({
  name: "CanvasEditor",
  from: SPEC,
  group: GROUP,
  description:
    "A free board to lay out a mock-up on: words, shapes, pictures and catalog components placed anywhere, dragged, resized, lined up and grouped, with a grid and snapping. It is the canvas a deck's free slide uses, on its own. Every change is the whole canvas, checked against the catalog.",
  props: { type: "object", properties: { height } },
  parts: [{ prop: "canvas", label: "Canvas", description: "The `CanvasDocument` to work on. On the page, an empty board.", required: true }, catalog, renderers, data, sources],
  callbacks: [
    { prop: "onChange", description: "The whole canvas after each change, to save it." },
    onData,
    { prop: "onPage", description: "The canvas as a page document, when a person asks for it as a page." },
  ],
  example: { height: "44rem" },
});

/** Every app component of the document editors, in the order the playground lists them. */
export const specAppComponents: AppComponentDoc[] = [deckEditorDoc, reportEditorDoc, canvasEditorDoc];
