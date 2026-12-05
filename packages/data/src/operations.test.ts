import type { JsonObject } from "@bufbuild/protobuf";
import { ApprovalRisk, FilterOperator, OperationEffect, OperationStatus } from "@surfaces-ui/proto";
import { describe, expect, it } from "vitest";
import { approvalDigest } from "./approvals.js";
import type { DataSource } from "./datasource.js";
import { memoryDataSource } from "./memory.js";
import { type MemoryOperationsOptions, type OperationStore, createOperationHandler, memoryOperationStore, memoryOperations } from "./operations-handler.js";
import { OperationError, type OperationSpec, StaleOperationError, checkOperationArgs, operationDefinitions } from "./operations.js";

const ana = { id: "u-ana", name: "Ana" };
const ben = { id: "u-ben", name: "Ben" };
const SECRET = "the customer said zebra-7731";

interface Ticket {
  id: string;
  status: string;
  owner: string;
  version: number;
  resolution?: string;
}

/** A small ticket desk: the "database" the operations change. */
function desk(extra: Partial<MemoryOperationsOptions> = {}, count = 4) {
  const tickets = new Map<string, Ticket>(Array.from({ length: count }, (_, i) => [`T-${i + 1}`, { id: `T-${i + 1}`, status: "open", owner: i % 2 === 0 ? ana.id : ben.id, version: 1 }]));
  let clock = Date.parse("2026-12-05T10:00:00Z");
  const calls: string[] = [];
  const specs: OperationSpec[] = [
    {
      id: "close-ticket",
      title: "Close ticket",
      description: "Marks a ticket closed with its resolution.",
      effect: "update",
      target: "support.tickets",
      args: [
        { name: "id", label: "Ticket", type: "text", required: true, pattern: "T-\\d+" },
        { name: "resolution", label: "Resolution", type: "longtext", required: true, maxLength: 200 },
        { name: "version", label: "Version", type: "integer" },
        { name: "priority", label: "Priority", type: "choice", options: ["low", "high"] },
      ],
      refreshes: ["support"],
      allow: (ctx) => ctx.actor !== undefined,
      run(args, ctx) {
        calls.push("close-ticket");
        const ticket = tickets.get(args.id as string);
        if (!ticket) throw new OperationError("There is no such ticket.");
        if (args.version !== null && args.version !== ticket.version) throw new StaleOperationError();
        if (args.resolution === "boom") throw new Error(`driver said: cannot write ${SECRET}`);
        Object.assign(ticket, { status: "closed", resolution: args.resolution, version: ticket.version + 1, owner: ctx.actor!.id });
        return { affected: 1, result: { id: ticket.id, version: ticket.version }, message: "Ticket closed." };
      },
    },
    {
      id: "delete-ticket",
      title: "Delete ticket",
      effect: "delete",
      args: [{ name: "id", label: "Ticket", type: "text", required: true }],
      run(args) {
        calls.push("delete-ticket");
        return { affected: tickets.delete(args.id as string) ? 1 : 0 };
      },
    },
    {
      id: "purge-tickets",
      title: "Purge closed tickets",
      effect: "delete",
      risk: "irreversible",
      reasonRequired: true,
      args: [],
      run() {
        calls.push("purge-tickets");
        return { affected: 0 };
      },
    },
    {
      id: "reassign",
      title: "Reassign tickets",
      effect: "update",
      args: [{ name: "to", label: "New owner", type: "text", required: true }],
      takesMatching: true,
      matchingKey: "id",
      // A person may only hand on their own tickets.
      allow: (ctx, _args, row) => ctx.actor !== undefined && (!row || row.values.owner === ctx.actor.id),
      run(args, ctx) {
        calls.push("reassign");
        const skipped: { key: string; reason: string }[] = [];
        for (const row of ctx.rows ?? []) {
          const ticket = tickets.get(row.key)!;
          if (ticket.status === "closed") skipped.push({ key: row.key, reason: "Already closed." });
          else ticket.owner = args.to as string;
        }
        return { skipped };
      },
    },
  ];
  // Read afresh on every query, as a database would be.
  const read = () => memoryDataSource({ tables: { tickets: [...tickets.values()].map((t) => ({ id: t.id, status: t.status, owner: t.owner })) } });
  const dataSource: DataSource = { ...read(), execute: (request, callOptions) => read().execute(request, callOptions) };
  const operations = memoryOperations({ operations: specs, dataSource, now: () => new Date(clock), ...extra });
  return { operations, tickets, calls, specs, advance: (ms: number) => (clock += ms), now: () => new Date(clock) };
}

const allow = (request: { id: string; digest: string }, more: JsonObject = {}) => ({ id: request.id, allow: true, digest: request.digest, ...more });

