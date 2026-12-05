import { type OperationActor, OperationError, type OperationSpec, memoryOperations } from "@surfaces-ui/data";

/** One order of the desk: whether it is flagged for review, and the notes written on it. */
export interface DeskOrder {
  id: string;
  flagged: boolean;
  notes: { by: string; note: string }[];
}

/**
 * The desk's backend, in memory: the two operations the app runs. On your own backend these are your handlers;
 * `memoryOperations` checks the arguments, asks for approval where the operation needs it and records each run.
 */
export function supportDesk(actor: OperationActor = { id: "u-ana", name: "Ana Ruiz" }) {
  const orders = new Map<string, DeskOrder>(["1001", "1002", "1003", "1004"].map((id) => [id, { id, flagged: id !== "1004", notes: [] }]));
  const find = (id: unknown) => {
    const order = orders.get(String(id).trim());
    if (!order) throw new OperationError(`There is no order ${String(id)}.`);
    return order;
  };
  const specs: OperationSpec[] = [
    {
      id: "add-order-note",
      title: "Add order note",
      description: "Adds a note to one order, signed with the name of whoever adds it.",
      effect: "create",
      target: "desk.notes",
      args: [
        { name: "order_id", label: "Order", type: "text", required: true, pattern: "\\s*\\d+\\s*" },
        { name: "note", label: "Note", type: "longtext", required: true, maxLength: 500 },
      ],
      run: (args) => {
        const order = find(args.order_id);
        order.notes.push({ by: actor.name, note: String(args.note) });
        return { affected: 1, message: `Note added to order ${order.id}.` };
      },
    },
    {
      id: "clear-flag",
      title: "Clear flag",
      description: "Removes the review flag from one order, for good.",
      effect: "delete",
      target: "desk.flags",
      risk: "irreversible",
      reasonRequired: true,
      args: [{ name: "order_id", label: "Order", type: "text", required: true }],
      run: (args) => {
        const order = find(args.order_id);
        if (!order.flagged) throw new OperationError(`Order ${order.id} is not flagged.`);
        order.flagged = false;
        return { affected: 1, message: `Cleared the flag on order ${order.id}.` };
      },
    },
  ];
  return { operations: memoryOperations({ operations: specs, actor: () => actor }), orders };
}
