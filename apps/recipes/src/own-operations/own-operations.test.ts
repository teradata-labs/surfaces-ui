import fs from "node:fs";
import path from "node:path";
import type { JsonObject } from "@bufbuild/protobuf";
import { type Operations, approvalDigest } from "@surfaces-ui/data";
import { ApprovalRisk, OperationStatus } from "@surfaces-ui/proto";
import { beforeEach, describe, expect, it } from "vitest";
import { httpOperations } from "./httpOperations.js";
import { type Ticket, ticketDesk, ticketHandler } from "./operations.js";
import { type Session, operationsRoute } from "./route.js";

// The session a real app already has: here a cookie looked up in a table.
const sessions: Record<string, { id: string; name: string }> = { "s-ana": { id: "u-ana", name: "Ana" }, "s-ben": { id: "u-ben", name: "Ben" } };
const session: Session = (request) => sessions[/(?:^|;\s*)session=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1] ?? ""];

let tickets: Map<string, Ticket>;
let POST: (request: Request) => Promise<Response>;
/** The page's client, with `fetch` going straight to the route handler: no port, no Surfaces server. */
const as = (cookie?: string): Operations =>
  httpOperations({ url: "https://app.example/api/operations", fetch: (url, init) => POST(new Request(url as string, { ...init, headers: { ...(init?.headers as Record<string, string>), ...(cookie ? { cookie: `session=${cookie}` } : {}) } })) });

beforeEach(() => {
  tickets = ticketDesk();
  POST = operationsRoute(ticketHandler(tickets), session);
});