describe("operation config", () => {
  it("becomes definitions, with risk worked out from the effect when it is left out", () => {
    const { specs } = desk();
    const [close, del, purge, reassign] = operationDefinitions(specs);
    expect(close).toMatchObject({ id: "close-ticket", title: "Close ticket", effect: OperationEffect.UPDATE, risk: ApprovalRisk.LOW, target: "support.tickets", refreshes: ["support"] });
    expect(del).toMatchObject({ effect: OperationEffect.DELETE, risk: ApprovalRisk.HIGH });
    expect(purge).toMatchObject({ risk: ApprovalRisk.IRREVERSIBLE, reasonRequired: true });
    expect(reassign).toMatchObject({ takesMatching: true, risk: ApprovalRisk.HIGH });
    // The developer's code never leaves the server.
    expect(JSON.stringify(operationDefinitions(specs))).not.toMatch(/allow|matchingKey/);
  });

  it("is refused when it is not well formed", () => {
    const run = () => ({});
    expect(() => operationDefinitions([{ id: "Close Ticket", effect: "update", args: [], run }])).toThrow(/lower case/);
    expect(() => operationDefinitions([{ id: "a", effect: "update", args: [], run }, { id: "a", effect: "update", args: [], run }])).toThrow(/Two operations/);
    expect(() => operationDefinitions([{ id: "a", effect: "drop" as never, args: [], run }])).toThrow(/effect/);
    expect(() => operationDefinitions([{ id: "a", effect: "update", risk: "none" as never, args: [], run }])).toThrow(/risk/);
    expect(() => operationDefinitions([{ id: "a", effect: "update", args: [], takesMatching: true, run }])).toThrow(/matchingKey/);
    expect(() => operationDefinitions([{ id: "a", effect: "update", args: [] } as never])).toThrow(/run function/);
  });

  it("lists and gets definitions", async () => {
    const { operations } = desk();
    expect((await operations.listOperations({})).operations.map((o) => o.id)).toEqual(["close-ticket", "delete-ticket", "purge-tickets", "reassign"]);
    expect((await operations.getOperation({ id: "reassign" })).operation?.takesMatching).toBe(true);
    await expect(operations.getOperation({ id: "nope" })).rejects.toThrow(/No operation/);
  });
});

describe("checkOperationArgs", () => {
  it("checks arguments as a form's fields are checked", async () => {
    const { operations } = desk();
    const { operation } = await operations.getOperation({ id: "close-ticket" });
    expect(checkOperationArgs(operation!, { id: "T-1", resolution: "Fixed", version: "3" })).toEqual({ values: { id: "T-1", resolution: "Fixed", version: 3, priority: null }, errors: [] });
    const bad = checkOperationArgs(operation!, { id: "one", version: 1.5, priority: "urgent", table: "users" });
    expect(Object.fromEntries(bad.errors.map((e) => [e.field, e.message]))).toEqual({
      table: "This operation takes no such argument.",
      id: "Not in the expected format.",
      resolution: "Resolution is required.",
      version: "Enter a whole number.",
      priority: "Choose one of: low, high.",
    });
  });
});

