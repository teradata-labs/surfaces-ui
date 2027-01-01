// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Ledger } from "./cost.ts";
import { EVALS, evalById } from "./evals.ts";
import { FakeModel } from "./fake.ts";
import { syntheticFixtures } from "./fixtures.ts";
import type { Model, ModelReply, ModelRequest } from "./gateway.ts";
import { HIDDEN_BY_TABLE, hiddenColumns, isHiddenColumn, refusal } from "./liveguard.ts";
import { LIVE_GROUPS_OF_SET, LIVE_TABLES } from "./pull.ts";
import { type LiveSchema, liveEditMessages, liveMessages } from "./prompts.ts";
import { liveBesideDuckDb, report } from "./report.ts";
import { sqlRetry } from "./retry.ts";
import { Bench, type Options, callCount, liveStats, plan } from "./runner.ts";
import { type CallRecord, Store } from "./store.ts";
import { TABLES } from "./tables.ts";
import { callsPerChain, liveTurnsFor } from "./turns.ts";
import { estimate } from "./estimate.ts";

const here = path.dirname(new URL(import.meta.url).pathname);
const fixtures = syntheticFixtures();
const synthetic = JSON.parse(readFileSync(path.join(here, "../fixtures-synthetic/live-schema.json"), "utf8")) as LiveSchema;
const LIVE_IDS = ["e5", "e6", "h4", "h5", "h6", "g4", "g5", "g6"];

describe("which evals have a live track", () => {
  it("is e5, e6, h4 to h6 and g4 to g6, and no other", () => {
    expect(EVALS.filter((e) => e.live).map((e) => e.id)).toEqual(["e5", "e6"]);
    const all = [...LIVE_IDS].map((id) => evalById(id));
    expect(all.every((e) => e.live)).toBe(true);
    for (const id of ["h1", "h2", "h3", "g1", "g2", "g3", "k1", "k2", "k3"]) expect(evalById(id).live, id).toBe(false);
    expect(all.map((e) => e.source)).toEqual(["loyalty", "telco", "bank", "bank", "bank", "parts", "parts", "parts"]);
  });
  it("plans a live chain only for those, and two calls each", () => {
    const chains = plan({ models: ["m"], sides: ["live"], evals: ["h1", "h4", "g6", "g1"], runs: [1] });
    expect(chains.map((c) => c.eval.id)).toEqual(["h4", "g6"]);
    expect(callCount(chains)).toBe(4);
    expect(callCount(chains, "build")).toBe(2);
    expect(callsPerChain("both", true)).toBe(2);
    expect(callsPerChain("chain", true)).toBe(2);
    expect(callsPerChain("build", true)).toBe(1);
    expect(liveTurnsFor("chain")).toEqual(["build", "edit"]);
  });
});

