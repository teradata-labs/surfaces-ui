import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Ledger } from "./cost.ts";
import { EVALS, evalById, evalsOf, runChecks, wantsProbes } from "./evals.ts";
import { FakeModel } from "./fake.ts";
import { syntheticFixtures, tableForPrompt } from "./fixtures.ts";
import { emptyProbe, type Probe } from "./probe.ts";
import { buildMessages, editMessages, shippedPrompt } from "./prompts.ts";
import { Bench, type Options, callCount, plan } from "./runner.ts";
import { Store } from "./store.ts";
import { FORBIDDEN_COLUMNS, TABLES, tableSpec, tablesOfSet } from "./tables.ts";
import { HOLDOUT_EVALS } from "./holdout.ts";

const fixtures = syntheticFixtures();
const probe = (p: Partial<Probe>): Probe => ({ ...emptyProbe(), ...p });
const content = (m: { content: unknown }) => String(m.content);
/** Words that name a person, a contact detail or an account: none may be a column or be selected. */
const PERSONAL = /\b(full_name|first_name|last_name|name_key|customer_number|e-?mail|phone|mobile|address|ssn|social_security|passport|iban|routing|account_number|card_number|date_of_birth|dob)\b/i;

describe("the holdout set", () => {
  it("is six evals, h1 to h6, each a build and an edit over the bank's tables, apart from the main six", () => {
    expect(HOLDOUT_EVALS.map((e) => e.id)).toEqual(["h1", "h2", "h3", "h4", "h5", "h6"]);
    expect(evalsOf("holdout")).toBe(HOLDOUT_EVALS);
    expect(evalsOf("main")).toBe(EVALS);
    for (const e of HOLDOUT_EVALS) {
      expect(e.set).toBe("holdout");
      expect(e.source).toBe("bank");
      // The live-query track covers h4 to h6 (a list, a dashboard and a tabbed dashboard); the form, landing page and report have none.
      expect(e.live, e.id).toBe(["h4", "h5", "h6"].includes(e.id));
      expect(e.later).toEqual([]);
      expect(e.build.length, e.id).toBeGreaterThan(300);
      expect(e.edit(fixtures).length, e.id).toBeGreaterThan(40);
      expect(e.buildChecks.length, e.id).toBeGreaterThanOrEqual(5);
      expect(e.editChecks.length, e.id).toBeGreaterThanOrEqual(2);
      expect(evalById(e.id)).toBe(e);
    }
    expect(evalById("h3").catalog).toBe("site");
    expect(HOLDOUT_EVALS.filter((e) => e.catalog === "analytics")).toHaveLength(5);
  });
  it("does not reuse the main evals' words or data, and asks for no pie chart", () => {
    const main = EVALS.map((e) => e.build).join(" ");
    for (const e of HOLDOUT_EVALS) {
      expect(e.build + e.edit(fixtures), e.id).not.toMatch(/pie|donut|loyalty|coffee|telco|member/i);
      expect(e.build).not.toBe(main);
      for (const t of e.tables) expect(tableSpec(t).set, t).toBe("holdout");
    }
  });
  it("is chosen with --set, and its tables are apart from the main set's", () => {
    const holdout = tablesOfSet("holdout");
    expect(holdout).toHaveLength(13);
    expect(tablesOfSet("main").length + holdout.length + tablesOfSet("holdout2").length + tablesOfSet("holdout3").length).toBe(TABLES.length);
    expect(holdout.every((t) => t.group === "bank")).toBe(true);
  });
});

describe("the holdout's data", () => {
  it("never asks for a name, contact detail or account number", () => {
    for (const t of tablesOfSet("holdout")) {
      expect(t.sql, t.name).not.toMatch(FORBIDDEN_COLUMNS);
      expect(t.sql, t.name).not.toMatch(PERSONAL);
      expect(t.sql, t.name).toMatch(/^(SELECT|WITH)\b/);
      expect(t.columns.map((c) => c.name).join(" "), t.name).not.toMatch(PERSONAL);
      expect(t.sql, t.name).toMatch(/customer_intelligence\./);
    }
  });
  it("has rows with every column, and no row holds an email, a phone number or a card number", () => {
    for (const t of tablesOfSet("holdout")) {
      const rows = fixtures[t.name]!.rows;
      expect(rows.length, t.name).toBeGreaterThan(0);
      for (const c of t.columns) expect(Object.hasOwn(rows[0]!, c.name), `${t.name}.${c.name}`).toBe(true);
      const text = JSON.stringify(rows);
      expect(text, t.name).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
      expect(text, t.name).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\b\d{13,19}\b/);
    }
  });
  it("is inline-sized: no table past a thousand rows, and the prompt's data stays modest", () => {
    for (const t of tablesOfSet("holdout")) expect(fixtures[t.name]!.rows.length, t.name).toBeLessThanOrEqual(1000);
    for (const e of HOLDOUT_EVALS) {
      const chars = e.tables.map((t) => tableForPrompt(tableSpec(t), fixtures[t]!.rows)).join("").length;
      expect(chars, e.id).toBeLessThan(120_000);
    }
  });
});

