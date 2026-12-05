import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createConnectTransport } from "@connectrpc/connect-node";
import { connectDataSource, connectForms, connectOperations, connectPipelines, connectSemantics, connectSurfaceLibrary } from "@surfaces-ui/client-connect";
import { type Forms, type Operations, SemanticModelError, StaleSemanticModelError, StaleSurfaceError, type SurfaceLibrary, collect, toRows } from "@surfaces-ui/data";
import { ApprovalRisk, FilterOperator, OperationStatus, SurfaceKind } from "@surfaces-ui/proto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openSources, serverOptions } from "./config.js";
import { type SurfacesServer, createSurfacesServer } from "./server.js";

let server: SurfacesServer;
let store: string;
let forms: Forms;
let operations: Operations;
const changed: string[] = [];
let library: SurfaceLibrary;
let transport: ReturnType<typeof createConnectTransport>;
let serverUrl: string;

beforeAll(async () => {
  store = fs.mkdtempSync(path.join(os.tmpdir(), "surfaces-stores-"));
  const config = {
    seeds: true,
    discovery: { storeDir: store },
    forms: [{ id: "feedback", title: "Feedback", fields: [{ name: "score", label: "Score", type: "integer" as const, required: true, min: 1, max: 5 }] }],
    operations: [
      {
        id: "rename-store",
        title: "Rename a store",
        effect: "update" as const,
        target: "retail.stores",
        args: [
          { name: "store_id", label: "Store", type: "integer" as const, required: true },
          { name: "name", label: "Name", type: "text" as const, required: true, maxLength: 60 },
        ],
        run(args: Record<string, unknown>) {
          if (args.name === "explode") throw new Error(`cannot write ${String(args.name)} for store ${String(args.store_id)}`);
          changed.push(`rename ${String(args.store_id)}`);
          return { affected: 1, result: { store_id: args.store_id as number } };
        },
      },
      {
        id: "close-store",
        title: "Close a store",
        effect: "delete" as const,
        args: [{ name: "store_id", label: "Store", type: "integer" as const, required: true }],
        run(args: Record<string, unknown>) {
          changed.push(`close ${String(args.store_id)}`);
          return { affected: 1 };
        },
      },
      {
        id: "audit-stores",
        title: "Audit stores",
        effect: "call" as const,
        args: [],
        takesMatching: true,
        matchingKey: "store_id",
        run(_args: Record<string, unknown>, ctx: { rows?: { key: string }[] }) {
          changed.push(`audit ${ctx.rows?.length}`);
          return {};
        },
      },
      {
        id: "members-only",
        effect: "update" as const,
        args: [],
        allow: (ctx: { actor?: { id: string } }) => ctx.actor?.id === "u-ana",
        run(_args: Record<string, unknown>, ctx: { actor?: { id: string } }) {
          changed.push(`members ${ctx.actor?.id}`);
          return { affected: 1 };
        },
      },
    ],
    // A stand-in for a host's sign-in: the server reads who is calling from its own header check.
    operationActor: (headers: Headers) => (headers.get("authorization") === "Bearer ana-session" ? { id: "u-ana", name: "Ana" } : undefined),
  };
  server = await createSurfacesServer(await serverOptions(config, await openSources(config, store), store));
  const { url } = await server.listen(0);
  serverUrl = url;
  transport = createConnectTransport({ baseUrl: url, httpVersion: "1.1" });
  forms = connectForms({ transport });
  operations = connectOperations({ transport });
  library = connectSurfaceLibrary({ transport });
}, 120_000);
afterAll(async () => {
  await server?.close();
  if (store) fs.rmSync(store, { recursive: true, force: true });
});

describe("seeds", () => {
  it("serves the six industry models when seeds are on", async () => {
    const data = connectDataSource({ transport });
    const { sources } = await data.listSources({});
    expect(sources.map((s) => s.id).sort()).toEqual(["fraud", "healthcare", "manufacturing", "retail", "telco", "transportation"]);
    const result = await collect(data.execute({ sourceId: "retail", query: { baseSql: "SELECT count(*) AS n FROM orders" } }));
    expect(Number(toRows(result.table)[0]!.n)).toBeGreaterThan(0);
  });

  it("offers each seed's pipeline", async () => {
    const { pipelines } = await connectPipelines({ transport }).listPipelines({});
    expect(pipelines.map((p) => p.id)).toContain("retail-sales");
    expect(pipelines).toHaveLength(6);
  });
});

