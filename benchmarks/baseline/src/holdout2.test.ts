import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Ledger } from "./cost.ts";
import { EVALS, evalById, evalsOf, preferredChoices, runChecks, wantsProbes } from "./evals.ts";
import { FakeModel } from "./fake.ts";
import { syntheticFixtures, tableForPrompt } from "./fixtures.ts";
import { HOLDOUT_EVALS } from "./holdout.ts";
import { HOLDOUT2_EVALS } from "./holdout2.ts";
import { emptyProbe, type Probe } from "./probe.ts";
import { buildMessages, editMessages, shippedPrompt } from "./prompts.ts";
import { Bench, type Options, callCount, plan } from "./runner.ts";
import { Store } from "./store.ts";
import { FORBIDDEN_COLUMNS, tableSpec, tablesOfSet } from "./tables.ts";

const fixtures = syntheticFixtures();
const probe = (p: Partial<Probe>): Probe => ({ ...emptyProbe(), ...p });
const content = (m: { content: unknown }) => String(m.content);
const n = (v: unknown) => Number(v ?? 0);
const us = (v: number) => Math.round(v).toLocaleString("en-US");
const rows = (name: string) => fixtures[name]!.rows;
const sumOf = (name: string, key: string, keep: (r: Record<string, unknown>) => boolean = () => true) => rows(name).filter(keep).reduce((t, r) => t + n(r[key]), 0);
/** Words that name a person, a contact detail, an account or a buyer: none may be a column or be selected. */
const PERSONAL = /\b(full_name|first_name|last_name|name_key|customer_number|e-?mail|phone|mobile|address|street|ssn|social_security|passport|iban|routing|account_number|card_number|date_of_birth|dob|buyer|buyer_code|reported_by|free_text_notes|notes|engine_serial)\b/i;
const PROSE = "Days of delay rose by about a third against the same half of last year, driven by capacity limits at two suppliers.\nThe programs that went over target are the ones to watch in the next quarter as well, and customs holds are not far behind.";

describe("the second holdout set", () => {
  it("is six evals, g1 to g6, each a build and an edit over the parts tables, apart from the main set and the first holdout", () => {
    expect(HOLDOUT2_EVALS.map((e) => e.id)).toEqual(["g1", "g2", "g3", "g4", "g5", "g6"]);
    expect(evalsOf("holdout2")).toBe(HOLDOUT2_EVALS);
    expect(evalsOf("holdout")).toBe(HOLDOUT_EVALS);
    expect(evalsOf("main")).toBe(EVALS);
    for (const e of HOLDOUT2_EVALS) {
      expect(e.set).toBe("holdout2");
      expect(e.source).toBe("parts");
      // The live-query track covers g4 to g6; g1 to g3 have none.
      expect(e.live, e.id).toBe(["g4", "g5", "g6"].includes(e.id));
      expect(e.later).toEqual([]);
      expect(e.build.length, e.id).toBeGreaterThan(300);
      expect(e.edit(fixtures).length, e.id).toBeGreaterThan(40);
      expect(e.buildChecks.length, e.id).toBeGreaterThanOrEqual(5);
      expect(e.editChecks.length, e.id).toBeGreaterThanOrEqual(2);
      expect(evalById(e.id)).toBe(e);
    }
    expect(evalById("g3").catalog).toBe("site");
    expect(HOLDOUT2_EVALS.filter((e) => e.catalog === "analytics")).toHaveLength(5);
  });
  it("does not reuse the other sets' words or data, and asks for no pie chart", () => {
    const earlier = [...EVALS, ...HOLDOUT_EVALS].map((e) => e.build).join(" ");
    for (const e of HOLDOUT2_EVALS) {
      expect(e.build + e.edit(fixtures), e.id).not.toMatch(/pie|donut|loyalty|coffee|telco|member|bank|fraud|complaint|customer/i);
      expect(earlier).not.toContain(e.build);
      for (const t of e.tables) expect(tableSpec(t).set, t).toBe("holdout2");
    }
  });
  it("is chosen with --set, and its tables are apart from the other sets'", () => {
    const second = tablesOfSet("holdout2");
    expect(second).toHaveLength(11);
    expect(second.every((t) => t.group === "parts")).toBe(true);
    const names = [...tablesOfSet("main"), ...tablesOfSet("holdout"), ...second].map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const e of HOLDOUT2_EVALS) expect(e.tables.every((t) => second.some((s) => s.name === t))).toBe(true);
  });
});