describe("the holdout's prompts", () => {
  it("send both sides the same brief and the same rows, the Surfaces side the shipped prompt unchanged", () => {
    for (const e of HOLDOUT_EVALS) {
      const surfaces = buildMessages("surfaces", e, fixtures);
      const html = buildMessages("html", e, fixtures);
      expect(surfaces[0]!.role).toBe("system");
      expect(content(surfaces[0]!)).toBe(shippedPrompt(e.catalog));
      expect(html.map((m) => m.role)).toEqual(["user"]);
      const data = (text: string) => text.slice(text.indexOf("The data:"));
      expect(content(surfaces.at(-1)!).startsWith(e.build)).toBe(true);
      expect(content(html[0]!).startsWith(e.build)).toBe(true);
      expect(data(content(surfaces.at(-1)!))).toBe(data(content(html[0]!)));
      expect(content(editMessages("html", e, fixtures, "R").at(-1)!)).toContain(e.edit(fixtures));
      expect(content(editMessages("surfaces", e, fixtures, "R").at(-1)!)).toContain(e.edit(fixtures));
    }
  });
  it("name the data source as bank for the Surfaces side", () => {
    const text = content(buildMessages("surfaces", evalById("h5"), fixtures).at(-1)!);
    expect(text).toContain('"bank"');
    expect(text).toContain("card_activity_daily");
  });
});

describe("the holdout's plan", () => {
  it("is 36 chains and 72 calls for one model over both sides and three runs, and 216 for three models", () => {
    const ids = HOLDOUT_EVALS.map((e) => e.id);
    const one = plan({ models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ids, runs: [1, 2, 3] });
    expect(one).toHaveLength(36);
    expect(callCount(one, "both")).toBe(72);
    expect(callCount(plan({ models: ["a", "b", "c"], sides: ["surfaces", "html"], evals: ids, runs: [1, 2, 3] }), "both")).toBe(216);
  });
  it("steps through the form and clicks the list, as the main set's does", () => {
    expect(wantsProbes(evalById("h2"))).toEqual({ tryInteractions: false, tryFilter: false, stepThrough: true });
    expect(wantsProbes(evalById("h4"))).toEqual({ tryInteractions: true, tryFilter: true, stepThrough: false });
    expect(wantsProbes(evalById("h1"))).toEqual({ tryInteractions: false, tryFilter: false, stepThrough: false });
  });
});

