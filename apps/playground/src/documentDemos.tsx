import type { AgentBackend } from "@surfaces-ui/agent";
import { DataSourceProvider } from "@surfaces-ui/components";
import { collect, memoryDataSource, pageDataSource, toRows } from "@surfaces-ui/data";
import { type CanvasDocument, type DeckDocument, type DocumentData, type ReportDocument, analyticsCatalog, documentTables, emptyCanvas, parseDeck } from "@surfaces-ui/spec";
import { CanvasEditor, type DeckAsk, DeckEditor, ReportEditor, analyticsRenderers } from "@surfaces-ui/spec/react";
import { type ReactNode, useMemo, useState } from "react";
import sample from "../../docs-demo/public/deck.json";
import { useAgentChoice } from "./agentChoice.js";
import type { DemoProps } from "./appDemos.js";
import { editorAgentFor } from "./composerAgent.js";

/*
 * The document editors on the documents demo's sample (`apps/docs-demo/public/deck.json`, read from there so there
 * is one copy): what the In Claude page and the three editors' pages under Components draw. What a person changes
 * stays in the page.
 */

type Rows = Record<string, unknown>[];
const parsed = parseDeck((sample as { deck: unknown }).deck);
export const SAMPLE_DECK: DeckDocument = "deck" in parsed ? parsed.deck : { id: "sample", title: "Sample deck", catalogId: analyticsCatalog.id, slides: [] };
const SAMPLE_TABLES = (sample as unknown as { tables: Record<string, Rows> }).tables;
export const SAMPLE_AS_OF = (sample as { asOf?: string }).asOf;
const startData = (): DocumentData => ({ tables: Object.fromEntries(Object.entries(SAMPLE_TABLES).map(([name, rows]) => [name, { rows }])) }) as DocumentData;

/** A short report over the sample's table: a summary, a chart and the same numbers as a table. */
const SAMPLE_REPORT: ReportDocument = {
  id: "sample-report",
  title: "30-day readmission risk",
  subtitle: "A sample report with made-up numbers",
  catalogId: analyticsCatalog.id,
  blocks: [
    { id: "summary", kind: "heading", text: "Summary" },
    { id: "summary-text", kind: "text", text: "Readmission within 30 days is **not evenly spread** across stays. Leaving against medical advice carries the highest rate, well ahead of the other four factors." },
    { id: "factors", kind: "heading", text: "The factors that stand out" },
    { id: "factors-chart", kind: "figure", component: "rates", caption: "Share of stays readmitted within 30 days, by factor." },
    { id: "numbers", kind: "heading", text: "The numbers", level: 2 },
    { id: "numbers-table", kind: "figure", component: "factor-table", caption: "Readmission rate (%) by factor." },
  ],
  components: [
    { id: "rates", component: "Chart", sourceId: "page", sql: "SELECT * FROM factors", type: "bar", x: "factor", y: [{ column: "rate", aggregate: "sum", label: "Readmitted (%)" }], height: 320 },
    { id: "factor-table", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM factors", height: 300 },
  ],
} as ReportDocument;

/** A stand-in for a host's database: one made-up table, answered from memory. It shows how `sources` and `runQuery` are passed; it is not a connection. */
const SOURCES = [{ id: "warehouse", label: "Warehouse (a stand-in on this page)" }];
const WAREHOUSE = memoryDataSource({
  sourceId: "warehouse",
  tables: {
    stays_by_payer: [
      { payer: "Medicare", stays: 2140, readmitted: 407 },
      { payer: "Medicaid", stays: 1310, readmitted: 429 },
      { payer: "Commercial", stays: 2430, readmitted: 355 },
      { payer: "Uninsured", stays: 410, readmitted: 124 },
    ],
  },
});
async function runQuery(sourceId: string, sql: string) {
  if (sourceId !== "warehouse") throw new Error(`This page has no source "${sourceId}".`);
  const rows = toRows((await collect(WAREHOUSE.execute({ query: { baseSql: sql }, sourceId } as never))).table);
  return rows.map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [name, typeof value === "bigint" ? Number(value) : value instanceof Date ? value.toISOString() : value])));
}

/** Holds a document's data and gives what is drawn inside a source over it, as a host that keeps rows with the document does. */
function useHeldData() {
  const [data, setData] = useState<DocumentData>(startData);
  const source = useMemo(() => pageDataSource({ tables: documentTables(data) }), [data]);
  const within = (children: ReactNode) => <DataSourceProvider dataSource={source}>{children}</DataSourceProvider>;
  return { data, setData, within };
}

