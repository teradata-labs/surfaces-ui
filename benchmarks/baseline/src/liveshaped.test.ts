import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Ledger } from "./cost.ts";
import { evalById } from "./evals.ts";
import { FakeModel } from "./fake.ts";
import { loadFixtures } from "./fixtures.ts";
import { refusal } from "./liveguard.ts";
import { type LiveSchema, liveEditMessages, liveMessages } from "./prompts.ts";
import { liveTablesOf, liveViewTables, shapedKey } from "./pull.ts";
import { liveBesideDuckDb, report } from "./report.ts";
import { Bench, type Options } from "./runner.ts";
import { optionsRecord } from "./skill.ts";
import { Store } from "./store.ts";
import { tablesOfSet } from "./tables.ts";
import { type Connection, currentDatabase, loggedConnection, query } from "./teradata.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const synthetic = JSON.parse(readFileSync(path.join(here, "../fixtures-synthetic/live-schema.json"), "utf8")) as LiveSchema;
const fixtures = loadFixtures(path.join(here, "../fixtures-synthetic"), [...tablesOfSet("holdout"), ...tablesOfSet("holdout2")].map((t) => t.name));

/** A fake driver connection that records what it was sent, answering with the shape and count of whatever table it is asked about. */
function fakeConnection(sent: string[] = []): Connection {
  let described: unknown[][] = [];
  let rows: unknown[][] = [];
  return {
    cursor: () => ({
      async executeAsync(sql: string) {
        sent.push(sql);
        const spec = tablesOfSet("holdout").concat(tablesOfSet("holdout2")).find((t) => new RegExp(`\\.${t.name}\\b`).test(sql));
        if (/DATABASE/i.test(sql) && /^SELECT DATABASE$/i.test(sql.trim())) [described, rows] = [[["Current Database\tCV"]], [["MyOwnDb  "]]];
        else if (/COUNT\(\*\)/i.test(sql)) [described, rows] = [[["Count(*)\tBIGINT"]], [[spec ? 7 : 0]]];
        else if (/WHERE 1 = 0/i.test(sql) && spec) [described, rows] = [spec.columns.map((c) => [`${c.name}\t${c.kind === "num" ? "DECIMAL(12,2)" : c.kind === "int" ? "INTEGER" : "VARCHAR(40)"}`]), []];
        else [described, rows] = [[["x\tINTEGER"]], [[1]]];
      },
      fetchall: () => rows,
      fetchmany: () => rows,
      get description() {
        return described;
      },
      close: () => undefined,
    }),
    closeAsync: async () => undefined,
  };
}

describe("the page's connection is read only", () => {
  const entries: { sql: string; error?: string }[] = [];
  const open = (sent: string[]) => loggedConnection({}, (e) => entries.push(e), async () => fakeConnection(sent));
  it("refuses DDL, DML and a second statement, and runs a SELECT, a WITH and the engine's EXPLAIN", async () => {
    const sent: string[] = [];
    const connection = await open(sent)();
    const cursor = await connection.cursor();
    const refused = [
      "CREATE VIEW mydb.x AS SELECT 1",
      "REPLACE VIEW mydb.x AS SELECT 1",
      "DROP VIEW mydb.fraud_monthly",
      "DROP TABLE mydb.x",
      "INSERT INTO mydb.x VALUES (1)",
      "UPDATE mydb.x SET a = 1",
      "DELETE FROM mydb.x",
      "COMMENT ON VIEW mydb.x AS 'x'",
      "GRANT SELECT ON mydb.x TO public",
      "CALL sp()",
      "SELECT 1; DROP VIEW mydb.x",
      "  -- hello\nCREATE TABLE t (a INT)",
    ];
    for (const sql of refused) await expect(cursor.execute(sql, []), sql).rejects.toThrow(/refuses this statement/);
    expect(sent).toEqual([]);
    expect(entries.filter((e) => /blocked by the harness/.test(e.error ?? "")).map((e) => e.sql)).toEqual(refused);
    for (const sql of ["SELECT 1", "  select a from t;", "WITH a AS (SELECT 1 AS x) SELECT x FROM a", "EXPLAIN SELECT 1"]) await cursor.execute(sql, []);
    expect(sent).toHaveLength(4);
    // The engine's own session set-up, and nothing like it that does more.
    await cursor.execute("SET TIME ZONE INTERVAL '00:00' HOUR TO MINUTE", []);
    await cursor.execute("SET QUERY_BAND = 'ApplicationName=surfaces;' FOR SESSION", []);
    await expect(cursor.execute("SET QUERY_BAND = 'a=b;' UPDATE FOR SESSION", [])).rejects.toThrow(/refuses/);
    await expect(cursor.execute("SET ROLE ALL", [])).rejects.toThrow(/refuses/);
    expect(sent).toHaveLength(6);
  });
  it("is how query() behaves too: one SELECT or WITH", async () => {
    await expect(query(fakeConnection(), "CREATE VIEW a.b AS SELECT 1")).rejects.toThrow(/Only SELECT/);
    await expect(query(fakeConnection(), "SELECT 1; SELECT 2")).rejects.toThrow(/Only SELECT/);
    await expect(query(fakeConnection(), "EXPLAIN SELECT 1")).rejects.toThrow(/Only SELECT/);
    await expect(query(fakeConnection(), "SELECT 1")).resolves.toMatchObject({ rows: [[1]] });
  });
});

