import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Ledger } from "./cost.ts";
import { FakeModel } from "./fake.ts";
import { Bench, type Options, callCount, plan } from "./runner.ts";
import { Store } from "./store.ts";
import { EVALS, evalById, evalsOf, runChecks, wantsProbes } from "./evals.ts";
import { type Fixtures, type Row, syntheticFixtures, tableForPrompt } from "./fixtures.ts";
import { HOLDOUT_EVALS } from "./holdout.ts";
import { HOLDOUT2_EVALS } from "./holdout2.ts";
import { HOLDOUT3_EVALS } from "./holdout3.ts";
import { emptyProbe, type Probe } from "./probe.ts";
import { k1Page } from "./k1page.testkit.ts";
import { expandFolds, launch, shoot } from "./render.ts";
import { allSaid } from "./evalkit.ts";
import { buildMessages, editMessages, shippedPrompt } from "./prompts.ts";
import { FORBIDDEN_COLUMNS, TABLES, tableSpec, tablesOfSet } from "./tables.ts";

const fixtures = syntheticFixtures();
const probe = (p: Partial<Probe>): Probe => ({ ...emptyProbe(), ...p });
const content = (m: { content: unknown }) => String(m.content);
const n = (v: unknown) => Number(v ?? 0);
const us = (v: number) => Math.round(v).toLocaleString("en-US");
const rows = (name: string, f: Fixtures = fixtures) => f[name]!.rows;
/** Words that name a person, a contact detail, an account or a buyer: none may be a column or be selected. */
const PERSONAL = /\b(full_name|first_name|last_name|name_key|customer_number|e-?mail|phone|mobile|address|street|ssn|social_security|passport|iban|routing|account_number|card_number|date_of_birth|dob|buyer|buyer_code|reported_by|free_text_notes|notes|engine_serial)\b/i;

describe("the third holdout set", () => {
  it("is three evals, k1 to k3, each a build and an edit over the parts source, apart from the other sets", () => {
    expect(HOLDOUT3_EVALS.map((e) => e.id)).toEqual(["k1", "k2", "k3"]);
    expect(evalsOf("holdout3")).toBe(HOLDOUT3_EVALS);
    expect(evalsOf("holdout2")).toBe(HOLDOUT2_EVALS);
    expect(evalsOf("holdout")).toBe(HOLDOUT_EVALS);
    expect(evalsOf("main")).toBe(EVALS);
    for (const e of HOLDOUT3_EVALS) {
      expect(e.set).toBe("holdout3");
      expect(e.source).toBe("parts");
      expect(e.catalog).toBe("analytics");
      expect(e.live).toBe(false);
      expect(e.later).toEqual([]);
      expect(e.build.length, e.id).toBeGreaterThan(300);
      expect(e.edit(fixtures).length, e.id).toBeGreaterThan(40);
      expect(e.buildChecks.length, e.id).toBeGreaterThanOrEqual(8);
      expect(e.buildChecks.length, e.id).toBeLessThanOrEqual(14);
      expect(e.editChecks.length, e.id).toBeGreaterThanOrEqual(3);
      expect(evalById(e.id)).toBe(e);
      for (const t of e.tables) expect(tableSpec(t).set, t).toBe("holdout3");
      expect(new Set(e.buildChecks.map((c) => c.id)).size, e.id).toBe(e.buildChecks.length);
    }
  });
  it("never names a component, the library, A2UI, a benchmark or a data source in a brief or an edit", () => {
    for (const e of HOLDOUT3_EVALS) {
      expect(e.build + e.edit(fixtures), e.id).not.toMatch(/surfaces|a2ui|benchmark|component|catalog|\bpie\b|donut/i);
      expect(e.build + e.edit(fixtures), e.id).not.toMatch(/\b(PlanReview|SqlProposal|ActionReceipt|AskCard|DatasetReview|QualityScorecard|ExpectationsPanel|SchemaDiff|ColumnLineage|ObjectDetail|RunHistory|Conversation|Workspace|Message|DataGrid|Chart)\b/);
    }
  });
  it("does not reuse the earlier sets' words, and asks for no pie chart", () => {
    const earlier = [...EVALS, ...HOLDOUT_EVALS, ...HOLDOUT2_EVALS].map((e) => e.build).join(" ");
    for (const e of HOLDOUT3_EVALS) {
      expect(e.build + e.edit(fixtures), e.id).not.toMatch(/loyalty|coffee|telco|member|bank|fraud|complaint|customer/i);
      expect(earlier).not.toContain(e.build);
    }
  });
  it("is chosen with --set, its seven tables are in the parts source and apart from the other sets'", () => {
    const third = tablesOfSet("holdout3");
    expect(third.map((t) => t.name)).toEqual(["k1_changes", "k2_profile", "k2_rules", "k2_lineage", "k3_monthly", "k3_causes", "k3_conversation"]);
    expect(third.every((t) => t.group === "parts")).toBe(true);
    const names = [...tablesOfSet("main"), ...tablesOfSet("holdout"), ...tablesOfSet("holdout2"), ...third].map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBe(TABLES.length);
    for (const e of HOLDOUT3_EVALS) expect(e.tables.every((t) => third.some((s) => s.name === t))).toBe(true);
  });
  it("adds no form or list probe; only k1 presses Reject, last of all", () => {
    for (const e of HOLDOUT3_EVALS) expect(wantsProbes(e), e.id).toEqual({ tryInteractions: false, tryFilter: false, stepThrough: false, ...(e.id === "k1" ? { decide: true } : {}) });
  });
});

