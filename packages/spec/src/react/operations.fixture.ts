import { type DataSource, type OperationActor, type OperationSpec, OperationError, memoryDataSource, memoryOperations } from "@surfaces-ui/data";
import type { AppDocument, SurfaceComponent } from "@surfaces-ui/document";

/** One ticket of the sample desk. */
export type Ticket = {
  id: string;
  title: string;
  status: "open" | "closed";
  owner: string;
  resolution: string;
};

export const sampleTickets = (): Ticket[] => [
  { id: "T-1", title: "Printer offline", status: "open", owner: "Ana", resolution: "" },
  { id: "T-2", title: "VPN drops at noon", status: "open", owner: "Ben", resolution: "" },
  { id: "T-3", title: "Badge reader", status: "open", owner: "Ana", resolution: "" },
  { id: "T-4", title: "Old laptop", status: "closed", owner: "Ana", resolution: "Replaced" },
];

/**
 * A backend for the sample desk with nothing behind it but memory: a `DataSource` that reads the tickets as they
 * are now, and the operations that change them. A page reads through one and writes through the other, as it would
 * against a real backend; neither knows about the other except through `refreshes`.
 */
export function ticketDesk(options: { actor?: OperationActor; tickets?: Ticket[] } = {}) {
  let tickets = options.tickets ?? sampleTickets();
  let next = tickets.length + 1;
  // The memory source copies its rows when it is made, so it is made again after each change.
  let source = memoryDataSource({ tables: { tickets } });
  const changed = (rows: Ticket[]) => {
    tickets = rows;
    source = memoryDataSource({ tables: { tickets: rows } });
  };
  const dataSource = new Proxy({} as DataSource, { get: (_target, key) => (...args: unknown[]) => (source as unknown as Record<PropertyKey, (...a: unknown[]) => unknown>)[key]!(...args) });
  const actor = options.actor ?? { id: "u-ana", name: "Ana" };
  const find = (id: unknown) => tickets.find((ticket) => ticket.id === id);
  const specs: OperationSpec[] = [
    {
      id: "add-ticket",
      title: "Add ticket",
      description: "Adds an open ticket with the title given, owned by whoever adds it.",
      effect: "create",
      target: "desk.tickets",
      args: [{ name: "title", label: "Title", type: "text", required: true, maxLength: 60 }],
      refreshes: ["memory"],
      run: (args) => {
        const id = `T-${next++}`;
        changed([...tickets, { id, title: String(args.title), status: "open", owner: actor.name, resolution: "" }]);
        return { affected: 1, result: { id }, message: `Added ${id}.` };
      },
    },
    {
      id: "close-ticket",
      title: "Close ticket",
      description: "Closes one ticket and records what fixed it.",
      effect: "update",
      target: "desk.tickets",
      args: [
        { name: "id", label: "Ticket", type: "text", required: true },
        { name: "resolution", label: "Resolution", type: "longtext", required: true, maxLength: 200 },
      ],
      refreshes: ["memory"],
      run: (args) => {
        if (!find(args.id)) throw new OperationError(`There is no ticket ${String(args.id)}.`);
        changed(tickets.map((ticket) => (ticket.id === args.id ? { ...ticket, status: "closed", resolution: String(args.resolution) } : ticket)));
        return { affected: 1, message: `Closed ${String(args.id)}.` };
      },
    },
    {
      id: "escalate-ticket",
      title: "Escalate ticket",
      description: "Hands a ticket to the team lead. Only a lead may.",
      effect: "update",
      target: "desk.tickets",
      args: [{ name: "id", label: "Ticket", type: "text", required: true }],
      allow: (ctx) => ctx.actor?.id === "u-lead",
      run: () => ({ affected: 1 }),
    },
    {
      id: "delete-ticket",
      title: "Delete ticket",
      description: "Deletes one ticket.",
      effect: "delete",
      target: "desk.tickets",
      args: [{ name: "id", label: "Ticket", type: "text", required: true }],
      refreshes: ["memory"],
      run: (args) => {
        changed(tickets.filter((ticket) => ticket.id !== args.id));
        return { affected: 1, message: `Deleted ${String(args.id)}.` };
      },
    },
    {
      id: "close-open-tickets",
      title: "Close open tickets",
      description: "Closes every ticket that matches. Each person closes only their own.",
      effect: "update",
      target: "desk.tickets",
      args: [],
      takesMatching: true,
      matchingKey: "id",
      refreshes: ["memory"],
      // Per row: a person changes only the tickets they own.
      allow: (ctx, _args, row) => row === undefined || row.values.owner === ctx.actor?.name,
      run: (_args, ctx) => {
        const keys = new Set((ctx.rows ?? []).map((row) => row.key));
        const already = tickets.filter((ticket) => keys.has(ticket.id) && ticket.status === "closed").map((ticket) => ({ key: ticket.id, reason: "Already closed." }));
        changed(tickets.map((ticket) => (keys.has(ticket.id) ? { ...ticket, status: "closed" } : ticket)));
        return { skipped: already };
      },
    },
    {
      id: "purge-closed-tickets",
      title: "Purge closed tickets",
      description: "Removes every closed ticket for good. They cannot be brought back.",
      effect: "delete",
      target: "desk.tickets",
      args: [],
      risk: "irreversible",
      reasonRequired: true,
      refreshes: ["memory"],
      run: () => {
        const gone = tickets.filter((ticket) => ticket.status === "closed").length;
        changed(tickets.filter((ticket) => ticket.status !== "closed"));
        return { affected: gone, message: `Purged ${gone} closed ${gone === 1 ? "ticket" : "tickets"}.` };
      },
    },
  ];
  const operations = memoryOperations({ operations: specs, actor: () => actor, dataSource });
  return { dataSource, operations, tickets: () => tickets };
}