describe("the second holdout's data", () => {
  it("never asks for a name, contact detail, buyer or account number", () => {
    for (const t of tablesOfSet("holdout2")) {
      expect(t.sql, t.name).not.toMatch(FORBIDDEN_COLUMNS);
      expect(t.sql, t.name).not.toMatch(PERSONAL);
      expect(t.sql, t.name).toMatch(/^(SELECT|WITH)\b/);
      expect(t.columns.map((c) => c.name).join(" "), t.name).not.toMatch(PERSONAL);
      expect(t.sql, t.name).toMatch(/GEA_PARTS_DEMO\./);
    }
  });
  it("has rows with every column, and no row holds an email, a phone number or a card number", () => {
    for (const t of tablesOfSet("holdout2")) {
      const data = fixtures[t.name]!.rows;
      expect(data.length, t.name).toBeGreaterThan(0);
      for (const c of t.columns) expect(Object.hasOwn(data[0]!, c.name), `${t.name}.${c.name}`).toBe(true);
      const text = JSON.stringify(data);
      expect(text, t.name).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
      expect(text, t.name).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\b\d{13,19}\b/);
    }
  });
  it("is inline-sized: no table past a thousand rows, and the prompt's data stays modest", () => {
    for (const t of tablesOfSet("holdout2")) expect(fixtures[t.name]!.rows.length, t.name).toBeLessThanOrEqual(1000);
    for (const e of HOLDOUT2_EVALS) {
      const chars = e.tables.map((t) => tableForPrompt(tableSpec(t), fixtures[t]!.rows)).join("").length;
      expect(chars, e.id).toBeLessThan(120_000);
    }
  });
});