describe("semantic models", () => {
  it("serves each seed's starter models, checks a save against the data, and keeps it as a file", async () => {
    const semantics = connectSemantics({ transport });
    const retail = (await semantics.listSemanticModels({ sourceId: "retail" })).models.map((m) => m.name);
    expect(retail).toContain("sales_lines");
    expect((await semantics.listSemanticModels({})).models.map((m) => m.sourceId)).toEqual(expect.arrayContaining(["healthcare", "fraud", "telco", "transportation", "manufacturing"]));
    const { model } = await semantics.getSemanticModel({ name: "sales_lines" });
    expect(model?.metrics.map((m) => m.name)).toContain("refund_rate");

    // A field over a column the query does not return is refused, and says why.
    const wrong = { ...model!, dimensions: [...model!.dimensions, { $typeName: "surfaces.v1.Dimension" as const, name: "colour", label: "Colour", column: "colour", kind: 1, grain: "", description: "", definedBy: "Ana" }] };
    await expect(semantics.saveSemanticModel({ model: wrong, expectedVersion: model!.version })).rejects.toThrow(/"colour"/);
    await expect(semantics.saveSemanticModel({ model: wrong, expectedVersion: model!.version })).rejects.toBeInstanceOf(SemanticModelError);
    // A query that writes is refused by the read-only source.
    await expect(semantics.saveSemanticModel({ model: { ...model!, sql: "DELETE FROM orders" }, expectedVersion: model!.version })).rejects.toThrow(/does not run/);

    const saved = await semantics.saveSemanticModel({ model: { ...model!, metrics: [...model!.metrics, { $typeName: "surfaces.v1.Metric" as const, name: "cost_share", label: "Cost share", expression: "cost / revenue", format: "percent", description: "", definedBy: "Ana" }], savedBy: "Ana" }, expectedVersion: model!.version, note: "Added cost share" });
    expect(saved.model?.version).toBe(model!.version + 1);
    await expect(semantics.saveSemanticModel({ model: model!, expectedVersion: model!.version })).rejects.toBeInstanceOf(StaleSemanticModelError);
    const file = JSON.parse(fs.readFileSync(path.join(store, "semantic", "sales_lines.json"), "utf8"));
    expect(file.at(-1).note).toBe("Added cost share");
    expect(file.at(-1).model.metrics.at(-1)).toMatchObject({ name: "cost_share", expression: "cost / revenue", definedBy: "Ana" });
  });
});

describe("forms", () => {
  it("lists configured and seed forms", async () => {
    const { forms: all } = await forms.listForms({});
    expect(all.map((f) => f.id)).toEqual(expect.arrayContaining(["feedback", "retail-store-visit"]));
    expect(all.find((f) => f.id === "retail-store-visit")?.target).toBe("retail.store_visits");
  });

  it("keeps a valid submission in a JSON-lines file and lists it", async () => {
    const response = await forms.submit({ formId: "feedback", values: { score: "4" }, idempotencyKey: "a" });
    expect(response.fieldErrors).toEqual([]);
    expect(response.submission?.values).toEqual({ score: 4 });
    const file = path.join(store, "forms", "feedback.jsonl");
    expect(fs.readFileSync(file, "utf8").trim().split("\n")).toHaveLength(1);
    const again = await forms.submit({ formId: "feedback", values: { score: "4" }, idempotencyKey: "a" });
    expect(again.submission?.id).toBe(response.submission?.id);
    expect(fs.readFileSync(file, "utf8").trim().split("\n")).toHaveLength(1);
    const { submissions } = await forms.listSubmissions({ formId: "feedback" });
    expect(submissions.map((s) => s.id)).toEqual([response.submission?.id]);
    // Two more within the same millisecond still list newest first (found by the conformance suite).
    const second = await forms.submit({ formId: "feedback", values: { score: 2 } });
    const third = await forms.submit({ formId: "feedback", values: { score: 3 } });
    expect((await forms.listSubmissions({ formId: "feedback" })).submissions.map((s) => s.id)).toEqual([third.submission?.id, second.submission?.id, response.submission?.id]);
  });

  it("refuses bad values and unknown forms, storing nothing", async () => {
    const bad = await forms.submit({ formId: "feedback", values: { score: "nine", extra: "x" } });
    expect(bad.submission).toBeUndefined();
    expect(bad.fieldErrors.map((e) => e.field).sort()).toEqual(["extra", "score"]);
    const unknown = await forms.submit({ formId: "../../etc/passwd", values: {} });
    expect(unknown.submission).toBeUndefined();
    expect(unknown.message).toMatch(/No form/);
    expect(fs.readdirSync(path.join(store, "forms"))).toEqual(["feedback.jsonl"]);
  });
});