const text = (id: string, value: unknown, variant = "body"): SurfaceComponent => ({ id, component: "Text", text: value, variant });
const run = (args: Record<string, unknown>) => ({ functionCall: { "@call": "run", args } });
const button = (id: string, label: string, action: unknown, variant?: string): SurfaceComponent[] => [{ id, component: "Button", child: `${id}-label`, action, ...(variant ? { variant } : {}) }, text(`${id}-label`, label)];

/**
 * The sample desk as one app document with no code: a list that opens a ticket, and buttons that run each kind of
 * operation: low risk, refused, high risk, one that cannot be undone, a batch over everything the list matches, and
 * one that moves on to what it made.
 */
export function ticketsApp(catalogId: string): AppDocument {
  const page = (id: string, title: string, components: SurfaceComponent[]) => ({ id, title, catalogId, components });
  return {
    id: "desk",
    title: "Desk",
    catalogId,
    operations: ["add-ticket", "close-ticket", "escalate-ticket", "delete-ticket", "close-open-tickets", "purge-closed-tickets"],
    nav: [{ label: "Tickets", to: "/" }],
    pages: [
      {
        route: "/",
        page: page("tickets", "Tickets", [
          { id: "root", component: "Column", children: ["heading", "grid", "new-title", "actions"] },
          text("heading", "Tickets", "h1"),
          { id: "grid", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM tickets", label: "Tickets", rowKey: "id", height: 260, action: { functionCall: { "@call": "navigate", args: { to: "/tickets/[id]", values: { id: { "@path": "/@event/key" } } } } } },
          { id: "new-title", component: "TextField", label: "New ticket", value: { "@path": "/draft/title" } },
          { id: "actions", component: "Row", children: ["add", "close-open", "purge"] },
          ...button("add", "Add ticket", run({ operation: "add-ticket", args: { title: { "@path": "/draft/title" } }, then: { "@call": "navigate", args: { to: "/tickets/[id]", values: { id: { "@path": "/@run/add/result/id" } } } } }), "primary"),
          ...button("close-open", "Close open tickets", run({ operation: "close-open-tickets", matching: "grid" })),
          ...button("purge", "Purge closed tickets", run({ operation: "purge-closed-tickets" })),
        ]),
      },
      {
        route: "/tickets/[id]",
        page: page("ticket", "Ticket", [
          { id: "root", component: "Column", children: ["heading", "record", "resolution", "actions", "back"] },
          text("heading", { "@call": "formatString", args: { value: "Ticket ${/@route/id}" } }, "h1"),
          { id: "record", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM tickets", label: "This ticket", height: 160, filters: [{ column: "id", op: "eq", values: [{ "@path": "/@route/id" }] }] },
          { id: "resolution", component: "TextField", label: "Resolution", value: { "@path": "/draft/resolution" }, multiline: true },
          { id: "actions", component: "Row", children: ["close", "escalate", "delete"] },
          ...button("close", "Close ticket", run({ operation: "close-ticket", args: { id: { "@path": "/@route/id" }, resolution: { "@path": "/draft/resolution" } } }), "primary"),
          ...button("escalate", "Escalate", run({ operation: "escalate-ticket", args: { id: { "@path": "/@route/id" } } })),
          ...button("delete", "Delete ticket", run({ operation: "delete-ticket", args: { id: { "@path": "/@route/id" } }, then: { "@call": "navigate", args: { to: "/" } } })),
          { id: "back", component: "Link", text: "All tickets", url: "/" },
        ]),
      },
    ],
  };
}
