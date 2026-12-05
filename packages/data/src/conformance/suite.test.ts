// The suite itself: that it catches an adapter that breaks a rule, and says which.
import fs from "node:fs";
import path from "node:path";
import { create } from "@bufbuild/protobuf";
import { CountRequestSchema, ExecuteRequestSchema, type ExecuteResponse, ExecuteResponseSchema, type ViewQuery, ViewQuerySchema } from "@surfaces-ui/proto";
import { describe, expect, it } from "vitest";
import type { DataSource } from "../datasource.js";
import { memoryDataSource } from "../memory.js";
import { memoryOperations } from "../operations-handler.js";
import { memoryStorage } from "../storage.js";
import {
  type ConformanceReport,
  assertConformance,
  checkAgentBackend,
  checkDataSource,
  checkOperations,
  checkStateStorage,
  conformanceFixtureCsv,
  conformanceFixtureSql,
  conformanceOperations,
  conformanceRows,
  dataSourceChecks,
  formatReport,
  nodeTestConformance,
} from "./index.js";

const good = () => memoryDataSource({ sourceId: "memory", tables: { conformance_items: conformanceRows.map((r) => ({ ...r, added: new Date(`${r.added}T00:00:00Z`) })) } });
const failed = (report: ConformanceReport) => report.results.filter((r) => r.status === "failed").map((r) => r.id);
const reason = (report: ConformanceReport, id: string) => report.results.find((r) => r.id === id)?.reason ?? "";
/** A source that changes each query before the real one sees it. */
const bent = (change: (query: ViewQuery) => void): DataSource => {
  const inner = good();
  const changed = (init: { query?: unknown }): ViewQuery => {
    const query = create(ViewQuerySchema, (init.query ?? {}) as ViewQuery);
    change(query);
    return query;
  };
  return { ...inner, execute: (request, options) => inner.execute({ ...create(ExecuteRequestSchema, request), query: changed(request) }, options), count: (request, options) => inner.count({ ...create(CountRequestSchema, request), query: changed(request) }, options) };
};

