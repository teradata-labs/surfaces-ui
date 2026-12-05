import { type DataSource, type OperationActor, type OperationSpec, type Operations, StaleOperationError, memoryDataSource, memoryOperations } from "@surfaces-ui/data";
import type { AppDocument, SurfaceComponent } from "@surfaces-ui/document";
import { create } from "@bufbuild/protobuf";
import { OperationStatus, RunOperationResponseSchema } from "@surfaces-ui/proto";

/** One ticket of the sample record desk. `version` goes up with every save. */
export type RecordTicket = {
  id: string;
  subject: string;
  status: "open" | "waiting" | "closed";
  assignee: string;
  resolution: string;
  opened: string;
  version: number;
};

export const sampleRecordTickets = (): RecordTicket[] => [
  { id: "T-1", subject: "Printer offline", status: "open", assignee: "Ana", resolution: "", opened: "2026-12-01", version: 3 },
  { id: "T-2", subject: "VPN drops at noon", status: "waiting", assignee: "Ben", resolution: "", opened: "2026-12-02", version: 1 },
  { id: "T-3", subject: "Badge reader", status: "open", assignee: "", resolution: "", opened: "2026-12-03", version: 1 },
];

export const RECORD_SQL = "SELECT * FROM tickets";

/**
 * A backend for record pages with nothing behind it but memory: a `DataSource` that reads the tickets as they are
 * now, and two operations, one that saves a ticket and one that adds one. Saving refuses a version that is not the
 * ticket's (`STALE`), and the backend's own rule refuses a subject another ticket has (`INVALID`, by field), as a
 * team's own backend would in front of the checks every backend shares. `touch` changes a ticket as someone else would.
 */
export function recordDesk(options: { actor?: OperationActor; tickets?: RecordTicket[]; delayMs?: number } = {}) {
  let tickets = options.tickets ?? sampleRecordTickets();
  let next = tickets.length + 1;
  let source = memoryDataSource({ tables: { tickets } });
  const changed = (rows: RecordTicket[]) => {
    tickets = rows;
    source = memoryDataSource({ tables: { tickets: rows } });
  };
  const dataSource = new Proxy({} as DataSource, { get: (_target, key) => (...args: unknown[]) => (source as unknown as Record<PropertyKey, (...a: unknown[]) => unknown>)[key]!(...args) });
  const actor = options.actor ?? { id: "u-ana", name: "Ana" };
  const fields: OperationSpec["args"] = [
    { name: "subject", label: "Subject", type: "text", required: true, maxLength: 60 },
    { name: "status", label: "Status", type: "choice", options: ["open", "waiting", "closed"], required: true },
    { name: "assignee", label: "Assignee", type: "text", maxLength: 40 },
    { name: "resolution", label: "Resolution", type: "text", maxLength: 400, required: true, help: "What fixed it.", visibleWhen: { field: "status", equals: "closed" } },
  ];
  const specs: OperationSpec[] = [
    {
      id: "update-ticket",
      title: "Save ticket",
      description: "Saves one ticket's subject, status, assignee and resolution. Refuses a save made over someone else's change.",
      effect: "update",
      target: "desk.tickets",
      args: [{ name: "id", label: "Ticket", type: "text", required: true }, ...fields, { name: "version", label: "Version", type: "integer", required: true }],
      refreshes: ["memory"],
      run: (args) => {
        const ticket = tickets.find((candidate) => candidate.id === args.id);
        if (!ticket) throw new StaleOperationError(`Ticket ${String(args.id)} is no longer there.`);
        if (ticket.version !== args.version) throw new StaleOperationError("Someone else changed this ticket since you read it. Read it again to see their change; what you typed is kept.");
        changed(tickets.map((candidate) => (candidate === ticket ? { ...ticket, subject: String(args.subject), status: args.status as RecordTicket["status"], assignee: String(args.assignee ?? ""), resolution: String(args.resolution ?? ""), version: ticket.version + 1 } : candidate)));
        return { affected: 1, message: `Saved ${ticket.id}.` };
      },
    },
    {
      id: "add-ticket",
      title: "Add ticket",
      description: "Adds an open ticket and answers with its id.",
      effect: "create",
      target: "desk.tickets",
      args: [fields[0]!, fields[2]!],
      refreshes: ["memory"],
      run: (args) => {
        const id = `T-${next++}`;
        changed([...tickets, { id, subject: String(args.subject), status: "open", assignee: String(args.assignee ?? ""), resolution: "", opened: "2026-12-05", version: 1 }]);
        return { affected: 1, result: { id }, message: `Added ${id}.` };
      },
    },
  ];
  const checked = memoryOperations({ operations: specs, actor: () => actor, dataSource });
  const wait = () => (options.delayMs ? new Promise((resolve) => setTimeout(resolve, options.delayMs)) : Promise.resolve());
  const operations: Operations = {
    listOperations: (request, call) => checked.listOperations(request, call),
    getOperation: (request, call) => checked.getOperation(request, call),
    listRuns: (request, call) => checked.listRuns(request, call),
    // The team's own rule, in front of the shared checks: two tickets may not have the same subject.
    run: async (request, call) => {
      await wait();
      const args = (request.args ?? {}) as Record<string, unknown>;
      const subject = typeof args.subject === "string" ? args.subject.trim().toLowerCase() : undefined;
      if (subject && tickets.some((ticket) => ticket.id !== args.id && ticket.subject.toLowerCase() === subject)) {
        return create(RunOperationResponseSchema, { status: OperationStatus.INVALID, message: "Nothing was saved. Fix the field marked.", errors: [{ field: "subject", message: "Another ticket already has this subject." }] });
      }
      return checked.run(request, call);
    },
  };
  /** Changes a ticket as someone else would, so the next save from a page that read it earlier is stale. */
  const touch = (id: string, assignee = "Cy") => changed(tickets.map((ticket) => (ticket.id === id ? { ...ticket, assignee, version: ticket.version + 1 } : ticket)));
  return { dataSource, operations, tickets: () => tickets, touch };
}