describe("the holdout's checks, written from the briefs", () => {
  const ctx = { fixtures };
  it("fail an empty page, for every eval", () => {
    for (const e of HOLDOUT_EVALS) {
      expect(runChecks(e.buildChecks, emptyProbe(), ctx).filter((c) => c.pass), e.id).toEqual([]);
      expect(runChecks(e.editChecks, emptyProbe(), ctx).filter((c) => c.pass).length, e.id).toBeLessThan(e.editChecks.length);
    }
  });
  it("h1: pass a page that has what the brief names, and see the open and resolved counts of the right months", () => {
    const e = evalById("h1");
    const months = [...new Set(fixtures.complaints_monthly!.rows.map((r) => String(r.month)))].sort().slice(-3);
    const rows = fixtures.complaints_monthly!.rows.filter((r) => months.includes(String(r.month)));
    const open = rows.reduce((n, r) => n + Number(r.complaints) - Number(r.resolved), 0);
    const resolved = rows.reduce((n, r) => n + Number(r.resolved), 0);
    const prose = "Complaints in February to April 2028 were up 4% compared with the three months before, driven by fee complaints and payment problems.\nContacts resolved held steady and interest complaints fell, which is worth watching in the next quarter as well.";
    const page = probe({ bigNumbers: 3, charts: 1, tables: 1, tableRows: 6, text: `Feb 2028 to Apr 2028\nvs previous 3 months +4%\n${prose}\nmobile app\nonline banking\nphone\nbranch\nback office\nresolved\nnot resolved\nnot answered` });
    expect(runChecks(e.buildChecks, page, ctx).filter((c) => !c.pass)).toEqual([]);
    const edited = probe({ ...page, text: `${page.text}\n${open} open\n${resolved} resolved` });
    expect(runChecks(e.editChecks, edited, ctx).every((c) => c.pass)).toBe(true);
    expect(runChecks(e.editChecks, probe({ ...page, text: `${page.text}\n${open + 1} open` }), ctx).find((c) => c.id === "open")!.pass).toBe(false);
  });
  it("h3: want the real rates and fees, and the earnings on $5,000 worked out from the rates", () => {
    const e = evalById("h3");
    const terms = fixtures.account_terms!.rows;
    const sav = terms.find((r) => r.product === "Savings")!;
    const mm = terms.find((r) => r.product === "Money market")!;
    const text = `Savings ${sav.avg_rate_pct}% $${sav.avg_monthly_fee_usd} a month\nMoney market ${mm.avg_rate_pct}% $${mm.avg_monthly_fee_usd} a month\n${Number(fixtures.bank_facts!.rows[0]!.customers).toLocaleString("en-US")} customers\nStep 1 Step 2 Step 3`;
    const page = probe({ text, headings: { h1: 1, h2: 3, h3: 3 }, buttons: 2 });
    expect(runChecks(e.buildChecks, page, ctx).filter((c) => !c.pass)).toEqual([]);
    const earn = (r: number) => ((5000 * r) / 100).toFixed(2);
    expect(runChecks(e.editChecks, probe({ ...page, text: `${text}\nOn $5,000: $${earn(Number(sav.avg_rate_pct))} and $${earn(Number(mm.avg_rate_pct))}` }), ctx).find((c) => c.id === "earnings")!.pass).toBe(true);
    expect(runChecks(e.editChecks, probe({ ...page, text: `${text}\nOn $5,000 you earn plenty` }), ctx).find((c) => c.id === "earnings")!.pass).toBe(false);
  });
  it("h4: want the largest arrears first and a total that is the sum of the rows", () => {
    const e = evalById("h4");
    const rows = fixtures.customer_review!.rows;
    const top = Math.max(...rows.map((r) => Number(r.arrears_usd)));
    const total = rows.reduce((n, r) => n + Number(r.arrears_usd), 0);
    const page = probe({ searchBoxes: 1, searchFilters: true, selects: 2, buttons: 3, sortable: 4, tables: 1, tableRows: 26, paging: true, rowOpens: true, text: `past due\nopen complaint\n$${top.toLocaleString("en-US")}` });
    expect(runChecks(e.buildChecks, page, ctx).filter((c) => !c.pass)).toEqual([]);
    expect(runChecks(e.editChecks, probe({ text: `Total arrears in this view $${Math.round(total).toLocaleString("en-US")}\n12% of owed` }), ctx).every((c) => c.pass)).toBe(true);
    expect(runChecks(e.editChecks, probe({ text: "Total arrears in this view $1\n12% of owed" }), ctx).find((c) => c.id === "total")!.pass).toBe(false);
  });
  it("h5: name the day with the most fee events (by count) in the forms a page might write it", () => {
    const e = evalById("h5");
    const fees = fixtures.card_activity_daily!.rows.filter((r) => r.event_type === "Fee charged");
    const peak = [...fees].sort((a, b) => Number(b.events) - Number(a.events) || String(a.day).localeCompare(String(b.day)))[0]!;
    const [y, m, d] = String(peak.day).split("-").map(Number);
    const short = new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const before = probe({ charts: 3 });
    const peakCheck = (text: string) => runChecks(e.editChecks, probe({ charts: 4, text }), { fixtures, before }).find((c) => c.id === "peak")!.pass;
    expect(peakCheck(`Most fees: ${short}`)).toBe(true);
    expect(peakCheck(`Most fee events on ${peak.day}`)).toBe(true);
    expect(peakCheck("Fees were highest on a Tuesday")).toBe(false);
  });
  it("h6: look across tabs for what the brief asks of each one", () => {
    const e = evalById("h6");
    const cats = [...new Set(fixtures.fraud_monthly!.rows.map((r) => String(r.category)))].slice(0, 5);
    const total = fixtures.fraud_monthly!.rows.reduce((n, r) => n + Number(r.cases), 0);
    const page = probe({ tabs: 3, tabTexts: ["Overview", "Merchants", "Cases"], bigNumbers: 3, chartsAcrossTabs: 4, tableRowsAcrossTabs: 20, selects: 2, buttons: 4, text: "Overview", textAcrossTabs: `${total.toLocaleString("en-US")} cases\nconfirmed as fraud\ninvestigated: not fraud\ncase type\noutcome\nmerchant category\n${cats.join("\n")}` });
    expect(runChecks(e.buildChecks, page, ctx).filter((c) => !c.pass)).toEqual([]);
    expect(runChecks(e.buildChecks, { ...page, tabTexts: ["Overview", "Merchants"] }, ctx).find((c) => c.id === "tabs")!.pass).toBe(false);
  });
});

describe("a fake run of the holdout, build and edit, through generation", () => {
  it("makes both sides' replies for all six evals and records them valid or as slips", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "holdout-"));
    const ledger = new Ledger(undefined, 1000);
    const store = new Store(path.join(dir, "calls.json"));
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: HOLDOUT_EVALS.map((e) => e.id), runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "x", turns: "both" };
    const bench = new Bench(options, new FakeModel(ledger), ledger, store, () => undefined);
    await bench.generate();
    expect(store.calls).toHaveLength(24);
    expect(store.calls.every((c) => c.status === "ok" && c.validity)).toBe(true);
    expect(store.calls.filter((c) => c.side === "surfaces" && c.validity!.valid).length).toBeGreaterThan(6);
    expect(new Set(store.calls.map((c) => c.eval))).toEqual(new Set(["h1", "h2", "h3", "h4", "h5", "h6"]));
  });
});