/** Any agent backend as a deck's model: one turn, what the model is told and the conversation in one message, its text back. */
export function deckAskFrom(backend: AgentBackend, model?: string): DeckAsk {
  return async ({ system, messages }) => {
    const text = [system, ...messages.map((said) => `${said.role === "user" ? "Person" : "You"}: ${said.content}`)].join("\n\n");
    let out = "";
    for await (const event of backend.send({ input: { case: "text", value: text }, ...(model ? { model } : {}) })) {
      const e = event.event;
      if (e.case === "text") out += e.value.delta;
      else if (e.case === "error") throw new Error(e.value.message || "The model could not answer.");
    }
    return out;
  };
}

/** What the Chat panel answers with when no model is picked: it says so and changes nothing. */
const noModel: DeckAsk = async () => JSON.stringify({ say: "No model is picked for the playground, so nothing was changed. Pick one on the Models page, then ask again.", edits: [] });

/** The deck's model: the one picked for the playground, or the stand-in. */
function useDeckAsk(serverUp: boolean): DeckAsk {
  const choice = useAgentChoice(serverUp);
  return useMemo(() => (choice.picked.kind === "scripted" ? noModel : deckAskFrom(editorAgentFor(choice.picked, choice.model))), [choice.picked, choice.model]);
}

/** The sample deck in its editor with nothing to switch: what the In Claude page shows. */
export function LiveDeck({ height }: { height: string }) {
  const [deck, setDeck] = useState(SAMPLE_DECK);
  const held = useHeldData();
  return held.within(<DeckEditor deck={deck} onChange={setDeck} catalog={analyticsCatalog} renderers={analyticsRenderers} data={held.data} onData={held.setData} height={height} print={false} {...(SAMPLE_AS_OF ? { dataAsOf: SAMPLE_AS_OF } : {})} />);
}

const part = <T,>(parts: Set<string>, prop: string, value: T): T | undefined => (parts.has(prop) ? value : undefined);
const some = <T extends object>(value: T): Partial<T> => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;

export function DeckEditorDemo({ props, parts, source, log }: DemoProps) {
  const [deck, setDeck] = useState(SAMPLE_DECK);
  const held = useHeldData();
  const ask = useDeckAsk(source.kind === "server");
  return held.within(
    <DeckEditor
      {...props}
      deck={deck}
      onChange={(next) => {
        setDeck(next);
        log("onChange", `${next.slides.length} slides`);
      }}
      catalog={analyticsCatalog}
      renderers={analyticsRenderers}
      onCurrent={(id) => log("onCurrent", id)}
      {...some({
        data: part(parts, "data", held.data),
        onData: part(parts, "data", (next: DocumentData) => {
          held.setData(next);
          log("onData", `${Object.keys(next.tables).length} tables`);
        }),
        sources: part(parts, "sources", SOURCES),
        runQuery: part(parts, "sources", runQuery),
        ask: part(parts, "ask", ask),
      })}
    />,
  );
}

export function ReportEditorDemo({ props, parts, log }: DemoProps) {
  const [report, setReport] = useState(SAMPLE_REPORT);
  const held = useHeldData();
  return held.within(
    <ReportEditor
      {...props}
      report={report}
      onChange={(next) => {
        setReport(next);
        log("onChange", `${next.blocks.length} blocks`);
      }}
      catalog={analyticsCatalog}
      renderers={analyticsRenderers}
      {...some({
        data: part(parts, "data", held.data),
        onData: part(parts, "data", (next: DocumentData) => {
          held.setData(next);
          log("onData", `${Object.keys(next.tables).length} tables`);
        }),
        sources: part(parts, "sources", SOURCES),
        runQuery: part(parts, "sources", runQuery),
      })}
    />,
  );
}

export function CanvasEditorDemo({ props, parts, log }: DemoProps) {
  const [canvas, setCanvas] = useState<CanvasDocument>(() => emptyCanvas("board", "Mock-up", analyticsCatalog.id, { width: 1280, height: 800 }));
  const held = useHeldData();
  return held.within(
    <CanvasEditor
      {...props}
      canvas={canvas}
      onChange={(next) => {
        setCanvas(next);
        log("onChange", `${next.items.length} items`);
      }}
      catalog={analyticsCatalog}
      renderers={analyticsRenderers}
      onPage={(page) => log("onPage", `${page.components.length} components`)}
      {...some({
        data: part(parts, "data", held.data),
        onData: part(parts, "data", (next: DocumentData) => {
          held.setData(next);
          log("onData", `${Object.keys(next.tables).length} tables`);
        }),
        sources: part(parts, "sources", SOURCES),
        runQuery: part(parts, "sources", runQuery),
      })}
    />,
  );
}