describe("saved surfaces", () => {
  const document = { title: "Orders", root: "root", components: [{ id: "root", component: "Text", text: "Orders" }] };

  it("saves as a file, versions, and refuses a stale save", async () => {
    const first = await library.saveSurface({ surface: { id: "orders-page", kind: SurfaceKind.DASHBOARD, title: "Orders", document } });
    expect(first.surface?.version).toBe(1);
    expect(fs.existsSync(path.join(store, "surfaces", "orders-page.json"))).toBe(true);
    const second = await library.saveSurface({ surface: { id: "orders-page", kind: SurfaceKind.DASHBOARD, title: "Orders v2", document }, expectedVersion: 1 });
    expect(second.surface?.version).toBe(2);
    await expect(library.saveSurface({ surface: { id: "orders-page", title: "Late", document }, expectedVersion: 1 })).rejects.toBeInstanceOf(StaleSurfaceError);
    const { versions } = await library.listSurfaceVersions({ id: "orders-page" });
    expect(versions).toHaveLength(2);
    const { surfaces } = await library.listSurfaces({ kind: SurfaceKind.DASHBOARD });
    expect(surfaces.map((s) => s.title)).toEqual(["Orders v2"]);
  });

  it("deletes the file", async () => {
    await library.deleteSurface({ id: "orders-page" });
    expect(fs.existsSync(path.join(store, "surfaces", "orders-page.json"))).toBe(false);
    await expect(library.getSurface({ id: "orders-page" })).rejects.toThrow(/No saved surface/);
  });
});

