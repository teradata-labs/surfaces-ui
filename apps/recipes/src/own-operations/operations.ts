import { OperationError, type OperationSpec, StaleOperationError, createOperationHandler, memoryOperationStore } from "@surfaces-ui/data/server";

/** A ticket in your own database. Here a map stands in for it. */
export interface Ticket {
  id: string;
  title: string;
  status: "open" | "closed";
  owner: string;
  version: number;
  resolution?: string;
}

export function ticketDesk(): Map<string, Ticket> {
  return new Map(
    [
      { id: "T-1", title: "Invoice shows the wrong tax", status: "open" as const, owner: "u-ana", version: 1 },
      { id: "T-2", title: "Cannot reset a password", status: "open" as const, owner: "u-ben", version: 1 },
      { id: "T-3", title: "Export stops at 1,000 rows", status: "open" as const, owner: "u-ana", version: 3 },
    ].map((t) => [t.id, t]),
  );
}

/**
 * The operations this backend offers. Everything about a change is here, on the server: its arguments, who may
 * make it, whether a person must approve it, and the code. A page only ever sends an id and arguments.
 */
export function ticketOperations(tickets: Map<string, Ticket>): OperationSpec[] {
  return [
    {
      id: "close-ticket",
      title: "Close ticket",
      description: "Marks a ticket closed with its resolution.",
      effect: "update",
      target: "support.tickets",
      args: [
        { name: "id", label: "Ticket", type: "text", required: true, pattern: "T-\\d+" },
        { name: "resolution", label: "Resolution", type: "longtext", required: true, maxLength: 500 },
        { name: "version", label: "Version read", type: "integer", required: true },
      ],
      refreshes: ["support"],
      // Whoever is signed in may close a ticket. `ctx.actor` is who your session says is calling.
      allow: (ctx) => ctx.actor !== undefined,
      run(args, ctx) {
        const ticket = tickets.get(args.id as string);
        if (!ticket) throw new OperationError("There is no such ticket.");
        // Someone else saved it first: say so, and write nothing.
        if (ticket.version !== args.version) throw new StaleOperationError();
        Object.assign(ticket, { status: "closed", resolution: args.resolution, owner: ctx.actor!.id, version: ticket.version + 1 });
        return { affected: 1, result: { id: ticket.id, version: ticket.version }, message: "Ticket closed." };
      },
    },
    {
      id: "delete-ticket",
      title: "Delete ticket",
      description: "Removes a ticket for good.",
      // A delete that cannot be undone: a person approves it each time, with a reason.
      effect: "delete",
      risk: "irreversible",
      reasonRequired: true,
      target: "support.tickets",
      args: [{ name: "id", label: "Ticket", type: "text", required: true, pattern: "T-\\d+" }],
      refreshes: ["support"],
      // Only the ticket's owner may delete it.
      allow: (ctx, args) => ctx.actor !== undefined && tickets.get(args.id as string)?.owner === ctx.actor.id,
      run(args) {
        return { affected: tickets.delete(args.id as string) ? 1 : 0, message: "Ticket deleted." };
      },
    },
  ];
}

/**
 * The handler: every rule a server must keep, in one function with no Surfaces server in it. Give it a store over
 * your own database in production (`OperationStore`: answers by idempotency key, waiting approvals, the run log);
 * the one in memory is for one process in development.
 */
export function ticketHandler(tickets: Map<string, Ticket> = ticketDesk()) {
  return createOperationHandler({ operations: ticketOperations(tickets), store: memoryOperationStore() });
}
