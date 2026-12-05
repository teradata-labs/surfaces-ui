// The evidence page: the conformance suite run in a real browser against the in-memory implementations and the
// browser's own storage, and printed. One adapter is broken on purpose.
import { agentEvent, scriptedAgent } from "@surfaces-ui/agent";
import { type DataSource, browserStorage, formDefinitions, memoryDataSource, memoryForms, memoryOperations, memoryStorage, memorySurfaceLibrary } from "@surfaces-ui/data";
import {
  type ConformanceReport,
  checkAgentBackend,
  checkDataSource,
  checkForms,
  checkOperations,
  checkStateStorage,
  checkSurfaceLibrary,
  conformanceForm,
  conformanceOperations,
  conformanceRows,
} from "@surfaces-ui/data/conformance";
import nodeResults from "../results.json";

const fixture = () => memoryDataSource({ sourceId: "memory", tables: { conformance_items: conformanceRows.map((row) => ({ ...row, added: new Date(`${row.added}T00:00:00Z`) })) } });

/** An adapter that sends the query on without its page and its null order: the browser would have to finish the work. */
function broken(): DataSource {
  const inner = fixture();
  return {
    ...inner,
    execute: (request, options) => inner.execute({ ...request, query: { ...request.query, page: undefined, sorts: (request.query?.sorts ?? []).map((s) => ({ ...s, nulls: 0 })) } }, options),
  };
}

async function runAll(): Promise<ConformanceReport[]> {
  const handler = memoryOperations({ operations: conformanceOperations() });
  const as = (actor?: { id: string; name: string }) => ({ ...handler, run: (request: Parameters<typeof handler.run>[0]) => handler.runAs(actor, request) });
  const agent = scriptedAgent((request) => [agentEvent.step({ id: "s1", title: "Think" }), agentEvent.text("Hello."), agentEvent.done(request.sessionId || "session-1", "script")], 1);
  return [
    await checkDataSource(broken(), { sourceId: "memory", subject: "an adapter that leaves the page and null order to the browser (broken on purpose)" }),
    await checkDataSource(fixture(), { sourceId: "memory", subject: "memoryDataSource" }),
    await checkOperations(as({ id: "u-ana", name: "Ana" }), { subject: "memoryOperations", anonymous: as(), other: as({ id: "u-ben", name: "Ben" }) }),
    await checkForms(memoryForms({ forms: formDefinitions([conformanceForm]) }), { subject: "memoryForms" }),
    await checkStateStorage(memoryStorage(), { subject: "memoryStorage" }),
    await checkStateStorage(browserStorage(), { subject: "browserStorage (this browser's localStorage)" }),
    await checkSurfaceLibrary(memorySurfaceLibrary({ storage: browserStorage(), key: "conformance:library" }), { subject: "memorySurfaceLibrary over browserStorage" }),
    await checkAgentBackend(agent, { subject: "scriptedAgent", failing: scriptedAgent(() => [agentEvent.error("UNAVAILABLE", "The model could not be reached.")]) }),
  ];
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

let show: "all" | "failed" | "skipped" = "all";
let reports: ConformanceReport[] = [];

function draw(): void {
  const host = document.getElementById("reports")!;
  const open = new Set([...host.querySelectorAll("details[open]")].map((d) => (d as HTMLElement).dataset.subject));
  const first = host.childElementCount === 0;
  host.replaceChildren(
    ...reports.map((report) => {
      const details = el("details");
      details.dataset.subject = report.subject;
      details.open = first ? !report.ok : open.has(report.subject);
      const summary = el("summary");
      summary.append(el("strong", "", report.interface), document.createTextNode(`${report.subject}: `), el("span", report.failed ? "count-bad" : "count-ok", `${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped`));
      const list = el("ol", "checks");
      const rows = report.results.filter((r) => show === "all" || (show === "failed" ? r.status === "failed" : r.status === "skipped"));
      for (const result of rows) {
        const item = el("li", result.status);
        item.append(el("span", "status", result.status === "failed" ? "FAILED" : result.status), el("span", "id", result.id), document.createTextNode(result.title), el("span", "reason", result.reason));
        list.append(item);
      }
      if (rows.length === 0) list.append(el("li", "quiet", show === "failed" ? "No check failed." : "No check was skipped."));
      details.append(summary, list);
      return details;
    }),
  );
}

function pick(next: typeof show): void {
  show = next;
  for (const name of ["all", "failed", "skipped"] as const) document.getElementById(`show-${name}`)!.setAttribute("aria-pressed", String(name === next));
  draw();
}

async function run(): Promise<void> {
  const status = document.getElementById("status")!;
  document.body.dataset.ready = "false";
  status.textContent = "Running the checks…";
  reports = await runAll();
  const total = (key: "passed" | "failed" | "skipped") => reports.reduce((sum, r) => sum + r[key], 0);
  status.textContent = `${reports.length} adapters checked: ${total("passed")} checks passed, ${total("failed")} failed, ${total("skipped")} skipped.`;
  draw();
  document.body.dataset.ready = "true";
}

const body = document.getElementById("node-results")!;
for (const row of nodeResults as { interface: string; subject: string; passed: number; failed: number; skipped: number }[]) {
  const tr = el("tr");
  tr.append(el("td", "", row.interface), el("td", "", row.subject), el("td", "n", String(row.passed)), el("td", "n", String(row.failed)), el("td", "n", String(row.skipped)));
  body.append(tr);
}

document.getElementById("show-all")!.addEventListener("click", () => pick("all"));
document.getElementById("show-failed")!.addEventListener("click", () => pick("failed"));
document.getElementById("show-skipped")!.addEventListener("click", () => pick("skipped"));
document.getElementById("run-again")!.addEventListener("click", () => void run());
void run();