describe("operations", () => {
  const SECRET = "Harbour-zebra-7731";
  const logFile = () => path.join(store, "operations", "runs.jsonl");
  const stores = { baseSql: "SELECT * FROM stores" };

  it("lists what the config defines, without its code", async () => {
    const { operations: all } = await operations.listOperations({});
    expect(all.map((o) => [o.id, o.risk])).toEqual([
      ["rename-store", ApprovalRisk.LOW],
      ["close-store", ApprovalRisk.HIGH],
      ["audit-stores", ApprovalRisk.HIGH],
      ["members-only", ApprovalRisk.LOW],
    ]);
    expect((await operations.getOperation({ id: "rename-store" })).operation?.args.map((a) => a.name)).toEqual(["store_id", "name"]);
    await expect(operations.getOperation({ id: "nope" })).rejects.toThrow(/No operation/);
  });

  it("runs a low risk operation over Connect, once per idempotency key", async () => {
    const reply = await operations.run({ operationId: "rename-store", args: { store_id: "7", name: SECRET }, idempotencyKey: "press-1", surfaceId: "stores", route: "/stores/7" });
    expect(reply).toMatchObject({ status: OperationStatus.DONE, affected: 1n, result: { store_id: 7 } });
    const again = await operations.run({ operationId: "rename-store", args: { store_id: "7", name: SECRET }, idempotencyKey: "press-1" });
    expect(again.runId).toBe(reply.runId);
    expect(changed).toEqual(["rename 7"]);
  });

  it("answers bad arguments and unknown operations without running anything", async () => {
    const bad = await operations.run({ operationId: "rename-store", args: { store_id: "seven", name: SECRET, table: "users" } });
    expect(bad.status).toBe(OperationStatus.INVALID);
    expect(bad.errors.map((e) => e.field).sort()).toEqual(["store_id", "table"]);
    const unknown = await operations.run({ operationId: "../../etc/passwd", args: {} });
    expect(unknown.status).toBe(OperationStatus.INVALID);
    expect(changed).toEqual(["rename 7"]);
  });

  it("asks for approval, then runs only what was approved", async () => {
    const first = await operations.run({ operationId: "close-store", args: { store_id: 3 }, idempotencyKey: "press-2" });
    expect(first.status).toBe(OperationStatus.NEEDS_APPROVAL);
    expect(first.approval).toMatchObject({ title: "Close a store?", risk: ApprovalRisk.HIGH, subject: { operation: "close-store", args: { store_id: 3 } } });
    const answer = { id: first.approval!.id, allow: true, digest: first.approval!.digest };
    const other = await operations.run({ operationId: "close-store", args: { store_id: 4 }, idempotencyKey: "press-2", approval: answer });
    expect(other.status).toBe(OperationStatus.REFUSED);
    const second = await operations.run({ operationId: "close-store", args: { store_id: 3 }, idempotencyKey: "press-3" });
    const done = await operations.run({ operationId: "close-store", args: { store_id: 3 }, idempotencyKey: "press-3", approval: { id: second.approval!.id, allow: true, digest: second.approval!.digest } });
    expect(done.status).toBe(OperationStatus.DONE);
    expect(changed.filter((c) => c.startsWith("close"))).toEqual(["close 3"]);
  });

  it("reads the rows of a run over matching itself, through the engine", async () => {
    const data = connectDataSource({ transport });
    const count = toRows((await collect(data.execute({ sourceId: "retail", query: { ...stores, filters: [{ column: "store_id", operator: FilterOperator.LTE, values: [{ kind: { case: "intValue", value: 5n } }] }] } }))).table).length;
    expect(count).toBeGreaterThan(0);
    const run = { operationId: "audit-stores", matchingSourceId: "retail", matching: { ...stores, filters: [{ column: "store_id", operator: FilterOperator.LTE, values: [{ kind: { case: "intValue" as const, value: 5n } }] }] } };
    const first = await operations.run(run);
    expect(first.status).toBe(OperationStatus.NEEDS_APPROVAL);
    expect(first.approval?.subject).toMatchObject({ matching: { sourceId: "retail", rows: count } });
    const done = await operations.run({ ...run, approval: { id: first.approval!.id, allow: true, digest: first.approval!.digest } });
    expect(done).toMatchObject({ status: OperationStatus.DONE, affected: BigInt(count) });
    expect(changed).toContain(`audit ${count}`);
    // A query that changes data is refused by the read-only path, so nothing runs.
    const write = await operations.run({ operationId: "audit-stores", matchingSourceId: "retail", matching: { baseSql: "DELETE FROM stores" } });
    expect(write.status).toBe(OperationStatus.FAILED);
  });

  it("takes who is calling from the server's own check, never from the request", async () => {
    const plain = await operations.run({ operationId: "members-only", approval: { id: "x", allow: true, decidedBy: { id: "u-ana", name: "Ana" } } });
    expect(plain.status).toBe(OperationStatus.REFUSED);
    expect(plain.message).toMatch(/Nobody is signed in/);
    const signedIn = connectOperations({ transport: createConnectTransport({ baseUrl: serverUrl, httpVersion: "1.1", interceptors: [(next) => (req) => (req.header.set("Authorization", "Bearer ana-session"), next(req))] }) });
    expect((await signedIn.run({ operationId: "members-only" })).status).toBe(OperationStatus.DONE);
    expect(changed).toContain("members u-ana");
  });

  it("keeps a run log with no argument value in it", async () => {
    await operations.run({ operationId: "rename-store", args: { store_id: 9, name: "explode" } });
    const text = fs.readFileSync(logFile(), "utf8");
    const lines = text.trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(lines.length).toBeGreaterThanOrEqual(9);
    expect(lines[0]).toMatchObject({ operationId: "rename-store", status: "OPERATION_STATUS_DONE", surfaceId: "stores", route: "/stores/7", affected: "1" });
    expect(String(lines[0]!.digest)).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(new Set(lines.map((l) => l.status))).toEqual(new Set(["OPERATION_STATUS_DONE", "OPERATION_STATUS_INVALID", "OPERATION_STATUS_NEEDS_APPROVAL", "OPERATION_STATUS_REFUSED", "OPERATION_STATUS_FAILED"]));
    expect(lines.find((l) => l.actor)).toMatchObject({ operationId: "members-only", actor: { id: "u-ana", name: "Ana" } });
    // No value a caller sent: not the name, not what the failing handler put in its error, not a field of the arguments.
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("zebra");
    expect(text).not.toContain("explode");
    expect(text).not.toContain("passwd");
    expect(text).not.toMatch(/"(args|store_id|subject|values)"/);
    expect(fs.readdirSync(path.join(store, "operations"))).toEqual(["runs.jsonl"]);

    const { runs } = await operations.listRuns({ operationId: "close-store" });
    expect(runs.map((r) => r.status)).toEqual([OperationStatus.DONE, OperationStatus.NEEDS_APPROVAL, OperationStatus.REFUSED, OperationStatus.NEEDS_APPROVAL]);
    expect((await operations.listRuns({ pageSize: 2 })).nextPageToken).toBe("2");
  });
});
