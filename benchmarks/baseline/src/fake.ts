import { createHash } from "node:crypto";
import { BudgetStop, type Ledger, callCost, estimateCall, estimateTokens } from "./cost.ts";
import { evalById } from "./evals.ts";
import { tableSpec } from "./tables.ts";
import type { Message, Model, ModelReply, ModelRequest } from "./gateway.ts";

const hash = (text: string) => parseInt(createHash("sha1").update(text).digest("hex").slice(0, 8), 16);
const flat = (messages: Message[]) => messages.map((m) => (typeof m.content === "string" ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "")).join(" "))).join("\n");

/** A deterministic stand-in for a model: the same replies for the same request, with realistic shapes, and no network. */
function surfacesReply(evalId: string, turn: string, seed: number, source: string, tables: string[], site: boolean): string {
  const t = tables[0] ?? "members";
  const id = (name: string) => `${evalId}-${name}`;
  const step = turn === "build" ? 0 : turn === "edit" ? 1 : Number(turn.slice(4));
  if (step >= 1) {
    // Each edit adds a Text and puts every earlier addition in the root's children, so a chain builds up; now and then one is a slip.
    const extras = Array.from({ length: step }, (_, i) => (i === 0 ? "extra" : `extra${i + 1}`));
    const added = { id: extras[step - 1]!, component: "Text", text: `Added by edit ${step}`, variant: "h3" };
    const slip = seed % 6 === 0 ? [{ id: `slip${step}`, component: "Nope" }] : [];
    const messages: unknown[] = [{ version: "1.0", updateComponents: { surfaceId: "main", components: [added, ...slip, { id: "root", component: "Column", children: ["title", "stats", "chart", "table", ...extras] }] } }];
    return `\`\`\`json\n${JSON.stringify(messages)}\n\`\`\``;
  }
  const bad = seed % 4 === 0 ? { id: id("bad"), component: "Chart", sourceId: source, sql: `SELECT * FROM ${t}`, type: "bar", x: "month", y: [{ column: "revenue", aggregate: "sum" }], notAProp: true } : undefined;
  const components: unknown[] = site
    ? [
        { id: "root", component: "Column", children: ["title", "stats"] },
        { id: "title", component: "Text", text: "Join the program", variant: "h1" },
        { id: "stats", component: "Row", children: ["s1", "s2"] },
        { id: "s1", component: "Text", text: "200 members", variant: "h2" },
        { id: "s2", component: "Text", text: "3 tiers", variant: "h2" },
      ]
    : [
        { id: "root", component: "Column", children: ["title", "stats", "chart", "table", ...(bad ? [bad.id] : [])] },
        { id: "title", component: "Text", text: `${evalById(evalId).title} (fake)`, variant: "h1" },
        { id: "stats", component: "Row", children: ["s1", "s2", "s3"] },
        { id: "s1", component: "Metric", sourceId: source, sql: `SELECT * FROM ${t}`, aggregate: "count", label: "Rows" },
        { id: "s2", component: "Stat", label: "Tables", value: tables.length },
        { id: "s3", component: "Stat", label: "Source", value: source },
        { id: "chart", component: "Chart", sourceId: source, sql: `SELECT * FROM ${t}`, type: "bar", x: tableSpec(t).columns[0]!.name, y: [{ aggregate: "count", label: "Rows" }], height: 240 },
        { id: "table", component: "DataGrid", sourceId: source, sql: `SELECT * FROM ${t}`, height: 320 },
        ...(bad ? [bad] : []),
      ];
  const messages = [
    { version: "1.0", createSurface: { surfaceId: "main", catalogId: site ? "urn:surfaces:catalog:site:v1" : "urn:surfaces:catalog:analytics:v1" } },
    { version: "1.0", updateComponents: { surfaceId: "main", components } },
  ];
  return `Here is the page.\n\`\`\`json\n${JSON.stringify(messages, null, 1)}\n\`\`\``;
}