describe("the guard and the views", () => {
  it("lets SELECT * run on a view, and still refuses the base tables' hidden columns", () => {
    expect(refusal("SELECT * FROM MyOwnDb.fraud_monthly")).toBeUndefined();
    expect(refusal("SELECT * FROM MyOwnDb.work_blockers")).toBeUndefined();
    expect(refusal("SELECT t.* FROM MyOwnDb.po_lines t")).toBeUndefined();
    expect(refusal("SELECT * FROM GEA_PARTS_DEMO.WORK_ORDER")).toMatch(/SELECT \* over work_order/);
    expect(refusal("SELECT engine_serial FROM GEA_PARTS_DEMO.WORK_ORDER")).toMatch(/engine_serial is never fetched/);
    expect(refusal("SELECT * FROM customer_intelligence.customer_profile")).toMatch(/never fetched/);
    expect(refusal("SELECT full_name FROM customer_intelligence.customer_profile")).toMatch(/full_name/);
  });
  it("shows no view a hidden column: the views' columns are the DuckDB tables'", async () => {
    for (const set of ["holdout", "holdout2"] as const) {
      const tables = await liveViewTables(fakeConnection(), "MyOwnDb", set);
      const specs = tablesOfSet(set);
      expect(tables.map((t) => t.qualified)).toEqual(specs.map((s) => `MyOwnDb.${s.name}`));
      for (const [i, t] of tables.entries()) {
        expect(t.columns.map((c) => c.name)).toEqual(specs[i]!.columns.map((c) => c.name));
        expect(t.rows).toBe(7);
        expect(t.description).toBe(specs[i]!.description);
      }
    }
  });
  it("reads the account's database from the connection", async () => {
    expect(await currentDatabase(fakeConnection())).toBe("MyOwnDb");
  });
});

describe("live tables mode", () => {
  it("is shaped on the holdout sets by default, base elsewhere, and asked for by name", () => {
    expect(liveTablesOf(undefined, "holdout")).toBe("shaped");
    expect(liveTablesOf(undefined, "holdout2")).toBe("shaped");
    expect(liveTablesOf(undefined, "main")).toBe("base");
    expect(liveTablesOf("base", "holdout")).toBe("base");
    expect(() => liveTablesOf("views", "holdout")).toThrow(/expected shaped or base/);
  });
  it("has the shaped groups in the synthetic file beside the base ones", () => {
    expect(synthetic[shapedKey("bank")]).toHaveLength(13);
    expect(synthetic[shapedKey("parts")]).toHaveLength(11);
    expect(synthetic.bank).toHaveLength(11);
    expect(synthetic.parts).toHaveLength(8);
  });
});