describe("checkDataSource", () => {
  it("names every operator an adapter that ignores filters gets wrong", async () => {
    const report = await checkDataSource(bent((q) => void (q.filters = [])), { sourceId: "memory" });
    expect(report.ok).toBe(false);
    for (const id of ["filter.eq", "filter.between", "filter.contains", "filter.is-null", "filter.missing-column", "bind.probes", "count.filtered", "stream.empty"]) expect(failed(report)).toContain(id);
    expect(failed(report)).not.toContain("sort.asc-nulls-last");
    expect(reason(report, "filter.eq")).toBe('Sent a ViewQuery with filters [category EQ "fruit"]. Expected 4 rows with id [1, 2, 3, 12]; got 12 rows with id [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]. Not expected: id [4, 5, 6, 7, 8, 9, 10, 11]. The backend must apply every filter itself and return only the rows that match.');
  });

  it("catches a page, a sort and a column list left to the browser", async () => {
    const paged = await checkDataSource(bent((q) => void delete q.page), { sourceId: "memory" });
    expect(failed(paged)).toEqual(expect.arrayContaining(["page.first", "page.offset", "page.walk", "page.past-end", "page.with-filter"]));
    expect(reason(paged, "page.first")).toMatch(/At most 5 rows may come back; got 12/);
    const sorted = await checkDataSource(bent((q) => q.sorts.forEach((s) => void (s.nulls = 0))), { sourceId: "memory" });
    expect(failed(sorted)).toEqual(expect.arrayContaining(["sort.asc-nulls-first", "sort.desc-nulls-first"]));
    expect(reason(sorted, "sort.asc-nulls-first")).toMatch(/the right 12 rows in the wrong order/);
    const columns = await checkDataSource(bent((q) => void (q.columns = [])), { sourceId: "memory", only: ["columns"] });
    expect(failed(columns)).toEqual(["columns.subset", "columns.missing"]);
  });

  it("catches a value pasted into SQL", async () => {
    // What pasting does: a value with a quote ends the text and the rest is a condition that is always true.
    const pasted = bent((q) => void (q.filters = q.filters.filter((f) => !f.values.some((v) => typeof v.kind.value === "string" && /' OR '/.test(v.kind.value)))));
    const report = await checkDataSource(pasted, { sourceId: "memory", only: ["bind"] });
    expect(failed(report)).toEqual(["bind.probes", "bind.in"]);
    expect(reason(report, "bind.probes")).toMatch(/never pasted into SQL/);
  });

  it("catches a stream out of order, a write that ran and an abort that was ignored", async () => {
    const inner = good();
    const noFooter: DataSource = {
      ...inner,
      async *execute(request) {
        for await (const part of inner.execute(request)) if (part.part.case !== "footer") yield part;
      },
    };
    expect(reason(await checkDataSource(noFooter, { sourceId: "memory", only: ["stream.order"] }), "stream.order")).toMatch(/The stream had no footer/);
    const empty = async function* (): AsyncIterable<ExecuteResponse> {
      yield create(ExecuteResponseSchema, { part: { case: "header", value: {} } });
      yield create(ExecuteResponseSchema, { part: { case: "footer", value: {} } });
    };
    const lax: DataSource = { ...inner, execute: (request) => (/^select \* from conformance_items$/i.test(request.query?.baseSql ?? "") ? inner.execute(request) : empty()), count: (request) => inner.count(request) };
    const report = await checkDataSource(lax, { sourceId: "memory", only: ["readonly", "abort", "error"] });
    expect(failed(report)).toEqual(["abort.before", "abort.during", "abort.count", "error.unknown-table", "error.syntax", "readonly.write", "readonly.several"]);
    expect(reason(report, "readonly.write")).toMatch(/DELETE FROM conformance_items WHERE 1 = 0.*read-only/);
  });

  it("skips what is declared unsupported only when the adapter refuses it in words", async () => {
    const inner = good();
    const noGroups: DataSource = {
      ...inner,
      execute(request, options) {
        if (request.query?.groupBy?.length || request.query?.aggregates?.length) throw new Error("This API cannot group or aggregate.");
        return inner.execute(request, options);
      },
      async count(request, options) {
        if (request.query?.groupBy?.length) throw new Error("This API cannot group or aggregate.");
        return inner.count(request, options);
      },
    };
    const undeclared = await checkDataSource(noGroups, { sourceId: "memory", only: ["group"] });
    expect(undeclared.failed).toBe(6);
    expect(reason(undeclared, "group.count")).toMatch(/execute was refused: This API cannot group or aggregate\. If the backend cannot do this, list "group.count" under unsupported/);
    const declared = await checkDataSource(noGroups, { sourceId: "memory", unsupported: ["group", "count.grouped"] });
    expect(declared).toMatchObject({ ok: true, skipped: 7 });
    expect(reason(declared, "group.count")).toBe('Declared unsupported, and the adapter refuses it in words: "This API cannot group or aggregate."');
    // Declared, but answered with every row instead of an error: still a failure.
    const silent = await checkDataSource(bent((q) => void ((q.groupBy = []), (q.aggregates = []))), { sourceId: "memory", unsupported: ["group"], only: ["group.count"] });
    expect(reason(silent, "group.count")).toMatch(/^Declared unsupported, so it must be refused with an error, but it answered\./);
  });

  it("takes a caller's own table, rows and columns", async () => {
    const rows = [
      { sku: "a-1", label: "Anvil", shelf: "north", stock: 4 },
      { sku: "b-2", label: "Bellows", shelf: "north", stock: null },
      { sku: "c-3", label: "Chisel", shelf: "south", stock: 9 },
      { sku: "d-4", label: "Drill", shelf: null, stock: 2 },
    ];
    const report = await checkDataSource(memoryDataSource({ sourceId: "shop", tables: { parts: rows } }), { sourceId: "shop", fixture: { table: "parts", rows, columns: { key: "sku", text: "label", group: "shelf", number: "stock" } } });
    expect(report.ok, formatReport(report)).toBe(true);
    expect(reason(report, "filter.date")).toBe("The fixture names no date column.");
  });

  it("gives up on a call that never answers, and reports a wrong fixture first", async () => {
    const inner = good();
    const hangs: DataSource = { ...inner, cancel: () => new Promise(() => undefined) };
    expect(reason(await checkDataSource(hangs, { sourceId: "memory", only: ["cancel"], timeoutMs: 50 }), "cancel.unknown")).toMatch(/No answer in 0 s/);
    const short = await checkDataSource(memoryDataSource({ tables: { conformance_items: conformanceRows.slice(0, 3) } }), { sourceId: "memory", only: ["fixture"] });
    expect(reason(short, "fixture.rows")).toMatch(/Expected 12 rows .* got 3 rows .* Load the fixture into the table/);
  });
});

describe("the report", () => {
  it("prints, throws for a test runner, and has one entry per check", async () => {
    const seen: string[] = [];
    const report = await checkDataSource(good(), { sourceId: "memory", subject: "mine", onResult: (r) => seen.push(r.id) });
    expect(seen).toEqual(dataSourceChecks.map((c) => c.id));
    expect(new Set(seen).size).toBe(seen.length);
    expect(formatReport(report).split("\n").slice(0, 3)).toEqual(["DataSource conformance: mine", `${dataSourceChecks.length} passed, 0 failed, 0 skipped`, "  ok   methods.required  Every required method is there"]);
    expect(() => assertConformance(report)).not.toThrow();
    const bad = await checkDataSource(bent((q) => void delete q.page), { sourceId: "memory", only: ["page.first"] });
    expect(() => assertConformance(bad)).toThrow(/1 of 1 checks failed\.\n {2}page\.first/);
    expect(formatReport(bad)).toMatch(/FAIL page\.first/);
  });

  it("makes one test per check for node:test", async () => {
    const tests: [string, (context: { skip(reason: string): void }) => unknown][] = [];
    let before: (() => unknown) | undefined;
    nodeTestConformance({ describe: (_name, body) => body(), it: (name, body) => tests.push([name, body]), before: (body) => (before = body) }, "storage", [{ id: "storage.missing", title: "t" }, { id: "storage.text", title: "t" }, { id: "left.out", title: "t" }], () =>
      checkStateStorage({ load: () => "", save: () => undefined }),
    );
    await before!();
    const skipped: string[] = [];
    expect(() => tests[0]![1]({ skip: (r) => skipped.push(r) })).toThrow(/An empty string is a value/);
    expect(() => tests[1]![1]({ skip: (r) => skipped.push(r) })).toThrow(/Expected the same text back/);
    tests[2]![1]({ skip: (r) => skipped.push(r) });
    expect(skipped).toEqual(["Not run."]);
  });
});