describe("the third holdout's data", () => {
  it("never asks for a name, contact detail, buyer or account number, and reads only the parts database", () => {
    for (const t of tablesOfSet("holdout3")) {
      expect(t.sql, t.name).not.toMatch(FORBIDDEN_COLUMNS);
      expect(t.sql, t.name).not.toMatch(PERSONAL);
      expect(t.sql, t.name).toMatch(/^(SELECT|WITH)\b/);
      expect(t.columns.map((c) => c.name).join(" "), t.name).not.toMatch(PERSONAL);
      expect(t.sql, t.name).toMatch(/GEA_PARTS_DEMO\.|DBC\.ColumnsV/);
    }
  });
  it("has rows with every column (synthetic here), and no row holds an email, a phone number or a card number", () => {
    for (const t of tablesOfSet("holdout3")) {
      const data = rows(t.name);
      expect(data.length, t.name).toBeGreaterThan(0);
      for (const c of t.columns) expect(Object.hasOwn(data[0]!, c.name), `${t.name}.${c.name}`).toBe(true);
      const text = JSON.stringify(data);
      expect(text, t.name).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
      expect(text, t.name).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\b\d{13,19}\b/);
    }
  });
  it("is inline-sized: a few dozen rows a table, and each eval's data under 15 KB in the prompt", () => {
    for (const t of tablesOfSet("holdout3")) expect(rows(t.name).length, t.name).toBeLessThanOrEqual(100);
    for (const e of HOLDOUT3_EVALS) {
      const chars = e.tables.map((t) => tableForPrompt(tableSpec(t), rows(t))).join("").length;
      expect(chars, e.id).toBeLessThan(15_000);
    }
  });
});

describe("the third holdout's prompts", () => {
  it("send both sides the same brief and the same rows, the Surfaces side the shipped prompt unchanged", () => {
    for (const e of HOLDOUT3_EVALS) {
      const surfaces = buildMessages("surfaces", e, fixtures);
      const html = buildMessages("html", e, fixtures);
      expect(content(surfaces[0]!)).toBe(shippedPrompt(e.catalog));
      expect(html.map((m) => m.role)).toEqual(["user"]);
      const data = (text: string) => text.slice(text.indexOf("The data:"));
      expect(content(surfaces.at(-1)!).startsWith(e.build)).toBe(true);
      expect(content(html[0]!).startsWith(e.build)).toBe(true);
      expect(data(content(surfaces.at(-1)!))).toBe(data(content(html[0]!)));
      expect(content(editMessages("html", e, fixtures, "R").at(-1)!)).toContain(e.edit(fixtures));
      expect(content(editMessages("surfaces", e, fixtures, "R").at(-1)!)).toContain(e.edit(fixtures));
    }
    const text = content(buildMessages("surfaces", evalById("k2"), fixtures).at(-1)!);
    expect(text).toContain('"parts"');
    expect(text).toContain("k2_lineage");
  });
});