describe("the shaped prompt", () => {
  const text = (id: string, mode: "shaped" | "base") => liveMessages(evalById(id), synthetic, undefined, mode)[1]!.content as string;
  it("describes the tables as the DuckDB prompt does, with Teradata's types, and no rows", () => {
    const h4 = text("h4", "shaped");
    expect(h4).toContain("Table fakedb.complaints_monthly (month VARCHAR(40)");
    expect(h4).toContain("— Complaints per month");
    expect(h4).toMatch(/ 100 rows\./);
    expect(h4).toContain("use TOP rather than LIMIT");
    expect(h4).toContain("with its database");
    expect(h4).toContain("no rows");
    expect(h4).not.toContain("customer_intelligence.");
    expect(h4).not.toMatch(/left out of the tables below|SELECT \*, which is refused/);
    expect(text("g4", "shaped")).toContain("Table fakedb.po_lines (");
    expect(text("g4", "shaped")).not.toContain("GEA_PARTS_DEMO");
  });
  it("leaves the base prompt as it was", () => {
    const base = text("h4", "base");
    expect(base).toContain("customer_intelligence.customer_profile(");
    expect(base).toContain("SELECT *");
    expect(liveMessages(evalById("h4"), synthetic)[1]!.content).toBe(base);
  });
  it("says what to do when there are no shaped tables", () => {
    expect(() => liveMessages(evalById("e5"), synthetic, undefined, "shaped")).toThrow(/views --set/);
    expect(() => liveMessages(evalById("h4"), { loyalty: [], telco: [] }, undefined, "shaped")).toThrow(/no shaped tables/);
  });
  it("is the same conversation for the edit, in either mode", () => {
    const def = evalById("h4");
    const edit = liveEditMessages(def, synthetic, fixtures, ["BUILD"], "edit", undefined, "shaped");
    expect(edit.slice(0, 2)).toEqual(liveMessages(def, synthetic, undefined, "shaped"));
    expect(edit.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
  });
});

describe("a fake run in shaped mode", () => {
  const run = async (liveTables: "shaped" | "base") => {
    const dir = mkdtempSync(path.join(tmpdir(), "bench-shaped-"));
    const ledger = new Ledger(path.join(dir, "ledger.jsonl"), 1000);
    const store = new Store(path.join(dir, "calls.json"));
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "live"], evals: ["h4", "h5"], runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, liveSchema: synthetic, liveTables, secrets: {}, fake: true, viewerPort: 5271, dataPort: 5272, judgeModel: "gemini-2.5-pro", turns: "both" };
    const bench = new Bench(options, new FakeModel(ledger), ledger, store, () => undefined);
    await bench.generate();
    return { bench, store, options };
  };
  it("completes, and records the mode on the live calls without a database name", async () => {
    const { bench, store, options } = await run("shaped");
    await bench.render();
    const live = store.calls.filter((c) => c.side === "live");
    expect(live.map((c) => [c.eval, c.turn, c.status])).toEqual([["h4", "build", "ok"], ["h4", "edit", "ok"], ["h5", "build", "ok"], ["h5", "edit", "ok"]]);
    expect(live.every((c) => c.live?.tables === "shaped")).toBe(true);
    expect(optionsRecord(options, "gateway", "holdout")).toMatchObject({ liveTables: "shaped" });
    expect(optionsRecord({ ...options, sides: ["surfaces"] }, "gateway", "holdout")).not.toHaveProperty("liveTables");
    const text = report(store.calls, { label: "t", spent: 0 });
    expect(text).toContain("**Tables: shaped.**");
    expect(liveBesideDuckDb(store.calls)).toContain("**Tables: shaped.**");
    expect(JSON.stringify(store.calls)).not.toMatch(/MyOwnDb/i);
  }, 120_000);
  it("notes base mode as base", async () => {
    const { bench, store } = await run("base");
    await bench.render();
    expect(report(store.calls, { label: "t", spent: 0 })).toContain("**Tables: base.**");
  }, 120_000);
});