function htmlReply(evalId: string, turn: string, seed: number): string {
  const title = evalById(evalId).title;
  const step = turn === "build" ? 0 : turn === "edit" ? 1 : Number(turn.slice(4));
  // The whole file again each time, a little longer for every edit: what a rewritten page does.
  const rows = Array.from({ length: 12 + 6 * step }, (_, i) => `<tr><td>Row ${i + 1}</td><td>${(seed % 50) + i * 7}</td></tr>`).join("");
  const broken = seed % 5 === 0 ? "<script>var = ;</script>" : "";
  const first = evalById(evalId).tables[0];
  // Loads its table the way a real reply is asked to: from data/<table>.json beside the page.
  const load = first ? `<p id="loaded">loading</p><script>fetch("data/${first}.json").then((r) => r.json()).then((rows) => { document.getElementById("loaded").textContent = rows.length + " rows loaded from ${first}"; });</script>` : "";
  return `\`\`\`html\n<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>body{font:16px system-ui;margin:2rem}.n{font-size:28px;font-weight:700}</style></head><body><main><h1>${title}${step > 0 ? ` (edit ${step})` : ""} (fake)</h1><div><span class="n">1,234</span> <span class="n">56%</span> <span class="n">78</span></div><table><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody>${rows}</tbody></table><svg width="400" height="200"><rect width="400" height="200" fill="#ddd"/></svg>${load}</main>${broken}</body></html>\n\`\`\``;
}

/** Which first answers the fake gets wrong, so a test can see a retry: `surfaces` writes a slip, `html` a page that throws, `both` does both. A request whose id ends `~retry` is always answered well. */
export type FailFirst = "surfaces" | "html" | "both";

export class FakeModel implements Model {
  calls = 0;
  /** Every request, in order. */
  requests: ModelRequest[] = [];
  failFirst: FailFirst | undefined;
  private readonly latencySeconds: number;
  private readonly ledger: Ledger | undefined;
  /** With a ledger, the fake is budgeted exactly as the gateway is, so a stop at the ceiling can be seen with no spend. */
  constructor(ledger?: Ledger, latencySeconds = 3.5) {
    this.ledger = ledger;
    this.latencySeconds = latencySeconds;
  }

  async call(request: ModelRequest): Promise<ModelReply> {
    this.calls++;
    this.requests.push(request);
    const prompt = flat(request.messages);
    const estimate = estimateCall(request.model, estimateTokens(prompt), request.maxTokens);
    if (this.ledger && !this.ledger.reserve(estimate)) throw new BudgetStop(this.ledger.spent + this.ledger.reserved, estimate, this.ledger.ceiling);
    const seed = hash(request.id);
    let text: string;
    if (request.kind === "judge") {
      const score = (k: string) => 1 + (hash(request.id + k) % 5);
      text = JSON.stringify({ task_fit: { score: score("a"), why: "fake" }, data_fidelity: { score: score("b"), why: "fake" }, visual_design: { score: score("c"), why: "fake" }, usability: { score: score("d"), why: "fake" }, polish: { score: score("e"), why: "fake" }, overall: score("f"), summary: "fake judge" });
    } else if (request.kind === "probe") text = "ok";
    else {
      const def = evalById(request.meta?.eval ?? "e1");
      const side = request.meta?.side;
      const retrying = request.id.endsWith("~retry");
      const wrong = !retrying && (request.kind === "build" || request.kind === "edit") && (this.failFirst === "both" || this.failFirst === side);
      if (wrong && (side === "html" || side === "elements")) text = "```html\n<!doctype html><html lang=\"en\"><body><p>Loading…</p><script>throw new Error(\"fake first answer broke\");</script></body></html>\n```";
      else if (wrong) text = "```json\n" + JSON.stringify([{ version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:surfaces:catalog:analytics:v1" } }, { version: "1.0", updateComponents: { surfaceId: "main", components: [{ id: "root", component: "Nope" }] } }]) + "\n```";
      else text = side === "html" || side === "elements" ? htmlReply(def.id, request.meta?.turn ?? "build", seed) : surfacesReply(def.id, request.meta?.turn ?? "build", seed, side === "live" ? "teradata" : def.source, def.tables, def.catalog === "site");
    }
    const usage = { input: estimateTokens(prompt), output: Math.max(1, estimateTokens(text)), cacheRead: 0, cacheWrite: 0 };
    const cost = callCost(request.model, usage, null);
    this.ledger?.settle(estimate, { id: request.id, model: request.model, kind: request.kind, usd: cost.usd, source: cost.source, input: usage.input, output: usage.output });
    return { text, usage, seconds: this.latencySeconds + (seed % 100) / 50, answeredBy: `fake:${request.model}`, finish: "stop", usd: cost.usd ?? 0, costSource: cost.source, attempts: 1 };
  }
}