// The rows pulled from Teradata, when `pull --set holdout3` has been run: what the pages and the conversation say is true of them.
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, "../fixtures");
const pulled = tablesOfSet("holdout3").every((t) => existsSync(path.join(dir, `${t.name}.json`)));
const real = (name: string) => JSON.parse(readFileSync(path.join(dir, `${name}.json`), "utf8")) as Row[];

const pulledFixtures = (): Fixtures => Object.fromEntries(tablesOfSet("holdout3").map((s) => [s.name, { name: s.name, rows: real(s.name) }]));

/** A page as a person's HTML would show it: every row of every table written out, buttons and boxes counted. */
const lines = (...parts: (string | number)[][]) => parts.map((p) => p.join("\t")).join("\n");

describe.each([["synthetic rows", () => fixtures], ["the pulled rows", () => pulledFixtures()]] as const)("the third holdout's checks, written from the briefs, over %s", (name, get) => {
  if (name === "the pulled rows" && !pulled) return it.skip("needs `pull --set holdout3`", () => undefined);
  const fixtures = get();
  const rows = (table: string) => fixtures[table]!.rows;
  const ctx = { fixtures };
  const failed = (id: string, page: Probe, turn: "build" | "edit" = "build", c: { fixtures: typeof fixtures; before?: Probe } = ctx) => runChecks(turn === "build" ? evalById(id).buildChecks : evalById(id).editChecks, page, c).filter((x) => !x.pass).map((x) => x.id);

  it("fail an empty page, for every eval", () => {
    for (const e of HOLDOUT3_EVALS) {
      expect(runChecks(e.buildChecks, emptyProbe(), ctx).filter((c) => c.pass), e.id).toEqual([]);
      expect(runChecks(e.editChecks, emptyProbe(), ctx).filter((c) => c.pass), e.id).toEqual([]);
    }
  });

  it("k1: want every change with its figures and its statement, flight-critical in words, a choice for each, Approve and Reject, and a note box", () => {
    const changes = rows("k1_changes");
    const critical = changes.filter((r) => /flight/i.test(String(r.criticality)));
    const body = changes.map((r) => [r.part_number, r.part_description, r.supplier_name, r.engine_program, r.criticality, `${r.current_lead_days} days`, `${r.proposed_lead_days} days`, `+${r.change_days}`, `${r.order_lines} lines`, `${r.late_lines} late`, `${r.avg_days_late} days late on average`, `longest ${r.longest_delay_days}`, r.apply_sql, /flight/i.test(String(r.criticality)) ? "High risk" : ""].join("\t")).join("\n");
    const text = `${changes.length} changes waiting for review, ${critical.length} on flight-critical parts\n${body}`;
    // The page of someone who wrote a row per change with a tick box each, in plain HTML.
    const html = probe({ text, checkboxes: changes.length, buttons: 2, buttonTexts: ["Approve", "Reject"], textareas: 1, decision: { clicked: "Reject", before: text, after: `${text}\nRejected` } });
    expect(failed("k1", html)).toEqual([]);
    // The same page with a button pair on every row instead of a tick box.
    const perRow = probe({ ...html, checkboxes: 0, buttons: 2 * changes.length + 2, buttonTexts: [...changes.flatMap(() => ["Approve", "Reject"]), "Approve all", "Reject all"] });
    expect(failed("k1", perRow)).toEqual([]);
    expect(failed("k1", probe({ ...html, text: text.split(String(changes[0]!.part_number)).join("") }))).toContain("all-parts");
    // High risk in words is not asked for; the flight-critical changes being said in words is.
    expect(failed("k1", probe({ ...html, text: text.replace(/High risk/g, "") }))).not.toContain("flight-critical");
    expect(failed("k1", probe({ ...html, text: text.replace(/flight[\s-]critical/gi, "x").replace(/Flight\w*/g, "x") }))).toContain("flight-critical");
    expect(failed("k1", probe({ ...html, text: text.replace(/UPDATE/g, "") }))).toContain("sql");
    expect(failed("k1", probe({ ...html, text: text.replace(/\+\d+/g, "") }))).not.toContain("all-parts");
    expect(failed("k1", probe({ ...html, checkboxes: 1, buttons: 2 }))).toContain("choose");
    // Custom ticks (role checkbox, switches, pressed buttons) are counted by `pickables`.
    expect(failed("k1", probe({ ...html, checkboxes: 0, pickables: changes.length }))).not.toContain("choose");
    expect(failed("k1", probe({ ...html, checkboxes: 0, pickables: 9 }))).toContain("choose");
    expect(failed("k1", probe({ ...html, buttonTexts: ["Save"] }))).toContain("decide");
    expect(failed("k1", probe({ ...html, textareas: 0, textInputs: 0 }))).toContain("note");
    expect(failed("k1", probe({ ...html, text: text.replace(/changes waiting for review/, "things") }))).toContain("waiting");
    // The edit: the tier on every change and the two totals.
    const added = changes.reduce((t, r) => t + n(r.change_days), 0);
    const addedCritical = critical.reduce((t, r) => t + n(r.change_days), 0);
    const tiered = changes.map((r) => `${r.part_number}\tRisk tier ${r.risk_tier}`).join("\n");
    const edited = probe({ ...html, text: `${text}\n${tiered}\nDays added to planned lead times: ${added}, of which ${addedCritical} on flight-critical parts` });
    expect(failed("k1", edited, "edit")).toEqual([]);
    expect(failed("k1", html, "edit")).toEqual(expect.arrayContaining(["tier", "total-added", "critical-added"]));
    expect(failed("k1", probe({ ...edited, buttonTexts: [] }), "edit")).toEqual(["kept"]);
  });

  it("k2: want the profile, the rules with the most failures first, with their counts, what is done to a failure, and the links", () => {
    const profile = rows("k2_profile");
    const rules = rows("k2_rules");
    const links = rows("k2_lineage");
    const worst = [...rules].filter((r) => n(r.failed_records) > 0).sort((a, b) => n(b.failed_records) - n(a.failed_records));
    const ordered = [...worst, ...rules.filter((r) => n(r.failed_records) === 0)];
    const total = rules.reduce((t, r) => t + n(r.failed_records), 0);
    const profileText = profile.map((r) => [r.column_name, r.data_type, r.empty_values, r.distinct_values, r.min_value, r.max_value].join("\t")).join("\n");
    const rulesText = ordered.map((r) => [r.rule_name, r.constraint_text, r.on_failure, r.passed_records, r.failed_records].join("\t")).join("\n");
    const linksText = links.map((r) => [r.from_column, r.to_column, r.how === "computed" ? "calculated" : r.how, r.expression].join("\t")).join("\n");
    const text = `PO_LINE_ITEM\n${n(profile[0]!.total_rows)} rows, ${profile.length} columns\n${profileText}\nRules\n${rulesText}\n${worst.length} rules have failures: ${total} failures in all. warn, drop or fail the load\nParts flow summary view\n${linksText}\ncopied, calculated, or a condition: decides which rows are used`;
    const page = probe({ text, tables: 3, tableRows: 13 });
    expect(failed("k2", page)).toEqual([]);
    expect(failed("k2", probe({ ...page, text: text.split(String(n(profile[0]!.total_rows))).join("") }))).toContain("table-facts");
    expect(failed("k2", probe({ ...page, text: text.replace(/delay_reason_code/g, "reason") }))).toContain("columns");
    expect(failed("k2", probe({ ...page, text: `PO_LINE_ITEM ${n(profile[0]!.total_rows)} rows, ${profile.length} columns\n${profileText}\n${[...ordered].reverse().map((r) => [r.rule_name, r.passed_records, r.failed_records].join("\t")).join("\n")}\n${total} failures warn drop fail\n${linksText}` }))).toContain("worst-first");
    expect(failed("k2", probe({ ...page, text: text.replace(/\bwarn\b/gi, "note") }))).toContain("on-failure");
    expect(failed("k2", probe({ ...page, text: text.replace(String(total), "many") }))).toContain("total-failures");
    expect(failed("k2", probe({ ...page, text: text.replace(/parts flow summary/gi, "view") }))).toContain("lineage-names");
    expect(failed("k2", probe({ ...page, text: text.replace(/copied|calculated/g, "linked") }))).toContain("lineage-how");
    // Other ways to say it are read too.
    expect(failed("k2", probe({ ...page, text: text.replace(/copied/g, "carried over").replace(/calculated/g, "calculation").replace(/condition|decides which rows|which rows|filter/g, "included") }))).not.toContain("lineage-how");
    // An HTML page that writes the column names as labels ("Line ID") still counts.
    expect(failed("k2", probe({ ...page, text: text.replace(/line_id/g, "Line ID") }))).not.toContain("columns");
    const shares = worst.slice(0, 2).map((r) => ((100 * n(r.failed_records)) / (n(r.failed_records) + n(r.passed_records))).toFixed(1));
    const clean = rules.length - worst.length;
    const edited = probe({ ...page, text: `${text}\n${shares.map((s) => `${s}%`).join("\n")}\n${clean} rules are clean and ${worst.length} have failures` });
    expect(failed("k2", edited, "edit")).toEqual([]);
    expect(failed("k2", page, "edit")).toEqual(expect.arrayContaining(["share", "clean-count"]));
  });

  it("k3: want the figures, two charts, the six causes, the thread as written, the three follow-ups as buttons and a box with Send", () => {
    const monthly = rows("k3_monthly");
    const turns = rows("k3_conversation");
    const totals = ["lines", "late_lines", "delay_days"].map((k) => monthly.reduce((t, r) => t + n(r[k]), 0));
    const peak = [...monthly].sort((a, b) => n(b.delay_days) - n(a.delay_days))[0]!;
    const thread = turns.map((r) => `${r.speaker}\t${r.said_at}\t${r.text}`).join("\n");
    const text = `Jul Aug Sep Oct Nov Dec Jan Feb Mar Apr May Jun 2025 2026\nLines due ${totals[0]}\nRunning late ${totals[1]}\nDays of delay ${us(totals[2]!)}\nPeak ${us(n(peak.delay_days))}\nCapacity Quality Customs Logistics Raw material None recorded\nAssistant\n${thread}`;
    const buttons = ["Which cause grew most?", "Compare the two half-years", "What should I watch next month?", "Send"];
    const page = probe({ text, bigNumbers: 3, charts: 2, textInputs: 1, buttons: buttons.length, buttonTexts: buttons });
    expect(failed("k3", page)).toEqual([]);
    expect(failed("k3", probe({ ...page, charts: 1 }))).toContain("charts");
    expect(failed("k3", probe({ ...page, buttonTexts: ["Send"] }))).toContain("suggestions");
    expect(failed("k3", probe({ ...page, textInputs: 0 }))).toContain("box");
    expect(failed("k3", probe({ ...page, buttonTexts: buttons.slice(0, 3) }))).toContain("send");
    expect(failed("k3", probe({ ...page, text: text.replace(String(turns[1]!.text).slice(0, 30), "") }))).not.toContain("conversation");
    expect(failed("k3", probe({ ...page, text: text.replace(thread, "") }))).toContain("conversation");
    expect(failed("k3", probe({ ...page, text: text.replace(/Raw material|None recorded/g, "") }))).toContain("causes");
    // Chart labels drawn on a canvas count for months and causes.
    expect(failed("k3", probe({ ...page, text: text.replace(/Capacity Quality Customs Logistics Raw material None recorded/, ""), chartText: "Capacity Quality Customs Logistics Raw material None recorded" }))).toEqual([]);
    const table = monthly.map((r) => `${r.month}\t${r.lines}\t${r.late_lines}\t${r.delay_days}`).join("\n");
    const edited = probe({ ...page, tables: 1, tableRows: 13, text: `${text}\n${table}`, buttons: 5, buttonTexts: [...buttons, "Clear conversation"] });
    expect(failed("k3", edited, "edit")).toEqual([]);
    expect(failed("k3", page, "edit")).toEqual(expect.arrayContaining(["table", "clear"]));
  });
});

