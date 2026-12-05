// The S2 evidence page: the sample desk (an app document with no code) run by `mountApp` against
// `memoryOperations`, with no `onAction` handler and no server of any kind. `run.mjs` drives it.
import type { Operations } from "../../../../../packages/data/dist/index.js";
import { mountApp } from "../../../../../packages/page/src/index.tsx";
import { analyticsCatalog } from "../../../../../packages/spec/dist/index.js";
import { type Ticket, ticketDesk, ticketsApp } from "../../../../../packages/spec/src/react/operations.fixture.ts";

const params = new URLSearchParams(window.location.search);
// `?tickets=20`: that many open tickets, for timing a press twenty times. `?delay=600`: each run waits, so the
// button can be seen working.
const count = Number(params.get("tickets") ?? 0);
const delay = Number(params.get("delay") ?? 0);
const many: Ticket[] | undefined = count > 0 ? Array.from({ length: count }, (_, i) => ({ id: `T-${i + 1}`, title: `Ticket ${i + 1}`, status: "open", owner: "Ana", resolution: "" })) : undefined;
const desk = ticketDesk({ tickets: many });
const operations: Operations = delay > 0 ? { ...desk.operations, run: async (request, options) => (await new Promise((resolve) => setTimeout(resolve, delay)), desk.operations.run(request, options)) } : desk.operations;

const { operations: operationDefinitions } = await desk.operations.listOperations({});
mountApp(document.getElementById("app")!, ticketsApp(analyticsCatalog.id), { dataSource: desk.dataSource, operations, operationDefinitions });
// For the run script: what the backend logged, and the tickets as they are.
Object.assign(window, { desk: { runs: () => desk.operations.runs().map((run) => ({ operation: run.operationId, status: run.status, affected: Number(run.affected), skipped: run.skipped, reason: run.reason })), tickets: () => desk.tickets() } });
document.body.dataset.ready = "true";