describe("the live schema groups", () => {
  it("has loyalty, telco, bank and parts, each set reading its own", () => {
    expect(Object.keys(LIVE_TABLES)).toEqual(["loyalty", "telco", "bank", "parts"]);
    expect(LIVE_GROUPS_OF_SET).toEqual({ main: ["loyalty", "telco"], holdout: ["bank"], holdout2: ["parts"], holdout3: [], choice: [] });
    expect(LIVE_TABLES.bank.database).toBe("customer_intelligence");
    expect(LIVE_TABLES.parts.database).toBe("GEA_PARTS_DEMO");
  });
  it("lists base tables that the holdout queries read, and no view or backup copy", () => {
    const read = (db: string) => new Set([...TABLES.map((t) => t.sql).join("\n").matchAll(new RegExp(`(?:${db})\\.([A-Za-z_]+)`, "gi"))].map((m) => m[1]!.toLowerCase()));
    const bank = read("customer_intelligence");
    for (const t of LIVE_TABLES.bank.tables) expect(bank.has(t.toLowerCase()), t).toBe(true);
    for (const t of bank) expect(LIVE_TABLES.bank.tables.map((x) => x.toLowerCase())).toContain(t);
    for (const t of LIVE_TABLES.parts.tables) expect(t).not.toMatch(/_VW$|_BACKUP$|^PO_LIN$/);
    const parts = new Set([...TABLES.map((t) => t.sql).join("\n").matchAll(/\$\{DB\}\.([A-Z_]+)/g)].map((m) => m[1]!));
    for (const t of parts) expect(LIVE_TABLES.parts.tables, t).toContain(t);
  });
  it("is in the synthetic file, so a fake run has all four groups", () => {
    for (const group of ["loyalty", "telco", "bank", "parts"] as const) {
      const expected = LIVE_TABLES[group].tables.map((t) => `${LIVE_TABLES[group].database}.${t}`);
      expect(synthetic[group]?.map((t) => t.qualified), group).toEqual(expected);
    }
  });
  it("shows the model the bank's and the parts' tables, and says what is left out", () => {
    const text = (id: string) => liveMessages(evalById(id), synthetic)[1]!.content as string;
    expect(text("h4")).toContain("customer_intelligence.customer_profile(");
    expect(text("h4")).toContain("Teradata SQL: use TOP rather than LIMIT");
    expect(text("h4")).toContain("SELECT *");
    expect(text("g5")).toContain("GEA_PARTS_DEMO.PO_LINE_ITEM(");
    expect(text("g5")).toContain('data source "teradata"');
    // The loyalty and telco prompts are as they were.
    expect(text("e5")).not.toContain("SELECT *");
  });
});