describe("OPERATION_STATUS_DONE", () => {
  it("runs a low risk operation on one call, as who the server says", async () => {
    const { operations, tickets } = desk({ actor: () => ana });
    const reply = await operations.run({ operationId: "close-ticket", args: { id: "T-2", resolution: "Fixed", version: "1" }, surfaceId: "desk", route: "/tickets/T-2" });
    expect(reply).toMatchObject({ status: OperationStatus.DONE, message: "Ticket closed.", affected: 1n, result: { id: "T-2", version: 2 }, errors: [], skipped: [] });
    expect(reply.runId).toBe("run-1");
    expect(tickets.get("T-2")).toMatchObject({ status: "closed", owner: ana.id, resolution: "Fixed" });
  });

  it("takes the actor from runAs, not from anything in the request", async () => {
    const { operations, tickets } = desk({ actor: () => ana });
    // The request claims Ben decided; the server says Ana is calling.
    await operations.runAs(ana, { operationId: "close-ticket", args: { id: "T-1", resolution: "x" }, approval: { id: "any", allow: true, decidedBy: ben } });
    expect(tickets.get("T-1")?.owner).toBe(ana.id);
    expect(operations.runs()[0]?.actor).toMatchObject(ana);
  });

  it("answers done with nothing changed when no row matches", async () => {
    const { operations, calls } = desk({ actor: () => ana });
    const reply = await operations.run({ operationId: "reassign", args: { to: "u-cy" }, matchingSourceId: "memory", matching: { baseSql: "SELECT * FROM tickets", filters: [{ column: "status", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue", value: "archived" } }] }] } });
    expect(reply).toMatchObject({ status: OperationStatus.DONE, affected: 0n });
    expect(calls).toEqual([]);
  });
});

describe("OPERATION_STATUS_INVALID", () => {
  it("names each field that did not pass, and runs nothing", async () => {
    const { operations, calls } = desk({ actor: () => ana });
    const reply = await operations.run({ operationId: "close-ticket", args: { id: "one", version: "x", extra: 1 } });
    expect(reply.status).toBe(OperationStatus.INVALID);
    expect(reply.errors.map((e) => e.field).sort()).toEqual(["extra", "id", "resolution", "version"]);
    expect(reply.message).toMatch(/Nothing ran/);
    expect(calls).toEqual([]);
  });

  it("checks arguments before it asks for approval", async () => {
    const { operations } = desk();
    const reply = await operations.run({ operationId: "delete-ticket", args: {} });
    expect(reply.status).toBe(OperationStatus.INVALID);
    expect(reply.approval).toBeUndefined();
  });

  it("says so for an operation the server does not have, and does not log it", async () => {
    const { operations } = desk();
    const reply = await operations.run({ operationId: "drop-everything", args: {} });
    expect(reply).toMatchObject({ status: OperationStatus.INVALID, runId: "" });
    expect(reply.message).toMatch(/no operation "drop-everything"/);
    expect(operations.runs()).toEqual([]);
  });

  it("refuses matching on an operation that does not take it, and matching that is a summary", async () => {
    const { operations, calls } = desk({ actor: () => ana });
    const matching = { baseSql: "SELECT * FROM tickets" };
    const not = await operations.run({ operationId: "close-ticket", args: { id: "T-1", resolution: "x" }, matchingSourceId: "memory", matching });
    expect(not).toMatchObject({ status: OperationStatus.INVALID, errors: [{ field: "matching", message: "This operation does not take matching rows." }] });
    const summary = await operations.run({ operationId: "reassign", args: { to: "u-cy" }, matchingSourceId: "memory", matching: { ...matching, groupBy: ["owner"] } });
    expect(summary).toMatchObject({ status: OperationStatus.INVALID, errors: [{ field: "matching" }] });
    const noSource = await operations.run({ operationId: "reassign", args: { to: "u-cy" }, matching });
    expect(noSource.status).toBe(OperationStatus.INVALID);
    expect(calls).toEqual([]);
  });
});

describe("OPERATION_STATUS_REFUSED", () => {
  it("refuses a caller `allow` does not admit", async () => {
    const { operations, calls } = desk({ actor: () => ben });
    const reply = await operations.run({ operationId: "reassign", args: { to: "u-cy" }, matchingSourceId: "memory", matching: { baseSql: "SELECT * FROM tickets", filters: [{ column: "owner", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue", value: ana.id } }] }] } });
    expect(reply).toMatchObject({ status: OperationStatus.REFUSED, message: "You may not change any of the rows that match. Nothing ran." });
    expect(calls).toEqual([]);
  });

  it("refuses when `allow` needs an actor and nobody is signed in, and says so", async () => {
    const { operations, calls } = desk();
    const reply = await operations.run({ operationId: "close-ticket", args: { id: "T-1", resolution: "x" } });
    expect(reply.status).toBe(OperationStatus.REFUSED);
    expect(reply.message).toMatch(/Nobody is signed in/);
    expect(calls).toEqual([]);
  });

  it("refuses when `allow` throws", async () => {
    const operations = memoryOperations({
      operations: [{ id: "a", effect: "update", args: [], allow: () => Promise.reject(new Error("session store down")), run: () => ({}) }],
    });
    const reply = await operations.run({ operationId: "a" });
    expect(reply.status).toBe(OperationStatus.REFUSED);
    expect(reply.message).not.toMatch(/session store/);
  });

  it("refuses an argument changed after approval", async () => {
    const { operations, tickets, calls } = desk();
    const first = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: "k" });
    const reply = await operations.run({ operationId: "delete-ticket", args: { id: "T-2" }, idempotencyKey: "k", approval: allow(first.approval!) });
    expect(reply.status).toBe(OperationStatus.REFUSED);
    expect(reply.message).toMatch(/not what was approved/);
    expect(tickets.size).toBe(4);
    expect(calls).toEqual([]);
    // That answer is spent: the right arguments do not revive it.
    const again = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: "k", approval: allow(first.approval!) });
    expect(again.status).toBe(OperationStatus.REFUSED);
    expect(tickets.size).toBe(4);
  });

  it("refuses an answer whose digest is not the request's", async () => {
    const { operations, calls } = desk();
    const first = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" } });
    const forged = await approvalDigest({ subject: { operation: "delete-ticket", args: { id: "T-2" } } });
    for (const digest of ["", "sha256:00", forged]) {
      const reply = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" }, approval: { id: first.approval!.id, allow: true, digest } });
      expect(reply).toMatchObject({ status: OperationStatus.REFUSED, message: "What was approved is not what would run. Nothing ran." });
    }
    expect(calls).toEqual([]);
  });

  it("refuses an answer that edits what was asked", async () => {
    const { operations, calls } = desk();
    const first = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" } });
    const subject = { operation: "delete-ticket", args: { id: "T-2" } };
    const reply = await operations.run({ operationId: "delete-ticket", args: { id: "T-2" }, approval: { id: first.approval!.id, allow: true, digest: await approvalDigest({ subject }), editedSubject: subject } });
    expect(reply.status).toBe(OperationStatus.REFUSED);
    expect(calls).toEqual([]);
  });

  it("refuses an expired approval", async () => {
    const { operations, calls, advance } = desk({ approvalTtlMs: 60_000 });
    const first = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" } });
    expect(Date.parse(first.approval!.expiresAt) - Date.parse("2026-12-05T10:00:00Z")).toBe(60_000);
    advance(60_000);
    const reply = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" }, approval: allow(first.approval!) });
    expect(reply).toMatchObject({ status: OperationStatus.REFUSED, message: "The approval ran out of time. Nothing ran. Ask again." });
    expect(calls).toEqual([]);
  });

  it("refuses an answer used twice, one for another operation, and one nobody asked for", async () => {
    const { operations, calls, tickets } = desk();
    const first = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" } });
    expect((await operations.run({ operationId: "delete-ticket", args: { id: "T-1" }, approval: allow(first.approval!) })).status).toBe(OperationStatus.DONE);
    const reused = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" }, approval: allow(first.approval!) });
    expect(reused.status).toBe(OperationStatus.REFUSED);
    expect(reused.message).toMatch(/used already/);

    const purge = await operations.run({ operationId: "purge-tickets", args: {} });
    const crossed = await operations.run({ operationId: "delete-ticket", args: { id: "T-2" }, approval: allow(purge.approval!, { reason: "tidy" }) });
    expect(crossed.status).toBe(OperationStatus.REFUSED);
    const invented = await operations.run({ operationId: "delete-ticket", args: { id: "T-2" }, approval: { id: "apr-999", allow: true, digest: await approvalDigest({ subject: { operation: "delete-ticket", args: { id: "T-2" } } }) } });
    expect(invented.status).toBe(OperationStatus.REFUSED);
    expect(calls).toEqual(["delete-ticket"]);
    expect(tickets.size).toBe(3);
  });

  it("refuses an answer from another person, or under another idempotency key", async () => {
    const { operations, calls } = desk();
    const first = await operations.runAs(ana, { operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: "k1" });
    expect((await operations.runAs(ben, { operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: "k1", approval: allow(first.approval!) })).status).toBe(OperationStatus.REFUSED);
    expect((await operations.runAs(ana, { operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: "k2", approval: allow(first.approval!) })).status).toBe(OperationStatus.REFUSED);
    expect(calls).toEqual([]);
  });

  it("refuses when the person says no, and when a required reason is missing", async () => {
    const { operations, calls } = desk();
    const first = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" } });
    const no = await operations.run({ operationId: "delete-ticket", args: { id: "T-1" }, approval: { id: first.approval!.id, allow: false } });
    expect(no).toMatchObject({ status: OperationStatus.REFUSED, message: "Not approved. Nothing ran." });

    const purge = await operations.run({ operationId: "purge-tickets", args: {} });
    expect(purge.approval).toMatchObject({ risk: ApprovalRisk.IRREVERSIBLE, reasonRequired: true });
    const silent = await operations.run({ operationId: "purge-tickets", args: {}, approval: allow(purge.approval!, { reason: "  " }) });
    expect(silent).toMatchObject({ status: OperationStatus.REFUSED, message: "A reason is required. Nothing ran." });
    expect(calls).toEqual([]);
    // The request still stands, so the person can answer again with a reason.
    const said = await operations.run({ operationId: "purge-tickets", args: {}, approval: allow(purge.approval!, { reason: "End of quarter" }) });
    expect(said.status).toBe(OperationStatus.DONE);
    expect(operations.runs()[0]).toMatchObject({ reason: "End of quarter", approvalId: purge.approval!.id });
  });

  it("refuses a batch past the limit whole", async () => {
    const { operations, calls, tickets } = desk({ actor: () => ana, batchLimit: 3 });
    const reply = await operations.run({ operationId: "reassign", args: { to: "u-cy" }, matchingSourceId: "memory", matching: { baseSql: "SELECT * FROM tickets" } });
    expect(reply.status).toBe(OperationStatus.REFUSED);
    expect(reply.message).toMatch(/more than 3 rows/);
    expect(reply.approval).toBeUndefined();
    expect(calls).toEqual([]);
    expect([...tickets.values()].every((t) => t.owner !== "u-cy")).toBe(true);
  });
});

describe("OPERATION_STATUS_NEEDS_APPROVAL", () => {
  it("asks first, then runs only with an answer whose digest matches", async () => {
    const { operations, tickets, calls } = desk();
    const first = await operations.run({ operationId: "delete-ticket", args: { id: "T-3" }, idempotencyKey: "press-1" });
    expect(first.status).toBe(OperationStatus.NEEDS_APPROVAL);
    expect(calls).toEqual([]);
    expect(tickets.has("T-3")).toBe(true);
    const request = first.approval!;
    expect(request).toMatchObject({ title: "Delete ticket?", risk: ApprovalRisk.HIGH, subject: { operation: "delete-ticket", args: { id: "T-3" } }, expiresAt: "2026-12-05T10:05:00.000Z" });
    // The digest is of exactly what is shown, as a client recomputes it.
    expect(request.digest).toBe(await approvalDigest({ subject: request.subject as JsonObject }));

    // Asking again without an answer runs nothing either.
    expect((await operations.run({ operationId: "delete-ticket", args: { id: "T-3" }, idempotencyKey: "press-1" })).status).toBe(OperationStatus.NEEDS_APPROVAL);
    const done = await operations.run({ operationId: "delete-ticket", args: { id: "T-3" }, idempotencyKey: "press-1", approval: allow(request) });
    expect(done).toMatchObject({ status: OperationStatus.DONE, affected: 1n });
    expect(tickets.has("T-3")).toBe(false);
    expect(calls).toEqual(["delete-ticket"]);
  });

  it("puts the matching rows in what is approved, and refuses when they changed", async () => {
    const { operations, tickets, calls } = desk({ actor: () => ana }, 6);
    const run = { operationId: "reassign", args: { to: "u-cy" }, matchingSourceId: "memory", matching: { baseSql: "SELECT * FROM tickets", filters: [{ column: "owner", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue" as const, value: ana.id } }] }] } };
    const first = await operations.run(run);
    expect(first.status).toBe(OperationStatus.NEEDS_APPROVAL);
    expect(first.approval!.detail).toMatch(/applies to 3 rows/);
    expect(first.approval!.subject).toMatchObject({ operation: "reassign", args: { to: "u-cy" }, matching: { sourceId: "memory", rows: 3, skipped: 0 } });
    // Another ticket becomes Ana's before she answers: more rows than she saw.
    tickets.get("T-2")!.owner = ana.id;
    const stale = await operations.run({ ...run, approval: allow(first.approval!) });
    expect(stale.status).toBe(OperationStatus.REFUSED);
    expect(calls).toEqual([]);
    // A different query with the same number of rows is not what was approved either.
    tickets.get("T-2")!.owner = ben.id;
    const second = await operations.run(run);
    const sameRows = { baseSql: "SELECT * FROM tickets", filters: [{ column: "id", operator: FilterOperator.IN, values: ["T-1", "T-3", "T-5"].map((value) => ({ kind: { case: "stringValue" as const, value } })) }] };
    const other = await operations.run({ ...run, matching: sameRows, approval: allow(second.approval!) });
    expect(other).toMatchObject({ status: OperationStatus.REFUSED, message: expect.stringMatching(/not what was approved/) });
    expect(calls).toEqual([]);
  });
});

describe("OPERATION_STATUS_PARTIAL", () => {
  it("names the rows left alone: those the caller may not change and those the operation skipped", async () => {
    const { operations, tickets } = desk({ actor: () => ana });
    tickets.get("T-3")!.status = "closed";
    const run = { operationId: "reassign", args: { to: "u-cy" }, matchingSourceId: "memory", matching: { baseSql: "SELECT * FROM tickets", page: { limit: 1, offset: 0n } } };
    const first = await operations.run(run);
    expect(first.approval!.subject).toMatchObject({ matching: { rows: 2, skipped: 2 } });
    const reply = await operations.run({ ...run, approval: allow(first.approval!) });
    expect(reply.status).toBe(OperationStatus.PARTIAL);
    expect(reply.affected).toBe(1n);
    expect(reply.skipped.map((s) => [s.key, s.reason])).toEqual([
      ["T-2", "You may not change this one."],
      ["T-4", "You may not change this one."],
      ["T-3", "Already closed."],
    ]);
    expect(reply.message).toBe("Done, except 3 left alone.");
    // Every matching row was considered, not only the page the person was on.
    expect([...tickets.values()].map((t) => t.owner)).toEqual(["u-cy", ben.id, ana.id, ben.id]);
    expect(operations.runs()[0]).toMatchObject({ status: OperationStatus.PARTIAL, skipped: 3, affected: 1n });
  });
});

describe("OPERATION_STATUS_STALE", () => {
  it("answers stale when the record changed since it was read, changing nothing", async () => {
    const { operations, tickets } = desk({ actor: () => ana });
    tickets.get("T-1")!.version = 5;
    const reply = await operations.run({ operationId: "close-ticket", args: { id: "T-1", resolution: "Fixed", version: 4 } });
    expect(reply).toMatchObject({ status: OperationStatus.STALE, affected: 0n });
    expect(reply.message).toMatch(/changed since you read it/);
    expect(tickets.get("T-1")?.status).toBe("open");
  });
});

describe("OPERATION_STATUS_FAILED", () => {
  it("passes on a message written for the person", async () => {
    const { operations } = desk({ actor: () => ana });
    const reply = await operations.run({ operationId: "close-ticket", args: { id: "T-99", resolution: "x" } });
    expect(reply).toMatchObject({ status: OperationStatus.FAILED, message: "There is no such ticket." });
  });

  it("keeps any other error's message to itself", async () => {
    const errors: unknown[] = [];
    const { operations } = desk({ actor: () => ana, onError: (e) => errors.push(e) });
    const reply = await operations.run({ operationId: "close-ticket", args: { id: "T-1", resolution: "boom" } });
    expect(reply).toMatchObject({ status: OperationStatus.FAILED, message: "The operation failed. It may not have changed anything." });
    expect(`${reply.message} ${JSON.stringify(reply.result ?? {})}`).not.toContain("zebra");
    expect(errors).toHaveLength(1);
  });

  it("fails a run over matching when there is nothing to read the rows with, or they cannot be read", async () => {
    const { specs } = desk();
    const run = { operationId: "reassign", args: { to: "u-cy" }, matchingSourceId: "memory", matching: { baseSql: "SELECT * FROM tickets" } };
    expect((await memoryOperations({ operations: specs, actor: () => ana }).run(run)).status).toBe(OperationStatus.FAILED);
    const { operations } = desk({ actor: () => ana });
    const unread = await operations.run({ ...run, matching: { baseSql: "SELECT * FROM nowhere" } });
    expect(unread).toMatchObject({ status: OperationStatus.FAILED, message: "The matching rows could not be read, so nothing ran." });
  });
});

describe("idempotency keys", () => {
  it("runs a key once and answers a repeat with the first answer", async () => {
    let made = 0;
    const operations = memoryOperations({ operations: [{ id: "add", effect: "create", args: [{ name: "name", label: "Name", type: "text", required: true }], run: () => ({ affected: 1, result: { id: ++made } }) }] });
    const first = await operations.run({ operationId: "add", args: { name: "a" }, idempotencyKey: "k" });
    const again = await operations.run({ operationId: "add", args: { name: "a" }, idempotencyKey: "k" });
    expect(made).toBe(1);
    expect(again).toEqual(first);
    expect(operations.runs()).toHaveLength(1);
    // Another key, and no key, are other presses.
    await operations.run({ operationId: "add", args: { name: "a" }, idempotencyKey: "k2" });
    await operations.run({ operationId: "add", args: { name: "a" } });
    await operations.run({ operationId: "add", args: { name: "a" } });
    expect(made).toBe(4);
  });

  it("runs a double press once, even while the first is still running", async () => {
    let made = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const operations = memoryOperations({
      operations: [
        {
          id: "add",
          effect: "create",
          args: [],
          async run() {
            made++;
            await gate;
            return { affected: 1 };
          },
        },
      ],
    });
    const both = [operations.run({ operationId: "add", idempotencyKey: "k" }), operations.run({ operationId: "add", idempotencyKey: "k" })];
    release();
    const [a, b] = await Promise.all(both);
    expect(made).toBe(1);
    expect(a?.runId).toBe(b?.runId);
  });

  it("keeps a failure's answer too, since the operation may have written, but not a refusal or bad arguments", async () => {
    let tries = 0;
    let signedIn = false;
    const operations = memoryOperations({
      actor: () => (signedIn ? ana : undefined),
      operations: [
        {
          id: "send",
          effect: "call",
          risk: "low",
          args: [{ name: "to", label: "To", type: "text", required: true }],
          allow: (ctx) => ctx.actor !== undefined,
          run() {
            tries++;
            throw new Error("timeout after the message left");
          },
        },
      ],
    });
    expect((await operations.run({ operationId: "send", args: {}, idempotencyKey: "k" })).status).toBe(OperationStatus.INVALID);
    expect((await operations.run({ operationId: "send", args: { to: "x" }, idempotencyKey: "k" })).status).toBe(OperationStatus.REFUSED);
    signedIn = true;
    expect((await operations.run({ operationId: "send", args: { to: "x" }, idempotencyKey: "k" })).status).toBe(OperationStatus.FAILED);
    expect((await operations.run({ operationId: "send", args: { to: "x" }, idempotencyKey: "k" })).status).toBe(OperationStatus.FAILED);
    expect(tries).toBe(1);
  });

  it("keeps one person's key apart from another's", async () => {
    let made = 0;
    const operations = memoryOperations({ operations: [{ id: "add", effect: "create", args: [], run: () => ({ affected: ++made }) }] });
    await operations.runAs(ana, { operationId: "add", idempotencyKey: "k" });
    await operations.runAs(ben, { operationId: "add", idempotencyKey: "k" });
    expect(made).toBe(2);
  });
});

describe("the run log", () => {
  it("says who, which operation, when and how it ended, and never an argument value", async () => {
    const seen: unknown[] = [];
    const { operations } = desk({ actor: () => ana, onRun: (run) => seen.push(run) });
    await operations.run({ operationId: "close-ticket", args: { id: "T-1", resolution: SECRET }, surfaceId: "desk", route: "/tickets" });
    await operations.run({ operationId: "close-ticket", args: { id: "T-1", resolution: SECRET, version: "x" } });
    const first = await operations.run({ operationId: "delete-ticket", args: { id: "T-4" } });
    await operations.run({ operationId: "delete-ticket", args: { id: "T-4" }, approval: allow(first.approval!, { reason: "Duplicate" }) });
    const runs = operations.runs();
    expect(runs.map((r) => [r.operationId, r.status])).toEqual([
      ["delete-ticket", OperationStatus.DONE],
      ["delete-ticket", OperationStatus.NEEDS_APPROVAL],
      ["close-ticket", OperationStatus.INVALID],
      ["close-ticket", OperationStatus.DONE],
    ]);
    expect(runs[3]).toMatchObject({ id: "run-1", actor: ana, startedAt: "2026-12-05T10:00:00.000Z", surfaceId: "desk", route: "/tickets", affected: 1n });
    expect(runs[3]?.digest).toBe(await approvalDigest({ subject: { operation: "close-ticket", args: { id: "T-1", resolution: SECRET, version: null, priority: null } } }));
    expect(runs[2]?.digest).toBe("");
    expect(runs[0]).toMatchObject({ approvalId: first.approval!.id, reason: "Duplicate", digest: first.approval!.digest });
    const text = JSON.stringify(runs, (_k, v: unknown) => (typeof v === "bigint" ? String(v) : v));
    expect(text).not.toContain("zebra");
    expect(text).not.toContain("T-4");
    expect(seen).toHaveLength(4);
    // A surface id or a route is cut short, so it cannot carry much either.
    await operations.run({ operationId: "close-ticket", args: { id: "T-2", resolution: "x" }, route: `/${"r".repeat(5000)}`, surfaceId: "s".repeat(5000) });
    expect(operations.runs()[0]).toMatchObject({ route: `/${"r".repeat(199)}`, surfaceId: "s".repeat(200) });
  });

  it("lists newest first, by operation and by page", async () => {
    const { operations } = desk({ actor: () => ana });
    for (const id of ["T-1", "T-2", "T-3"]) await operations.run({ operationId: "close-ticket", args: { id, resolution: "x" } });
    await operations.run({ operationId: "delete-ticket", args: { id: "T-4" } });
    expect((await operations.listRuns({})).runs.map((r) => r.id)).toEqual(["run-4", "run-3", "run-2", "run-1"]);
    const page = await operations.listRuns({ operationId: "close-ticket", pageSize: 2 });
    expect(page.runs.map((r) => r.id)).toEqual(["run-3", "run-2"]);
    expect((await operations.listRuns({ operationId: "close-ticket", pageSize: 2, pageToken: page.nextPageToken })).runs.map((r) => r.id)).toEqual(["run-1"]);
  });
});

describe("createOperationHandler: the rules with no server", () => {
  const add = (made: { n: number }): OperationSpec[] => [
    { id: "add", effect: "create", args: [{ name: "name", label: "Name", type: "text", required: true }], run: () => ({ affected: 1, result: { n: ++made.n } }) },
    { id: "remove", effect: "delete", args: [{ name: "name", label: "Name", type: "text", required: true }], run: () => ({ affected: 1, result: { n: --made.n } }) },
  ];

  it("shares answers and waiting approvals between two servers through one store", async () => {
    const made = { n: 0 };
    const store = memoryOperationStore();
    const one = createOperationHandler({ operations: add(made), store });
    const two = createOperationHandler({ operations: add(made), store });
    const first = await one.runAs(ana, { operationId: "add", args: { name: "a" }, idempotencyKey: "k" });
    // The retry lands on the other server: one run, the first answer.
    const retry = await two.runAs(ana, { operationId: "add", args: { name: "a" }, idempotencyKey: "k" });
    expect(made.n).toBe(1);
    expect(retry.runId).toBe(first.runId);
    // Asked on one server, answered on the other, and usable once.
    const asked = await one.runAs(ana, { operationId: "remove", args: { name: "a" }, idempotencyKey: "r" });
    expect(asked.status).toBe(OperationStatus.NEEDS_APPROVAL);
    const done = await two.runAs(ana, { operationId: "remove", args: { name: "a" }, idempotencyKey: "r", approval: allow(asked.approval!) });
    expect(done.status).toBe(OperationStatus.DONE);
    expect((await one.runAs(ana, { operationId: "remove", args: { name: "a" }, idempotencyKey: "r2", approval: allow(asked.approval!) })).status).toBe(OperationStatus.REFUSED);
    expect(made.n).toBe(0);
    expect((await two.listRuns({})).runs.map((r) => r.status)).toEqual([OperationStatus.REFUSED, OperationStatus.DONE, OperationStatus.NEEDS_APPROVAL, OperationStatus.DONE]);
  });

  it("runs once when two servers take the same approval at the same moment", async () => {
    const made = { n: 1 };
    const memory = memoryOperationStore();
    // Both servers read the waiting approval before either removes it.
    let release!: () => void;
    const both = new Promise<void>((resolve) => (release = resolve));
    let readers = 0;
    const store: OperationStore = {
      ...memory,
      async getApproval(id) {
        const waiting = memory.getApproval(id);
        if (++readers === 2) release();
        await both;
        return waiting;
      },
    };
    const one = createOperationHandler({ operations: add(made), store });
    const two = createOperationHandler({ operations: add(made), store });
    const asked = await one.run({ operationId: "remove", args: { name: "a" } });
    const answers = await Promise.all([one, two].map((server) => server.run({ operationId: "remove", args: { name: "a" }, approval: allow(asked.approval!) })));
    expect(answers.map((a) => a.status).sort()).toEqual([OperationStatus.DONE, OperationStatus.REFUSED]);
    expect(made.n).toBe(0);
  });

  it("gives the answer it reached when the run log cannot be written, and reports it", async () => {
    const made = { n: 0 };
    const reported: unknown[] = [];
    const store: OperationStore = {
      ...memoryOperationStore(),
      appendRun() {
        throw new Error("disk full");
      },
    };
    const handler = createOperationHandler({ operations: add(made), store, onError: (error) => reported.push(error) });
    expect((await handler.run({ operationId: "add", args: { name: "a" } })).status).toBe(OperationStatus.DONE);
    expect(reported).toHaveLength(1);
  });

  it("treats `run` as nobody signed in, and makes ids no two servers share", async () => {
    const handler = createOperationHandler({ operations: [{ id: "mine", effect: "update", args: [], allow: (ctx) => ctx.actor !== undefined, run: () => ({ affected: 1 }) }] });
    const nobody = await handler.run({ operationId: "mine" });
    expect(nobody.status).toBe(OperationStatus.REFUSED);
    const someone = await handler.runAs(ana, { operationId: "mine" });
    expect(someone.status).toBe(OperationStatus.DONE);
    expect(someone.runId).toMatch(/^run-[0-9a-f-]{36}$/);
    expect(someone.runId).not.toBe(nobody.runId);
  });

  it("imports no server, transport or engine", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    // Everything the server entry reaches, followed through its relative imports.
    const seen = new Set<string>();
    const outside = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const match of fs.readFileSync(file, "utf8").matchAll(/from\s+"([^"]+)"/g)) {
        const name = match[1]!;
        if (name.startsWith(".")) visit(path.resolve(path.dirname(file), name.replace(/\.js$/, ".ts")));
        else outside.add(name);
      }
    };
    visit(path.resolve(import.meta.dirname, "server.ts"));
    expect([...outside].sort()).toEqual(["@bufbuild/protobuf", "@surfaces-ui/proto", "apache-arrow"]);
  });
});