describe("the page probe reads both kinds of page the same way", () => {
  const changes = syntheticFixtures()["k1_changes"]!.rows;
  const ctx = { fixtures };
  const k1 = evalById("k1");
  const out = path.join(mkdtempSync(path.join(tmpdir(), "k1probe-")), "shot.jpg");
  const read = async (html: string, decide = true) => {
    const browser = await launch();
    try {
      return (await shoot(browser, { url: `data:text/html,${encodeURIComponent(html)}`, out, decide })).probe;
    } finally {
      await browser.close();
    }
  };
  const failedIds = (p: Probe) => runChecks(k1.buildChecks, p, ctx).filter((c) => !c.pass).map((c) => c.id);

  it("allSaid includes the text found in folds, and nothing changes when there is none", () => {
    const base = probe({ text: "A" });
    expect(allSaid(base)).toBe(allSaid({ ...base, textExpanded: undefined }));
    expect(allSaid({ ...base, textExpanded: "folded words" })).toContain("folded words");
  });
  it("decided: passes when Reject makes a decision word appear or grow, fails when nothing changes or only the layout does", () => {
    const decided = (before: string, after: string, clicked: string | null = "Reject") => runChecks(k1.buildChecks, probe({ decision: { clicked, before, after } }), ctx).find((c) => c.id === "decided")!.pass;
    expect(decided("3 waiting", "3 waiting\nRejected")).toBe(true);
    expect(decided("Approved 1", "Approved 1\nApproved 2 Declined")).toBe(true);
    // Status words that were already there and are overwritten (Approved becomes Rejected) count: Rejected is new.
    expect(decided("Approved\nApproved", "Rejected\nRejected")).toBe(true);
    expect(decided("3 waiting", "3 waiting")).toBe(false);
    expect(decided("3 waiting", "2 waiting")).toBe(false);
    expect(decided("1 rejected", "1 rejected, page reloaded")).toBe(false);
    expect(decided("x", "x Rejected", null)).toBe(false);
    expect(runChecks(k1.buildChecks, emptyProbe(), ctx).find((c) => c.id === "decided")!.pass).toBe(false);
  });
  it("a hand-written page with the SQL folded, custom role=checkbox ticks and a Reject that marks rows passes every k1 build check", async () => {
    const p = await read(k1Page(changes));
    expect(p.checkboxes).toBe(0);
    expect(p.pickables).toBeGreaterThanOrEqual(changes.length);
    expect(p.textExpanded).toContain("UPDATE");
    expect(p.text).not.toContain("UPDATE");
    expect(p.decision?.clicked).toBe("Reject");
    expect(p.decision?.after).toContain("Rejected");
    expect(failedIds(p)).toEqual([]);
    // Without the expansion the folded statements are not read: the check that needs them fails.
    expect(failedIds({ ...p, textExpanded: undefined })).toContain("sql");
  }, 90_000);
  it("ticks the first unticked pickable when Reject is disabled, then presses it", async () => {
    const p = await read(k1Page(changes, { noneTicked: true }));
    expect(p.decision?.clicked).toBe("Reject");
    expect(p.decision?.after).toContain("Rejected");
    expect(failedIds(p)).not.toContain("decided");
  }, 90_000);
  it("a page where Reject changes nothing fails decided, and a page nobody pressed is not pressed unless asked", async () => {
    const p = await read(k1Page(changes, { rejects: false }));
    expect(p.decision?.clicked).toBe("Reject");
    expect(failedIds(p)).toContain("decided");
    const quiet = await read(k1Page(changes), false);
    expect(quiet.decision).toBeUndefined();
  }, 90_000);
  it("opens an aria-expanded fold, an accordion that keeps one row open, and leaves menus, submit buttons and links alone", async () => {
    const html = `<form onsubmit="document.title='submitted'"><button aria-expanded="false" aria-controls="a" onclick="a.hidden=false;this.setAttribute('aria-expanded','true')" type="button">Rules</button><div id="a" hidden>Folded rule text</div>
<button aria-expanded="false" aria-haspopup="menu" onclick="m.hidden=false" type="button">Menu</button><div id="m" hidden>Menu item text</div>
<button aria-expanded="false" type="submit">Send</button><a href="/elsewhere" aria-expanded="false">Away</a>
<button type="button" aria-expanded="false" onclick="o1.hidden=false;o2.hidden=true;this.setAttribute('aria-expanded','true')">One</button><div id="o1" hidden>First accordion body</div>
<button type="button" aria-expanded="false" onclick="o2.hidden=false;o1.hidden=true;this.setAttribute('aria-expanded','true')">Two</button><div id="o2" hidden>Second accordion body</div>
<details><summary>More</summary><details><summary>Deeper</summary>Nested text</details></details></form>`;
    // `expandFolds` on its own (a full shoot also tries button-styled tabs first, which may open a menu).
    const browser = await launch();
    const page = await (await browser.newContext()).newPage();
    await page.setContent(html);
    const url = page.url();
    const got = await expandFolds(page);
    const menuHidden = await page.evaluate(() => (document.getElementById("m") as HTMLElement).hidden);
    const title = await page.title();
    const afterUrl = page.url();
    await browser.close();
    expect(menuHidden).toBe(true);
    expect(title).not.toBe("submitted");
    expect(afterUrl).toBe(url);
    const p = { textExpanded: got.text };
    expect(p.textExpanded).toContain("Folded rule text");
    expect(p.textExpanded).toContain("First accordion body");
    expect(p.textExpanded).toContain("Second accordion body");
    expect(p.textExpanded).toContain("Nested text");
    expect(p.textExpanded).not.toContain("Menu item text");
    expect(got.pressed).toBeLessThanOrEqual(60);
  }, 90_000);
  it("leaves textExpanded and the other fields alone on a page with nothing folded", async () => {
    const p = await read(`<h1>Plain</h1><p>Nothing hides here</p><button>Go</button>`, false);
    expect(p.textExpanded).toBeUndefined();
    expect(p.pickables).toBe(0);
    expect(p.text).toContain("Nothing hides here");
  }, 60_000);
});