describe("columns that are never shown or fetched", () => {
  it("names a hidden column for each table that holds a name, a number, a note or a code", () => {
    expect(hiddenColumns("customer_intelligence.customer_profile")).toEqual(["customer_number", "full_name", "name_key"]);
    expect(hiddenColumns("customer_service")).toEqual(["detail"]);
    expect(hiddenColumns("gea_parts_demo.purchase_order")).toEqual(["buyer_code"]);
    expect(Object.values(HIDDEN_BY_TABLE).flat()).toEqual(expect.arrayContaining(["reported_by", "free_text_notes", "engine_serial", "notes"]));
    expect(isHiddenColumn("WORK_ORDER", "ENGINE_SERIAL")).toBe(true);
    expect(isHiddenColumn("customer_profile", "email_address")).toBe(true);
    expect(isHiddenColumn("customer_profile", "customer_id")).toBe(false);
  });
  it("is not in the synthetic schema or in any query the evals run", () => {
    for (const group of ["bank", "parts"] as const)
      for (const table of synthetic[group]!) for (const column of table.columns) expect(isHiddenColumn(table.qualified, column.name)).toBe(false);
    for (const t of TABLES) expect(refusal(t.sql), t.name).toBeUndefined();
  });
  it("refuses a statement that names one, only on its table, in any case", () => {
    expect(refusal("SELECT full_name FROM customer_intelligence.customer_profile")).toMatch(/customer_profile\.full_name/);
    expect(refusal("select NAME_KEY from CUSTOMER_PROFILE")).toBeDefined();
    expect(refusal("SELECT buyer_code, po_id FROM GEA_PARTS_DEMO.PURCHASE_ORDER")).toMatch(/buyer_code/);
    expect(refusal("SELECT reported_by FROM GEA_PARTS_DEMO.DELAY_EVENT")).toBeDefined();
    expect(refusal("SELECT engine_serial FROM GEA_PARTS_DEMO.WORK_ORDER")).toBeDefined();
    expect(refusal("SELECT notes FROM GEA_PARTS_DEMO.PART_MOVEMENT")).toBeDefined();
    expect(refusal("SELECT detail FROM customer_intelligence.customer_service")).toBeDefined();
    expect(refusal("SELECT description FROM customer_intelligence.customer_activity")).toBeDefined();
    expect(refusal("SELECT email_address FROM anything")).toMatch(/contact details/);
    // The same word on another table, or in a string, is not a refusal.
    expect(refusal("SELECT detail FROM some.other_table")).toBeUndefined();
    expect(refusal("SELECT customer_id FROM customer_intelligence.customer_service WHERE topic = 'detail'")).toBeUndefined();
    expect(refusal("SELECT part_description FROM GEA_PARTS_DEMO.PART_MASTER")).toBeUndefined();
    expect(refusal("SELECT customer_id, kind FROM customer_intelligence.customer_service WHERE kind = 'Complaint'")).toBeUndefined();
  });
  it("refuses SELECT * over a table that has one, but not over a subquery or count(*)", () => {
    expect(refusal("SELECT * FROM customer_intelligence.customer_profile")).toMatch(/SELECT \*/);
    expect(refusal("SELECT TOP 10 * FROM customer_intelligence.customer_service")).toBeDefined();
    expect(refusal("SELECT p.* FROM customer_intelligence.customer_profile p JOIN customer_intelligence.dp_credit c ON p.customer_id = c.customer_id")).toBeDefined();
    expect(refusal("SELECT * FROM GEA_PARTS_DEMO.SUPPLIER s JOIN GEA_PARTS_DEMO.WORK_ORDER w ON 1 = 1")).toBeDefined();
    expect(refusal("SELECT * FROM GEA_PARTS_DEMO.DELAY_EVENT")).toBeDefined();
    // Allowed: a table with nothing hidden, count(*), and the wrapper the engine puts round a page's query to sort and page it.
    expect(refusal("SELECT * FROM GEA_PARTS_DEMO.SUPPLIER")).toBeUndefined();
    expect(refusal("SELECT * FROM customer_intelligence.dp_credit")).toBeUndefined();
    expect(refusal("SELECT COUNT(*) FROM customer_intelligence.customer_profile")).toBeUndefined();
    expect(refusal("SELECT TOP 50 * FROM (SELECT customer_id, tenure_months FROM customer_intelligence.customer_profile) AS t ORDER BY tenure_months")).toBeUndefined();
    expect(refusal("SELECT customer_id, SUM(amount_usd) FROM customer_intelligence.customer_activity GROUP BY 1")).toBeUndefined();
  });
  it("lets a metadata-only statement read a table's shape with a star", () => {
    expect(refusal("SELECT * FROM customer_intelligence.customer_profile WHERE 1 = 0", { allowStar: true })).toBeUndefined();
    expect(refusal("SELECT full_name FROM customer_intelligence.customer_profile WHERE 1 = 0", { allowStar: true })).toBeDefined();
  });
});