describe("the guide", () => {
  it("lists every check of checkDataSource by group and name", () => {
    const guide = fs.readFileSync(path.resolve(import.meta.dirname, "../../../../docs/adapters.md"), "utf8");
    const rows = new Map(
      guide
        .split("\n")
        .filter((line) => /^\| `[a-z]+`/.test(line))
        .flatMap((line) => {
          const [, groups = "", names = ""] = line.split("|");
          return [...groups.matchAll(/`([a-z]+)`/g)].map((m) => [m[1]!, names] as const);
        }),
    );
    for (const check of dataSourceChecks) {
      const [group = "", ...rest] = check.id.split(".");
      const names = rows.get(group) ?? "";
      expect(names.includes(`\`${rest.join(".")}\``) || names.includes(`\`${check.id}\``), `docs/adapters.md does not list ${check.id}`).toBe(true);
    }
  });
});

describe("the standard fixture", () => {
  it("is the same rows as CSV and as SQL for each dialect", () => {
    const csv = conformanceFixtureCsv().trim().split("\n");
    expect(csv[0]).toBe("id,name,category,quantity,price,added");
    expect(csv).toHaveLength(13);
    expect(csv[9]).toBe("9,O'Brien,,5,2,2024-05-09");
    expect(csv[12]).toBe("12,Robert'); DROP TABLE conformance_items;--,fruit,8,4,2024-06-30");
    for (const dialect of ["duckdb", "postgres", "teradata"] as const) {
      const sql = conformanceFixtureSql(dialect);
      expect(sql).toHaveLength(13);
      expect(sql[0]).toMatch(/^CREATE (MULTISET )?TABLE conformance_items \(id INTEGER NOT NULL/);
      expect(sql[10]).toBe("INSERT INTO conformance_items (id, name, category, quantity, price, added) VALUES (10, 'x'' OR ''1''=''1', 'toy', 1, 1, DATE '2024-05-30')");
    }
    expect(conformanceFixtureSql("postgres", "scratch.items")[1]).toMatch(/^INSERT INTO scratch\.items /);
  });
});

describe("checkOperations and checkStateStorage", () => {
  it("catch a store that forgets, a server that trusts the page, and storage that folds keys", async () => {
    const handler = memoryOperations({ operations: conformanceOperations() });
    const ana = { id: "u-ana", name: "Ana" };
    // A route that takes whoever is calling to be signed in, and drops the idempotency key on the way.
    const careless = { ...handler, run: (request: Parameters<typeof handler.run>[0]) => handler.runAs(ana, { ...request, idempotencyKey: "" }) };
    const report = await checkOperations(careless, { anonymous: careless });
    expect(failed(report)).toEqual(expect.arrayContaining(["refused.anonymous", "idempotency.once", "idempotency.double-press", "approval.other-key"]));
    expect(reason(report, "refused.anonymous")).toMatch(/never from the request/);

    const inner = memoryStorage();
    const folded = await checkStateStorage({ load: (key) => inner.load(key.toLowerCase()), save: (key, value) => inner.save(key.toLowerCase(), value) });
    expect(failed(folded)).toEqual(["storage.keys-apart"]);
  });
});

describe("checkAgentBackend", () => {
  const event = (value: unknown) => ({ event: value }) as never;
  const agent = (events: unknown[]) => ({
    async *send() {
      for (const e of events) yield event(e);
    },
  });
  it("catches a turn with no ending, an event after done, and a failure that is thrown", async () => {
    const open = await checkAgentBackend(agent([{ case: "text", value: { delta: "Hi" } }]), { only: ["turn.ends"] });
    expect(reason(open, "turn.ends")).toMatch(/The stream ended on a text event/);
    const late = await checkAgentBackend(agent([{ case: "done", value: { sessionId: "s", generatedBy: "" } }, { case: "text", value: { delta: "Hi" } }, { case: "done", value: { sessionId: "s", generatedBy: "" } }]), { only: ["turn.ends"] });
    expect(reason(late, "turn.ends")).toMatch(/A done event came at place 1 of 3/);
    const works = agent([{ case: "text", value: { delta: "Hi" } }, { case: "done", value: { sessionId: "s", generatedBy: "" } }]);
    const throws = {
      // biome-ignore lint/correctness/useYield: the point is that it throws.
      async *send(): AsyncGenerator<never> {
        throw new Error("fetch failed");
      },
    };
    const report = await checkAgentBackend(works, { failing: throws });
    expect(failed(report)).toEqual(["abort.before", "error.event"]);
    expect(reason(report, "error.event")).toMatch(/yield errorEvent\(error\)/);
  });
});