describe.skipIf(!pulled)("the third holdout's pulled rows", () => {
  it("are ten changes, twelve columns profiled, nine rules, sixteen links, twelve months and six turns, each table under 15 KB", () => {
    expect(real("k1_changes")).toHaveLength(10);
    expect(real("k2_profile")).toHaveLength(12);
    expect(real("k2_rules")).toHaveLength(9);
    expect(real("k2_lineage")).toHaveLength(16);
    expect(real("k3_monthly")).toHaveLength(12);
    expect(real("k3_conversation")).toHaveLength(6);
    for (const t of tablesOfSet("holdout3")) expect(JSON.stringify(real(t.name)).length, t.name).toBeLessThan(15_000);
  });
  it("hold proposals that follow their rule: the new lead time is the old plus the rounded average days late, and the statement says so", () => {
    for (const r of real("k1_changes")) {
      expect(n(r.proposed_lead_days)).toBe(n(r.current_lead_days) + n(r.change_days));
      expect(n(r.change_days)).toBe(Math.round(n(r.avg_days_late)));
      expect(n(r.late_lines)).toBeGreaterThanOrEqual(15);
      expect(String(r.apply_sql)).toBe(`UPDATE GEA_PARTS_DEMO.PART_MASTER SET std_lead_time_days = ${n(r.proposed_lead_days)} WHERE part_number = '${r.part_number}';`);
    }
  });
  it("hold rules whose passed and failed counts fit the table, and a profile with 888 rows in every line", () => {
    for (const r of real("k2_profile")) expect(n(r.total_rows)).toBe(888);
    for (const r of real("k2_rules")) expect(n(r.passed_records) + n(r.failed_records), String(r.rule_name)).toBeLessThanOrEqual(888);
    expect(real("k2_rules").reduce((t, r) => t + n(r.failed_records), 0)).toBe(303);
  });
  it("hold lineage whose every source column is a column of the profiled table (or of the work-order dependencies)", () => {
    const columns = new Set(real("k2_profile").map((r) => String(r.column_name)));
    for (const r of real("k2_lineage")) if (r.from_table === "PO_LINE_ITEM") expect(columns.has(String(r.from_column)), String(r.from_column)).toBe(true);
  });
  it("hold a conversation whose figures and claims are true of the monthly and cause tables", () => {
    const monthly = new Map(real("k3_monthly").map((r) => [String(r.month), r]));
    const turns = real("k3_conversation");
    const get = (m: string) => monthly.get(m)!;
    const avg = (m: string) => n(get(m).delay_days) / n(get(m).late_lines);
    const peak = [...monthly.values()].sort((a, b) => n(b.delay_days) - n(a.delay_days))[0]!;
    const capacityMarch = real("k3_causes").filter((r) => r.month === "2026-03" && r.cause === "Capacity").reduce((t, r) => t + n(r.delay_days), 0);
    expect(turns.map((r) => r.speaker)).toEqual(["You", "Assistant", "You", "Assistant", "You", "Assistant"]);
    expect(peak.month).toBe("2026-03");
    expect(String(turns[1]!.text)).toContain(`from ${n(get("2026-02").delay_days)} in February to ${n(get("2026-03").delay_days)} in March`);
    expect(String(turns[1]!.text)).toContain(`${capacityMarch} of the ${n(get("2026-03").delay_days)} days`);
    // "More lines, not longer delays": more lines ran late in March, and each ran fewer days late on average.
    expect(n(get("2026-03").late_lines)).toBeGreaterThan(n(get("2026-02").late_lines));
    expect(avg("2026-03")).toBeLessThan(avg("2026-02"));
    expect(String(turns[3]!.text)).toContain(`${n(get("2026-03").late_lines)} lines ran late in March against ${n(get("2026-02").late_lines)} in February`);
    expect(String(turns[3]!.text)).toContain(`${avg("2026-03").toFixed(1)} days late on average against ${avg("2026-02").toFixed(1)}`);
    // "All below March".
    for (const m of ["2026-04", "2026-05", "2026-06"]) expect(n(get(m).delay_days)).toBeLessThan(n(get("2026-03").delay_days));
    expect(String(turns[5]!.text)).toContain(`${n(get("2026-04").delay_days)}, ${n(get("2026-05").delay_days)} and ${n(get("2026-06").delay_days)} days`);
    // The cause table adds up to the monthly one.
    for (const [m, r] of monthly) expect(real("k3_causes").filter((c) => c.month === m).reduce((t, c) => t + n(c.delay_days), 0), m).toBe(n(r.delay_days));
  });
});

describe("the third holdout's plan and a fake run, build and edit, through generation", () => {
  it("is 9 chains and 18 calls for one model over both sides and three runs", () => {
    const ids = HOLDOUT3_EVALS.map((e) => e.id);
    const one = plan({ models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ids, runs: [1, 2, 3] });
    expect(one).toHaveLength(18);
    expect(callCount(one, "build")).toBe(18);
    expect(callCount(one, "both")).toBe(36);
  });
  it("makes both sides' replies for all three evals and records them valid or as slips", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "holdout3-"));
    const ledger = new Ledger(undefined, 1000);
    const store = new Store(path.join(dir, "calls.json"));
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: HOLDOUT3_EVALS.map((e) => e.id), runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "x", turns: "both" };
    const bench = new Bench(options, new FakeModel(ledger), ledger, store, () => undefined);
    await bench.generate();
    expect(store.calls).toHaveLength(12);
    expect(store.calls.every((c) => c.status === "ok" && c.validity)).toBe(true);
    expect(new Set(store.calls.map((c) => c.eval))).toEqual(new Set(["k1", "k2", "k3"]));
  });
});