describe("the live edit step's messages", () => {
  const def = evalById("h4");
  const build = liveMessages(def, synthetic);
  it("is the live build exchange, then the same edit words as the DuckDB side, in the same conversation", () => {
    const messages = liveEditMessages(def, synthetic, fixtures, ["BUILD REPLY"], "edit");
    expect(messages.slice(0, 2)).toEqual(build);
    expect(messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(messages[2]!.content).toBe("BUILD REPLY");
    const last = messages[3]!.content as string;
    expect(last.startsWith(def.edit(fixtures))).toBe(true);
    expect(last).toContain("Reply with the A2UI messages that make the change");
    expect(JSON.stringify(messages)).not.toContain("DuckDB");
  });
  it("keeps a retry exchange as it happened", () => {
    const messages = liveEditMessages(def, synthetic, fixtures, [{ first: "FIRST", message: "Teradata said: x", final: "FINAL" }], "edit");
    expect(messages.slice(2, 5).map((m) => [m.role, m.content])).toEqual([["assistant", "FIRST"], ["user", "Teradata said: x"], ["assistant", "FINAL"]]);
  });
  it("refuses a step that does not follow its replies", () => {
    expect(() => liveEditMessages(def, synthetic, fixtures, [], "edit")).toThrow(/follows 1 replies, not 0/);
  });
});

describe("the retry on a statement Teradata refused", () => {
  it("quotes the distinct errors and asks for corrected messages", () => {
    const retry = sqlRetry({ statements: 5, failed: 2, errors: ["[Error 3810] Column 'nope' does not exist.", "[Error 3706] Syntax error: LIMIT"] })!;
    expect(retry.trigger).toBe("sql-error");
    expect(retry.message).toContain("5 Teradata statements and 2 failed");
    expect(retry.message).toContain("- [Error 3810] Column 'nope' does not exist.");
    expect(retry.message).toContain("- [Error 3706] Syntax error: LIMIT");
    expect(retry.message.endsWith("Reply with the corrected messages.")).toBe(true);
    expect(retry.message).toContain("only the components you change");
    expect(sqlRetry({ statements: 5, failed: 0, errors: [] })).toBeUndefined();
  });
  it("counts the page's own statements, not the engine's catalog lookups", () => {
    const stats = liveStats([
      { sql: "SELECT TOP 5 a FROM loyalty.t", ms: 10 },
      { sql: "SELECT a FROM loyalty.t2", ms: 5, error: "[Error 3807] Object does not exist" },
      { sql: "SELECT x FROM DBC.ColumnsV", ms: 3 },
      { sql: "SELECT a FROM loyalty.t2", ms: 0, error: "[Error 3807] Object does not exist" },
    ]);
    expect(stats).toEqual({ statements: 3, failed: 2, errors: ["[Error 3807] Object does not exist"], sqlMs: 15, catalog: 1 });
  });
});

function setup(over: Partial<Options> = {}, model?: (ledger: Ledger) => Model) {
  const dir = mkdtempSync(path.join(tmpdir(), "bench-live-"));
  const ledger = new Ledger(path.join(dir, "ledger.jsonl"), 1000);
  const store = new Store(path.join(dir, "calls.json"));
  const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["live"], evals: ["h4"], runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, liveSchema: synthetic, secrets: {}, fake: true, viewerPort: 5261, dataPort: 5262, judgeModel: "gemini-2.5-pro", turns: "both", ...over };
  const lines: string[] = [];
  const bench = new Bench(options, model ? model(ledger) : new FakeModel(ledger), ledger, store, (l) => lines.push(l));
  return { bench, ledger, store, dir, lines };
}

/** Records what each call was sent, and answers as the fake model does. */
const recording = (seen: ModelRequest[]) => (ledger: Ledger): Model => {
  const fake = new FakeModel(ledger);
  return { call: async (request: ModelRequest): Promise<ModelReply> => (seen.push(request), fake.call(request)) };
};