describe("operations from your own route handler", () => {
  it("lists what the backend defines, and none of its code", async () => {
    const { operations } = await as("s-ana").listOperations({});
    expect(operations.map((o) => [o.id, o.risk, o.args.map((a) => a.name)])).toEqual([
      ["close-ticket", ApprovalRisk.LOW, ["id", "resolution", "version"]],
      ["delete-ticket", ApprovalRisk.IRREVERSIBLE, ["id"]],
    ]);
    expect((await as("s-ana").getOperation({ id: "delete-ticket" })).operation?.reasonRequired).toBe(true);
    await expect(as("s-ana").getOperation({ id: "nope" })).rejects.toThrow(/No operation/);
  });

  it("runs a low risk operation once for one press", async () => {
    const page = as("s-ben");
    const reply = await page.run({ operationId: "close-ticket", args: { id: "T-1", resolution: "Tax table updated", version: 1 }, idempotencyKey: "press-1" });
    expect(reply).toMatchObject({ status: OperationStatus.DONE, message: "Ticket closed.", affected: 1n, result: { id: "T-1", version: 2 } });
    expect(tickets.get("T-1")).toMatchObject({ status: "closed", owner: "u-ben" });
    // The reply was lost and the page tries again: the first answer, and no second write.
    expect((await page.run({ operationId: "close-ticket", args: { id: "T-1", resolution: "Tax table updated", version: 1 }, idempotencyKey: "press-1" })).runId).toBe(reply.runId);
    expect(tickets.get("T-1")?.version).toBe(2);
  });

  it("answers bad arguments by field, a stale edit, and a caller it does not know", async () => {
    const bad = await as("s-ana").run({ operationId: "close-ticket", args: { id: "one", table: "users" } });
    expect(bad.status).toBe(OperationStatus.INVALID);
    expect(bad.errors.map((e) => e.field).sort()).toEqual(["id", "resolution", "table", "version"]);
    expect((await as("s-ana").run({ operationId: "close-ticket", args: { id: "T-3", resolution: "x", version: 2 } })).status).toBe(OperationStatus.STALE);
    const nobody = await as().run({ operationId: "close-ticket", args: { id: "T-1", resolution: "x", version: 1 } });
    expect(nobody.status).toBe(OperationStatus.REFUSED);
    expect(nobody.message).toMatch(/Nobody is signed in/);
    expect([...tickets.values()].every((t) => t.status === "open")).toBe(true);
  });

  it("deletes only for the owner, after approval of exactly that ticket, with a reason", async () => {
    // Ben does not own T-1.
    expect((await as("s-ben").run({ operationId: "delete-ticket", args: { id: "T-1" } })).status).toBe(OperationStatus.REFUSED);
    const page = as("s-ana");
    const asked = await page.run({ operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: "press-2" });
    expect(asked.status).toBe(OperationStatus.NEEDS_APPROVAL);
    const request = asked.approval!;
    expect(request).toMatchObject({ title: "Delete ticket?", risk: ApprovalRisk.IRREVERSIBLE, reasonRequired: true, subject: { operation: "delete-ticket", args: { id: "T-1" } } });
    // The page works the digest out again from what it shows before it offers the button.
    expect(await approvalDigest({ subject: request.subject as JsonObject })).toBe(request.digest);
    const answer = { id: request.id, allow: true, digest: request.digest, reason: "Raised twice; the other one is T-9" };

    // Approved for T-1, sent for T-3: refused, and the approval is spent.
    expect((await page.run({ operationId: "delete-ticket", args: { id: "T-3" }, idempotencyKey: "press-2", approval: answer })).status).toBe(OperationStatus.REFUSED);
    expect(tickets.size).toBe(3);

    const again = await page.run({ operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: "press-3" });
    const done = await page.run({ operationId: "delete-ticket", args: { id: "T-1" }, idempotencyKey: "press-3", approval: { ...answer, id: again.approval!.id } });
    expect(done).toMatchObject({ status: OperationStatus.DONE, affected: 1n });
    expect(tickets.has("T-1")).toBe(false);
  });

  it("keeps a run log with who and how it ended, and no argument value", async () => {
    const page = as("s-ana");
    await page.run({ operationId: "close-ticket", args: { id: "T-3", resolution: "Limit raised: marigold-4417", version: 3 }, route: "/tickets/T-3" });
    await page.run({ operationId: "close-ticket", args: { id: "T-3", resolution: "again", version: 3 } });
    const { runs } = await page.listRuns({});
    expect(runs.map((r) => [r.operationId, r.status, r.actor?.name])).toEqual([
      ["close-ticket", OperationStatus.STALE, "Ana"],
      ["close-ticket", OperationStatus.DONE, "Ana"],
    ]);
    expect(JSON.stringify(runs, (_k, v: unknown) => (typeof v === "bigint" ? String(v) : v))).not.toMatch(/marigold|Limit raised/);
  });

  it("refuses what is not a call", async () => {
    const send = (init: RequestInit) => POST(new Request("https://app.example/api/operations", init));
    expect((await send({ method: "GET" })).status).toBe(405);
    expect((await send({ method: "POST", body: "call=run", headers: { "content-type": "application/x-www-form-urlencoded" } })).status).toBe(415);
    expect((await send({ method: "POST", body: "{", headers: { "content-type": "application/json" } })).status).toBe(400);
    expect((await send({ method: "POST", body: JSON.stringify({ call: "dropTable" }), headers: { "content-type": "application/json" } })).status).toBe(400);
    expect((await send({ method: "POST", body: JSON.stringify({ call: "run", request: { args: "x".repeat(70_000) } }), headers: { "content-type": "application/json" } })).status).toBe(413);
  });

  it("needs no Surfaces server: nothing here imports the dev server, Connect or an engine", () => {
    const here = import.meta.dirname;
    const imports = ["operations.ts", "route.ts", "httpOperations.ts"].flatMap((file) => [...fs.readFileSync(path.join(here, file), "utf8").matchAll(/from\s+"([^".][^"]*)"/g)].map((m) => m[1]));
    expect([...new Set(imports)].sort()).toEqual(["@bufbuild/protobuf", "@surfaces-ui/data", "@surfaces-ui/data/server", "@surfaces-ui/proto"]);
  });
});