const text = (id: string, value: unknown, variant = "body"): SurfaceComponent => ({ id, component: "Text", text: value, variant });
const link = (id: string, label: string, url: string): SurfaceComponent => ({ id, component: "Link", text: label, url });

/**
 * The record desk as one app document with no code, in components every catalog with the record set has (`appCatalog`
 * and `analyticsCatalog`): a page per ticket that reads its record once (`record`) for its heading and its form,
 * the same ticket opened to read first, and a form for a new ticket that goes to the page of the one it made.
 */
export function recordsApp(catalogId: string): AppDocument {
  const page = (id: string, title: string, components: SurfaceComponent[], more: object = {}) => ({ id, title, catalogId, components, ...more });
  const record = { sourceId: "memory", sql: RECORD_SQL, key: { column: "id", value: { "@path": "/@route/id" } } };
  const form = (mode?: "read"): SurfaceComponent => ({
    id: "ticket",
    component: "RecordForm",
    label: "Ticket",
    sourceId: record.sourceId,
    sql: record.sql,
    recordKey: { ...record.key },
    fields: ["id", "opened", "subject", "status", "assignee", "resolution"],
    save: { operation: "update-ticket" },
    version: "version",
    back: "/",
    ...(mode ? { mode } : {}),
  });
  return {
    id: "record-desk",
    title: "Desk",
    catalogId,
    operations: ["update-ticket", "add-ticket"],
    nav: [
      { label: "Tickets", to: "/" },
      { label: "New ticket", to: "/new" },
    ],
    pages: [
      {
        route: "/",
        page: page("tickets", "Tickets", [
          { id: "root", component: "Column", children: ["heading", "t1", "t1-view", "t2", "t3", "gone"] },
          text("heading", "Tickets", "h1"),
          link("t1", "T-1 Printer offline", "/tickets/T-1"),
          link("t1-view", "T-1, to read first", "/tickets/T-1/view"),
          link("t2", "T-2 VPN drops at noon", "/tickets/T-2"),
          link("t3", "T-3 Badge reader", "/tickets/T-3"),
          link("gone", "T-404, which is not there", "/tickets/T-404"),
        ]),
      },
      {
        route: "/tickets/[id]",
        page: page(
          "ticket",
          "Ticket",
          [
            { id: "root", component: "Column", children: ["heading", "who", "ticket", "back"] },
            text("heading", { "@call": "formatString", args: { value: "${/@route/id}: ${/@record/page/subject}" } }, "h1"),
            text("who", { "@call": "formatString", args: { value: "Assigned to ${/@record/page/assignee|nobody yet}, version ${/@record/page/version}." } }),
            form(),
            link("back", "All tickets", "/"),
          ],
          { record },
        ),
      },
      {
        route: "/tickets/[id]/view",
        page: page("ticket-view", "Ticket", [
          { id: "root", component: "Column", children: ["heading", "ticket", "back"] },
          text("heading", { "@call": "formatString", args: { value: "${/@route/id}: ${/@record/ticket/subject|…}" } }, "h1"),
          form("read"),
          link("back", "All tickets", "/"),
        ]),
      },
      {
        route: "/new",
        page: page("new-ticket", "New ticket", [
          { id: "root", component: "Column", children: ["heading", "new"] },
          text("heading", "New ticket", "h1"),
          { id: "new", component: "RecordForm", label: "New ticket", save: { operation: "add-ticket", label: "Add ticket", then: { "@call": "navigate", args: { to: "/tickets/[id]", values: { id: { "@path": "/@run/new/result/id" } } } } } },
        ]),
      },
    ],
  };
}