describe("the second holdout's prompts", () => {
  it("send both sides the same brief and the same rows, the Surfaces side the shipped prompt unchanged", () => {
    for (const e of HOLDOUT2_EVALS) {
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
  it("name the data source as parts for the Surfaces side", () => {
    const text = content(buildMessages("surfaces", evalById("g5"), fixtures).at(-1)!);
    expect(text).toContain('"parts"');
    expect(text).toContain("work_blockers");
  });
});

describe("the second holdout's plan", () => {
  it("is 36 chains and 72 calls for one model over both sides and three runs, and 216 for three models", () => {
    const ids = HOLDOUT2_EVALS.map((e) => e.id);
    const one = plan({ models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ids, runs: [1, 2, 3] });
    expect(one).toHaveLength(36);
    expect(callCount(one, "both")).toBe(72);
    expect(callCount(plan({ models: ["a", "b", "c"], sides: ["surfaces", "html"], evals: ids, runs: [1, 2, 3] }), "both")).toBe(216);
  });
  it("prefers, for the expedite form, the suppliers that have parts, in the data's order, and nothing for the other evals", () => {
    const fx = { suppliers: { rows: [{ supplier_name: "A" }, { supplier_name: "B" }, { supplier_name: "C" }] }, parts: { rows: [{ supplier_name: "C" }, { supplier_name: "A" }, { supplier_name: "A" }] } } as unknown as typeof fixtures;
    expect(preferredChoices(evalById("g2"), fx)).toEqual(["A", "C"]);
    expect(preferredChoices(evalById("g4"), fx)).toEqual([]);
    expect(preferredChoices(evalById("g2"), {})).toEqual([]);
    expect(preferredChoices(evalById("h2"), fx)).toEqual([]);
  });
  it("steps through the form and clicks the list, as the other sets' do", () => {
    expect(wantsProbes(evalById("g2"))).toEqual({ tryInteractions: false, tryFilter: false, stepThrough: true });
    expect(wantsProbes(evalById("g4"))).toEqual({ tryInteractions: true, tryFilter: true, stepThrough: false });
    expect(wantsProbes(evalById("g1"))).toEqual({ tryInteractions: false, tryFilter: false, stepThrough: false });
  });
});

describe("the second holdout's checks, written from the briefs", () => {
  const ctx = { fixtures };
  const failed = (id: string, page: Probe, turn: "build" | "edit" = "build", c: { fixtures: typeof fixtures; before?: Probe } = ctx) => runChecks(turn === "build" ? evalById(id).buildChecks : evalById(id).editChecks, page, c).filter((x) => !x.pass).map((x) => x.id);
  it("fail an empty page, for every eval", () => {
    for (const e of HOLDOUT2_EVALS) {
      expect(runChecks(e.buildChecks, emptyProbe(), ctx).filter((c) => c.pass), e.id).toEqual([]);
      expect(runChecks(e.editChecks, emptyProbe(), ctx).filter((c) => c.pass).length, e.id).toBeLessThan(e.editChecks.length);
      expect(runChecks(e.editChecks, emptyProbe(), { fixtures, before: emptyProbe() }).filter((c) => c.pass), e.id).toEqual([]);
    }
  });
  it("g1: want both half-years' figures, a target line, words for each program, and the causes with their trend in the edit", () => {
    const half = (year: number) => {
      const m = rows("line_delays_monthly").filter((r) => String(r.month) >= `${year}-01` && String(r.month) <= `${year}-06`);
      const t = (k: string) => m.reduce((a, r) => a + n(r[k]), 0);
      return { lines: t("lines"), late: t("delayed_lines"), days: t("delay_days"), value: t("value_usd") };
    };
    const a = half(2026);
    const b = half(2025);
    const text = [
      "January to June 2026 against January to June 2025",
      `${a.lines} lines due, ${b.lines}`,
      `${a.late} running late, ${b.late}`,
      `${us(a.days)} days of delay, ${us(b.days)}`,
      `$${us(a.value)}, $${us(b.value)}`,
      "Target 800 a month",
      "Jan Feb Mar Apr May Jun",
      "CF34 Within target\nGEnx Within target\nCFM56 Over target\nGE9X Over target\nLEAP-1A Over target",
      PROSE,
    ].join("\n");
    const page = probe({ bigNumbers: 4, charts: 1, tables: 1, tableRows: 7, text });
    expect(failed("g1", page)).toEqual([]);
    expect(failed("g1", probe({ ...page, text: text.replace(/target/gi, "goal") }))).toEqual(expect.arrayContaining(["target", "status-words"]));
    expect(failed("g1", probe({ ...page, text: text.replace(String(a.lines), "1") }))).toContain("lines");
    const ev = (year: number) => rows("delay_events_monthly").filter((r) => String(r.month) >= `${year}-01` && String(r.month) <= `${year}-06`);
    const total = (year: number) => ev(year).reduce((t, r) => t + n(r.events), 0);
    const capacity = ev(2026).filter((r) => r.cause === "Capacity constraint").reduce((t, r) => t + n(r.events), 0);
    const edited = probe({ ...page, text: `${text}\nCapacity constraint ${capacity} events Rising\nSupplier risk Flat\nQuality reject Falling\nLogistics delay Falling\nCustoms hold Flat\nTotal ${total(2026)} ${total(2025)}` });
    expect(failed("g1", edited, "edit")).toEqual([]);
    expect(failed("g1", probe({ ...edited, text: edited.text.replace(/rising|falling|flat/gi, "") }), "edit")).toContain("trend-words");
  });
  it("g2: want the supplier's facts, the reasons with their counts, the conditional questions, and the contacted gate", () => {
    const supplier = rows("suppliers").find((r) => n(r.lines) > 0)!;
    const names = rows("suppliers").filter((r) => n(r.lines) > 0).slice(0, 5).map((r) => String(r.supplier_name));
    const counts = rows("delay_causes").map((r) => `${r.cause} ${r.lines}`).join("\n");
    const text = [`Risk tier ${supplier.risk_tier}`, `Average lead time ${supplier.lead_time_days_avg} days`, counts, "How many units were rejected? Replacement batch needed?", "Kind of hold: documents, inspection or duty", "Is a work order waiting? Which engine program and plant?", "Required *", "Supplier has been contacted"].join("\n");
    const page = probe({ textInputs: 1, selects: 2, optionTexts: names, text, buttonTexts: ["Next"], requiredInputs: 2, steps: [{ text: "Review your request", buttonTexts: ["Submit request"], optionTexts: [] }] });
    expect(failed("g2", page)).toEqual([]);
    expect(failed("g2", probe({ ...page, text: text.replace(/contacted/g, "called") }))).toEqual(["contacted"]);
    const edited = probe({ ...page, text: `${text}\nShip by air? Only for flight-critical parts\nApproved extra cost in dollars $` });
    expect(failed("g2", edited, "edit")).toEqual([]);
    expect(failed("g2", page, "edit")).toEqual(expect.arrayContaining(["air", "cost", "flight-critical"]));
  });
  it("g3: want the real counts and averages, three steps and a FAQ, then the work orders on hold and the value owed", () => {
    const f = rows("parts_facts")[0]!;
    const causes = rows("delay_causes");
    const text = [`${f.suppliers} suppliers`, `${f.po_lines} order lines`, `${f.delayed_lines} late`, `${f.at_risk_lines} at risk`, `${f.avg_days_late} days late on average`, ...causes.map((r) => `${r.cause} ${r.avg_delay_days} days`), "Step 1\nStep 2\nStep 3", "Why?\nHow?\nWho?", "Book a demo"].join("\n");
    const page = probe({ text, headings: { h1: 1, h2: 4, h3: 3 }, buttons: 2, buttonTexts: ["Book a demo", "Book a demo"] });
    expect(failed("g3", page)).toEqual([]);
    expect(failed("g3", probe({ ...page, text: text.replace(`${f.po_lines} order lines`, "") }))).toContain("scale");
    const edited = probe({ ...page, text: `${text}\n${f.work_orders_on_hold} work orders on hold\n$${us(n(f.late_value_usd))} owed` });
    expect(failed("g3", edited, "edit")).toEqual([]);
    expect(failed("g3", probe({ ...page, text: `${text}\n$1 owed` }), "edit")).toEqual(expect.arrayContaining(["owed", "on-hold"]));
  });
  it("g4: want the line with the largest value first, and a total that is the sum over the lines", () => {
    const lines = rows("po_lines");
    const top = Math.max(...lines.map((r) => n(r.qty_outstanding) * n(r.unit_price)));
    const total = lines.reduce((t, r) => t + n(r.qty_outstanding) * n(r.unit_price), 0);
    const page = probe({ searchBoxes: 1, searchFilters: true, selects: 3, buttons: 3, sortable: 4, tables: 1, tableRows: 26, paging: true, rowOpens: true, text: `Engine program\nCriticality\nStatus\nDelayed\nAt risk\n$${us(top)}` });
    expect(failed("g4", page)).toEqual([]);
    expect(failed("g4", probe({ ...page, text: "Engine program\nCriticality\nStatus\nDelayed\nAt risk\n$1" }))).toContain("biggest-first");
    expect(failed("g4", probe({ ...page, text: "Engine program\nCriticality\nStatus\nDelayed" }))).toContain("status-words");
    const edited = probe({ text: `Value at stake in this view $${(total / 1e6).toFixed(1)}M`, buttons: 4, buttonTexts: ["Flight-critical only"] });
    expect(failed("g4", edited, "edit")).toEqual([]);
    expect(failed("g4", probe({ ...edited, text: "Value at stake in this view $1" }), "edit")).toEqual(["total"]);
  });
  it("g5: want the plants' work orders, the funnel, the stages and the limit; the edit wants the worst plant's count", () => {
    const blockers = rows("work_blockers");
    const hold = new Set(blockers.filter((r) => r.wo_status === "On hold").map((r) => String(r.wo_id))).size;
    const blocking = blockers.filter((r) => r.blocking === "Yes").length;
    const late = sumOf("line_delays_monthly", "delayed_lines");
    const days = sumOf("line_delays_monthly", "delay_days");
    const plants = [...new Set(blockers.map((r) => String(r.plant).split("-")[0]!))];
    const text = ["CF34 GEnx CFM56 GE9X", plants.join("\n"), "Created Confirmed Shipped Received", "Supplier production\nQC inspection\nFreight\nCustoms\nIn transit", `${hold} on hold`, `${blocking} blocking`, `${late} late`, `${us(days)} days`, "Limit 900"].join("\n");
    const page = probe({ bigNumbers: 4, charts: 4, selects: 2, text });
    expect(failed("g5", page)).toEqual([]);
    expect(failed("g5", probe({ ...page, text: text.replace("Limit 900", "") }))).toContain("limit");
    const byPlant = new Map<string, Set<string>>();
    for (const r of blockers.filter((x) => x.wo_status === "On hold")) byPlant.set(String(r.plant), (byPlant.get(String(r.plant)) ?? new Set()).add(String(r.wo_id)));
    const table = [...byPlant].map(([plant, ids]) => `${plant.split("-")[0]} ${ids.size}`).join("\n");
    const before = probe({ ...page, tables: 0 });
    const edited = probe({ ...page, tables: 1, text: `${text}\n${table}` });
    expect(failed("g5", edited, "edit", { fixtures, before })).toEqual([]);
    expect(failed("g5", probe({ ...page, tables: 1 }), "edit", { fixtures, before })).toEqual(expect.arrayContaining(["counts", "worst"]));
  });
  it("g6: look across tabs for what the brief asks of each one, and for the new tab and its words in the edit", () => {
    const names = rows("suppliers").filter((r) => n(r.lines) > 0).slice(0, 6).map((r) => String(r.supplier_name));
    const lines = sumOf("line_facts", "lines");
    const days = sumOf("line_facts", "delay_days");
    const text = [`${lines} lines`, `${us(days)} days`, "Capacity Quality Customs Logistics Raw material", ...names, "Risk tier\nSingle source", "Over the 25-day limit", "Total", "Engine program > Part family > Part", "Work orders on hold, needed by", `${rows("line_facts")[0]!.country} to Capacity to Delayed`].join("\n");
    const page = probe({ tabs: 4, tabTexts: ["Overview", "Suppliers", "Parts", "Work orders"], bigNumbers: 4, chartsAcrossTabs: 2, tableRowsAcrossTabs: 20, selects: 2, buttons: 4, text: "Overview\nClear filters", textAcrossTabs: text });
    expect(failed("g6", page)).toEqual([]);
    expect(failed("g6", { ...page, chartsAcrossTabs: 1 })).toContain("charts");
    expect(failed("g6", { ...page, textAcrossTabs: text.replace(/Delayed/, "x") })).toContain("charts");
    // A clear control that shows only once a filter is applied counts, from the buttons shown then.
    expect(failed("g6", { ...page, text: "Overview", buttons: 4 })).toContain("controls");
    expect(failed("g6", { ...page, text: "Overview", buttonsWhenFiltered: ["Capacity", "Clear all filters"] })).not.toContain("controls");
    expect(failed("g6", { ...page, tabTexts: ["Overview", "Suppliers", "Parts"] })).toContain("tabs");
    const leads = rows("suppliers").filter((r) => n(r.parts) > 0).slice(0, 6).map((r) => `${r.supplier_name} ${r.lead_time_days_avg} days`);
    const edited = probe({ ...page, tabs: 5, tabTexts: [...page.tabTexts, "Lead times"], textAcrossTabs: `${text}\n${leads.join("\n")}\nSlower than standard\nWithin standard` });
    expect(failed("g6", edited, "edit", { fixtures, before: page })).toEqual([]);
    expect(failed("g6", probe({ ...page, tabs: 5, tabTexts: [...page.tabTexts, "Lead times"] }), "edit", { fixtures, before: page })).toEqual(expect.arrayContaining(["words"]));
  });
});

describe("a fake run of the second holdout, build and edit, through generation", () => {
  it("makes both sides' replies for all six evals and records them valid or as slips", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "holdout2-"));
    const ledger = new Ledger(undefined, 1000);
    const store = new Store(path.join(dir, "calls.json"));
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: HOLDOUT2_EVALS.map((e) => e.id), runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "x", turns: "both" };
    const bench = new Bench(options, new FakeModel(ledger), ledger, store, () => undefined);
    await bench.generate();
    expect(store.calls).toHaveLength(24);
    expect(store.calls.every((c) => c.status === "ok" && c.validity)).toBe(true);
    expect(store.calls.filter((c) => c.side === "surfaces" && c.validity!.valid).length).toBeGreaterThan(6);
    expect(new Set(store.calls.map((c) => c.eval))).toEqual(new Set(["g1", "g2", "g3", "g4", "g5", "g6"]));
  });
});