describe("the live track's generation (fake model)", () => {
  it("makes a build and an edit, the edit sent the live build's conversation", async () => {
    const seen: ModelRequest[] = [];
    const { bench, store } = setup({}, recording(seen));
    await bench.generate();
    expect(store.calls.map((c) => [c.side, c.turn, c.status])).toEqual([["live", "build", "ok"], ["live", "edit", "ok"]]);
    expect(seen.map((r) => [r.kind, r.meta?.turn])).toEqual([["live", "build"], ["live", "edit"]]);
    const edit = seen[1]!.messages;
    expect(edit.slice(0, 2)).toEqual(seen[0]!.messages);
    expect(edit.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(edit[2]!.content).toBe(readFileSync(path.join(bench.work, store.calls[0]!.rawFile!), "utf8"));
  });
  it("makes the build only with --turns build, and the same two with --turns chain", async () => {
    expect((await run({ turns: "build" })).calls).toHaveLength(1);
    expect((await run({ turns: "chain" })).calls.map((c) => c.turn)).toEqual(["build", "edit"]);
    async function run(over: Partial<Options>) {
      const { bench, store } = setup(over);
      await bench.generate();
      return store;
    }
  });
  it("estimates the live edit", () => {
    const chains = plan({ models: ["claude-sonnet-5-5"], sides: ["live"], evals: ["h4", "g4"], runs: [1] });
    const e = estimate({ chains, fixtures, liveSchema: synthetic, turns: "both", maxTokens: 40000 });
    expect(Object.values(e.rows).map((r) => r.calls)).toEqual([4]);
    expect(e.judgePages).toBe(4);
    expect(Number.isFinite(e.generation)).toBe(true);
  });
});

describe("one retry on the live track", () => {
  const messages = (edit = false) => "```json\n" + JSON.stringify([...(edit ? [] : [{ version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:surfaces:catalog:analytics:v1" } }]), { version: "1.0", updateComponents: { surfaceId: "main", components: [{ id: "root", component: "Column", children: ["t"] }, { id: "t", component: "Text", text: edit ? "Edited" : "Hello" }] } }]) + "\n```";
  const model = (seen: ModelRequest[]) => (): Model => ({
    async call(request: ModelRequest): Promise<ModelReply> {
      seen.push(request);
      return { text: messages(request.id.includes("-edit-")), usage: { input: 10, output: 10, cacheRead: 0, cacheWrite: 0 }, seconds: 1, answeredBy: "scripted", finish: "stop", usd: 0.01, costSource: "prices", attempts: 1 };
    },
  });
  const failing: LiveStatsFn = async () => ({ statements: 4, failed: 1, errors: ["[Error 3810] Column 'nope' does not exist."], sqlMs: 9, catalog: 0 });
  type LiveStatsFn = NonNullable<Options["liveCheck"]>;

  it("draws the page, and when it ran statements that failed, quotes Teradata's errors once and keeps the first answer", async () => {
    const seen: ModelRequest[] = [];
    let calls = 0;
    const liveCheck: LiveStatsFn = async (...a) => (calls++ === 0 ? failing(...a) : { statements: 4, failed: 0, errors: [], sqlMs: 9, catalog: 0 });
    const { bench, store } = setup({ retry: true, turns: "build", liveCheck }, model(seen));
    await bench.generate();
    expect(seen).toHaveLength(2);
    const sent = String(seen[1]!.messages.at(-1)!.content);
    expect(sent).toContain("Teradata said:");
    expect(sent).toContain("Column 'nope' does not exist");
    expect(seen[1]!.messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    const record = store.calls.find((c) => !c.firstOf)!;
    expect(record.retry).toMatchObject({ happened: true, trigger: "sql-error" });
    expect(store.calls.some((c) => c.firstOf === record.id)).toBe(true);
    expect(calls).toBe(1);
  });
  it("makes no retry when the page ran clean, or when retry is off", async () => {
    const clean: LiveStatsFn = async () => ({ statements: 3, failed: 0, errors: [], sqlMs: 5, catalog: 0 });
    const a: ModelRequest[] = [];
    await setup({ retry: true, turns: "build", liveCheck: clean }, model(a)).bench.generate();
    expect(a).toHaveLength(1);
    const b: ModelRequest[] = [];
    let drawn = 0;
    await setup({ turns: "build", liveCheck: async (...x) => (drawn++, failing(...x)) }, model(b)).bench.generate();
    expect(b).toHaveLength(1);
    expect(drawn).toBe(0);
  });
  it("retries a live edit too, and later steps continue from the exchange", async () => {
    const seen: ModelRequest[] = [];
    let n = 0;
    const liveCheck: LiveStatsFn = async (...a) => (n++ === 1 ? failing(...a) : { statements: 2, failed: 0, errors: [], sqlMs: 1, catalog: 0 });
    const { bench, store } = setup({ retry: true, liveCheck }, model(seen));
    await bench.generate();
    expect(seen.map((r) => r.id)).toEqual(["live-claude-sonnet-5-5-h4-build-r1", "live-claude-sonnet-5-5-h4-edit-r1", "live-claude-sonnet-5-5-h4-edit-r1~retry"]);
    expect(store.get("live-claude-sonnet-5-5-h4-edit-r1")!.retry).toMatchObject({ happened: true, trigger: "sql-error" });
  });
});

describe("a retry after a valid first answer stands on top of it", () => {
  const wrap = (msgs: unknown[]) => "```json\n" + JSON.stringify(msgs) + "\n```";
  const upd = (components: unknown[]) => ({ version: "1.0", updateComponents: { surfaceId: "main", components } });
  const create = { version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:surfaces:catalog:analytics:v1" } };
  const text = (id: string, t: string) => ({ id, component: "Text", text: t });
  const replies = (invalidFirst: boolean) => (id: string): string => {
    if (id.endsWith("-build-r1")) return invalidFirst ? wrap([create, upd([text("a", "A")])]) : wrap([create, upd([{ id: "root", component: "Column", children: ["a", "b"] }, text("a", "A"), text("b", "B")])]);
    if (id.endsWith("-build-r1~retry")) return invalidFirst ? wrap([create, upd([{ id: "root", component: "Column", children: ["a", "b"] }, text("a", "A"), text("b", "B2")])]) : wrap([upd([text("b", "B2")])]);
    return wrap([upd([text("a", "A edited")])]); // the edit names only the component it changes
  };
  const scripted = (reply: (id: string) => string) => (): Model => ({
    async call(request: ModelRequest): Promise<ModelReply> {
      return { text: reply(request.id), usage: { input: 10, output: 10, cacheRead: 0, cacheWrite: 0 }, seconds: 1, answeredBy: "scripted", finish: "stop", usd: 0.01, costSource: "prices", attempts: 1 };
    },
  });
  // The build's page is drawn once and refused; nothing else is.
  const check = (): NonNullable<Options["liveCheck"]> => {
    let n = 0;
    return async () => (n++ === 0 ? { statements: 4, failed: 1, errors: ["[Error 3810] Column 'nope' does not exist."], sqlMs: 9, catalog: 0 } : { statements: 4, failed: 0, errors: [], sqlMs: 9, catalog: 0 });
  };
  const id = "live-claude-sonnet-5-5-h4";

  it("is valid with only updateComponents, draws the first answer's components with the retried one replaced, and the edit goes on top", { timeout: 120_000 }, async () => {
    const { bench, store, dir } = setup({ retry: true, liveCheck: check(), viewerPort: 5281, dataPort: 5282 }, scripted(replies(false)));
    await bench.generate();
    const build = store.get(`${id}-build-r1`)!;
    expect(build.retry).toMatchObject({ happened: true, trigger: "sql-error" });
    expect(build.validity!.valid).toBe(true);
    expect(store.get(`${id}-build-r1~first`)!.validity!.valid).toBe(true);
    const edit = store.get(`${id}-edit-r1`)!;
    expect(edit.validity!.valid).toBe(true);
    expect(edit.retry).toMatchObject({ happened: false });
    await bench.render();
    const drawn = (rid: string) => {
      const doc = JSON.parse(readFileSync(path.join(dir, "t", "docs", `${rid}.json`), "utf8")) as { components: Record<string, { text?: string }> };
      return Object.fromEntries(Object.entries(doc.components).filter(([k]) => k !== "root").map(([k, v]) => [k, v.text]));
    };
    expect(drawn(`${id}-build-r1~first`)).toEqual({ a: "A", b: "B" });
    expect(drawn(`${id}-build-r1`)).toEqual({ a: "A", b: "B2" });
    expect(drawn(`${id}-edit-r1`)).toEqual({ a: "A edited", b: "B2" });
    // A recheck reads the same replies and agrees.
    expect(bench.recheck().filter((c) => c.changes.some((x) => x.startsWith("valid")))).toEqual([]);
  });
  it("leaves the invalid-first case as it was: the retry stands alone", async () => {
    const { bench, store } = setup({ retry: true, turns: "build" }, scripted(replies(true)));
    await bench.generate();
    const build = store.get(`${id}-build-r1`)!;
    expect(build.retry).toMatchObject({ happened: true, trigger: "validation" });
    expect(build.validity!.valid).toBe(true);
    expect(store.get(`${id}-build-r1~first`)!.validity!.valid).toBe(false);
    expect(bench.recheck().filter((c) => c.changes.some((x) => x.startsWith("valid")))).toEqual([]);
  });
  it("recheck repairs a record that was judged on the retry alone", async () => {
    const { bench, store } = setup({ retry: true, liveCheck: check(), turns: "build", viewerPort: 5283, dataPort: 5284 }, scripted(replies(false)));
    await bench.generate();
    const build = store.get(`${id}-build-r1`)!;
    store.put({ ...build, validity: { valid: false, slips: [{ message: 0, path: "/", text: "No surface \"main\" exists.", scope: "apply" }] } });
    expect(bench.recheck().map((c) => [c.id, c.changes])).toEqual([[`${id}-build-r1`, ["valid: false -> true"]]]);
  });
});

describe("a fake run of the holdout's live track through generation, drawing and the report", () => {
  it("draws h4 and h5 on both sides, build and edit, against the fixtures standing in for Teradata, and puts them side by side", { timeout: 300_000 }, async () => {
    const { bench, store, dir } = setup({ sides: ["surfaces", "live"], evals: ["h4", "h5"], viewerPort: 5263, dataPort: 5264 });
    await bench.generate();
    expect(store.calls).toHaveLength(8);
    await bench.render();
    const live = store.calls.filter((c) => c.side === "live");
    expect(live.map((c) => c.id).sort()).toEqual(["live-claude-sonnet-5-5-h4-build-r1", "live-claude-sonnet-5-5-h4-edit-r1", "live-claude-sonnet-5-5-h5-build-r1", "live-claude-sonnet-5-5-h5-edit-r1"]);
    for (const c of live) {
      expect(c.render?.rendered, c.id).toBe(true);
      expect(c.live, c.id).toBeDefined();
      expect(existsSync(path.join(dir, "t", c.render!.screenshot!)), c.id).toBe(true);
    }
    const text = report(store.calls, { label: "t" });
    expect(text).toContain("## Live-query track");
    expect(text).toContain("| model | eval | turn | run | valid | retried | SQL run |");
    expect(text).toContain("### Surfaces on DuckDB beside Surfaces on Teradata");
    expect(text).toMatch(/\| claude-sonnet-5-5 \| h4 \| edit \| 1 \| (yes|no) \/ (yes|no) \|/);
  });
});

describe("the DuckDB and Teradata results side by side", () => {
  const rec = (id: string, side: "surfaces" | "live", over: Partial<CallRecord> = {}): CallRecord => ({ id, side, model: "m", eval: "h4", turn: "build", run: 1, maxTokens: 1, status: "ok", at: "", usd: 0.1, seconds: 20, usage: { input: 1, output: side === "live" ? 3000 : 2000, cacheRead: 0, cacheWrite: 0 }, validity: { valid: true }, ...over });
  it("pairs the same model, eval, turn and run, and shows the live side's SQL", () => {
    const text = liveBesideDuckDb([rec("a", "surfaces"), rec("b", "live", { live: { statements: 6, failed: 1, errors: ["x"], sqlMs: 420, catalog: 0 }, validity: { valid: false } }), rec("c", "live", { eval: "h5" })])!;
    expect(text).toContain("| m | h4 | build | 1 | yes / no | – / – | 2000 / 3000 | 20 / 20 | 6 | 1 | 420 |");
    expect(text).not.toContain("| h5 |");
    expect(liveBesideDuckDb([rec("c", "live")])).toBeUndefined();
  });
});
