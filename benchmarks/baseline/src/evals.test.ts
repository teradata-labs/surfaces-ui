import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EVALS, hasCommentary, proseBlocks, runChecks } from "./evals.ts";
import { syntheticFixtures } from "./fixtures.ts";
import { type Probe, emptyProbe } from "./probe.ts";
import { REPO, buildMessages, editMessages, liveMessages, shippedPrompt, whereTheDataIs } from "./prompts.ts";
import { FORBIDDEN_COLUMNS, TABLES } from "./tables.ts";

const fixtures = syntheticFixtures();
const probe = (p: Partial<Probe>): Probe => ({ ...emptyProbe(), ...p });
const content = (m: { content: unknown }) => String(m.content);

describe("the tables", () => {
  it("never ask for contact details", () => {
    for (const t of TABLES) {
      expect(t.sql, t.name).not.toMatch(FORBIDDEN_COLUMNS);
      expect(t.columns.map((c) => c.name).join(","), t.name).not.toMatch(FORBIDDEN_COLUMNS);
      expect(t.sql, t.name).toMatch(/^(SELECT|WITH)\b/);
    }
  });
  it("have synthetic rows with every column", () => {
    for (const t of TABLES) {
      const rows = fixtures[t.name]!.rows;
      expect(rows.length, t.name).toBeGreaterThan(0);
      for (const c of t.columns) expect(Object.hasOwn(rows[0]!, c.name), `${t.name}.${c.name}`).toBe(true);
    }
  });
  it("hold the sizes the evals call for", () => {
    expect(fixtures.members!.rows).toHaveLength(200);
    expect(fixtures.menu_items!.rows).toHaveLength(60);
    expect(fixtures.kpi_daily!.rows).toHaveLength(1800);
    expect(fixtures.cells!.rows).toHaveLength(20);
  });
});

describe("the six evals", () => {
  it("are six, each with a build, an edit and checks for both", () => {
    expect(EVALS.map((e) => e.id)).toEqual(["e1", "e2", "e3", "e4", "e5", "e6"]);
    for (const e of EVALS) {
      expect(e.build.length, e.id).toBeGreaterThan(80);
      expect(e.edit(fixtures).length, e.id).toBeGreaterThan(20);
      expect(e.buildChecks.length, e.id).toBeGreaterThanOrEqual(4);
      expect(e.editChecks.length, e.id).toBeGreaterThanOrEqual(2);
    }
    expect(EVALS.filter((e) => e.live).map((e) => e.id)).toEqual(["e5", "e6"]);
    expect(EVALS.find((e) => e.id === "e3")!.catalog).toBe("site");
  });
  it("do not mention pie charts (the preference is the rubric's, so both sides are treated alike)", () => {
    for (const e of EVALS) expect(e.build + e.edit(fixtures), e.id).not.toMatch(/pie|donut/i);
  });
});

describe("prompts", () => {
  it("give the Surfaces side only the shipped prompt, unchanged, as its system message", () => {
    for (const e of EVALS) {
      const messages = buildMessages("surfaces", e, fixtures);
      expect(messages[0]!.role).toBe("system");
      expect(content(messages[0]!)).toBe(shippedPrompt(e.catalog));
    }
    expect(readFileSync(path.join(REPO, "docs/catalog/site/agent-prompt.md"), "utf8")).toBe(shippedPrompt("site"));
    expect(shippedPrompt("analytics")).not.toBe(shippedPrompt("site"));
  });
  it("give the HTML side no design guidance: no system message", () => {
    for (const e of EVALS) expect(buildMessages("html", e, fixtures).map((m) => m.role)).toEqual(["user"]);
  });
  it("show both sides the same brief and the same rows", () => {
    for (const e of EVALS) {
      const surfaces = content(buildMessages("surfaces", e, fixtures).at(-1)!);
      const html = content(buildMessages("html", e, fixtures).at(-1)!);
      expect(surfaces.startsWith(e.build)).toBe(true);
      expect(html.startsWith(e.build)).toBe(true);
      const data = (text: string) => text.slice(text.indexOf("The data:"));
      expect(data(surfaces)).toBe(data(html));
    }
  });
  it("tell both sides where the data is in the same words, and neither to copy rows into the page", () => {
    for (const e of EVALS) {
      const say = (side: "surfaces" | "html") => whereTheDataIs(side, e);
      if (e.catalog === "site") {
        expect(say("html")).toBe(say("surfaces"));
        continue;
      }
      const tail = (text: string) => text.slice(text.indexOf(" The rows are shown below"));
      expect(tail(say("html"))).toBe(tail(say("surfaces")));
      expect(say("html")).toContain("not copy them in");
      for (const t of e.tables) expect(say("html")).toContain(t);
      expect(say("html")).toContain("data/<table>.json");
    }
  });
  it("send the edit as a continuation of the same conversation", () => {
    const e = EVALS[0]!;
    const m = editMessages("html", e, fixtures, "THE REPLY");
    expect(m.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
    expect(content(m[1]!)).toBe("THE REPLY");
    expect(content(m[2]!)).toContain(e.edit(fixtures));
  });
  it("give the live track a schema and no rows", () => {
    const schema = { loyalty: [{ qualified: "loyalty.D_Member_Enriched", columns: [{ name: "member_id", type: "BIGINT" }], rows: 200 }], telco: [] };
    const m = liveMessages(EVALS.find((e) => e.id === "e5")!, schema);
    expect(content(m[1]!)).toContain("loyalty.D_Member_Enriched(member_id BIGINT) — 200 rows");
    expect(content(m[1]!)).toContain('"teradata"');
    expect(content(m[1]!)).not.toContain("BRONZE");
  });
  it("use the date in the data for the list edit", () => {
    expect(EVALS.find((e) => e.id === "e4")!.edit(fixtures)).toMatch(/\d{4}-\d{2}-\d{2} as today/);
  });
});

describe("required-element checks", () => {
  const e1 = EVALS[0]!;
  it("fail an empty page and pass a page that has everything", () => {
    const ctx = { fixtures };
    expect(runChecks(e1.buildChecks, emptyProbe(), ctx).every((c) => !c.pass)).toBe(true);
    const full = probe({ bigNumbers: 4, charts: 1, tables: 1, tableRows: 11, text: `April 2026 summary\n${"Revenue held steady this month while members spent a little more on each visit. ".repeat(4).trim()}` });
    const latest = fixtures.purchases_monthly!.rows.map((r) => String(r.month)).sort().at(-1)!;
    const result = runChecks(e1.buildChecks, { ...full, text: `${full.text}\n${latest}` }, ctx);
    expect(result.filter((c) => !c.pass).map((c) => c.id)).toEqual([]);
  });
  it("compare an edited page with the one before it", () => {
    const e5 = EVALS.find((e) => e.id === "e5")!;
    const before = probe({ charts: 3 });
    const edit = (p: Probe) => runChecks(e5.editChecks, p, { fixtures, before }).find((c) => c.id === "chart")!.pass;
    expect(edit(probe({ charts: 4 }))).toBe(true);
    expect(edit(probe({ charts: 3 }))).toBe(false);
  });
  it("check the tiers of the landing page against the data", () => {
    const e3 = EVALS.find((e) => e.id === "e3")!;
    const text = fixtures.tiers!.rows.map((r) => `${r.name} ${Number(r.points_threshold).toLocaleString("en-US")} points`).join("\n");
    expect(runChecks(e3.buildChecks, probe({ text }), { fixtures }).find((c) => c.id === "tiers")!.pass).toBe(true);
    expect(runChecks(e3.buildChecks, probe({ text: "Bronze Silver Gold" }), { fixtures }).find((c) => c.id === "tiers")!.pass).toBe(false);
  });
});

describe("the commentary check", () => {
  const html = [
    "COMMENTARY",
    "Revenue in Apr 2026 was $2,177 from 210 purchases; against Mar 2026 it was essentially flat, and against Apr 2025 it is up 155.5%.",
    "Purchase volume was essentially flat month over month and active members fell 1.8%, with average spend per purchase at $10.37.",
    "Bronze members generated the largest share of Apr 2026 revenue (65%), followed by Silver (22%) and Gold (13%).",
  ].join("\n");
  it("counts several short paragraphs in a row as one commentary, as one long paragraph would be", () => {
    expect(html.split("\n").every((l) => l.length < 200)).toBe(true);
    expect(hasCommentary(html)).toBe(true);
    expect(proseBlocks(html)).toEqual([expect.objectContaining({ start: 1, lines: 3 })]);
  });
  it("does not count table rows, labels or figures as prose", () => {
    const table = ["Item Units Revenue", ...Array.from({ length: 30 }, (_, i) => `${i + 1} Brown Sugar Oatmilk Shaken Espresso ${150 + i} $963.90`)].join("\n");
    expect(hasCommentary(table)).toBe(false);
  });
  it("does not join prose that a table or a heading separates", () => {
    const split = ["This first sentence is a short piece of prose with enough words.", "Revenue", "$2,177", "This second sentence is another short piece of prose with enough words."].join("\n");
    expect(proseBlocks(split).map((b) => b.lines)).toEqual([1, 1]);
    expect(hasCommentary(split)).toBe(false);
  });
});

describe("checks that look across tabs and accept a plain questions heading", () => {
  const e6 = EVALS.find((e) => e.id === "e6")!;
  it("count charts and table rows over every tab of a tabbed page", () => {
    const tabbed = probe({ tabs: 3, tabTexts: ["Overview", "Performance", "Events"], charts: 2, tables: 1, tableRows: 3, chartsAcrossTabs: 5, tableRowsAcrossTabs: 22, text: "Urban Suburban CELL_R1_001", selects: 3 });
    const r = runChecks(e6.buildChecks, tabbed, { fixtures });
    expect(r.find((c) => c.id === "charts")!.pass).toBe(true);
    expect(r.find((c) => c.id === "table")!.pass).toBe(true);
    expect(runChecks(e6.buildChecks, { ...tabbed, chartsAcrossTabs: 2 }, { fixtures }).find((c) => c.id === "charts")!.pass).toBe(false);
    expect(runChecks(e6.buildChecks, { ...tabbed, chartsAcrossTabs: undefined, tableRowsAcrossTabs: undefined }, { fixtures }).find((c) => c.id === "charts")!.pass).toBe(false);
  });
  it("accept a section headed Questions as the FAQ the brief asked for", () => {
    const e3 = EVALS.find((e) => e.id === "e3")!;
    const faq = (text: string) => runChecks(e3.editChecks, probe({ text }), { fixtures }).find((c) => c.id === "faq")!.pass;
    expect(faq("Questions\nHow do I earn points?")).toBe(true);
    expect(faq("Frequently asked questions")).toBe(true);
    expect(faq("Join today")).toBe(false);
  });
});

describe("the form checks see every step", () => {
  const e2 = EVALS.find((e) => e.id === "e2")!;
  const fixtures = syntheticFixtures();
  const rewardNames = (fixtures.rewards?.rows ?? []).slice(0, 3).map((r) => String(r.name));
  const first: Probe = { ...emptyProbe(), text: "Join the program\nFirst name *\nTier: Bronze Silver Gold", textInputs: 4, requiredInputs: 2, buttonTexts: ["Review my answers"] };
  const byId = (p: Probe) => Object.fromEntries(runChecks(e2.buildChecks, p, { fixtures }).map((c) => [c.id, c.pass]));
  it("fail rewards and confirm when they are only on later steps the checks cannot see", () => {
    expect(byId(first)).toMatchObject({ rewards: false, confirm: false });
  });
  it("pass them when the later steps show them", () => {
    const stepped = { ...first, steps: [{ text: `Redeem a reward\n${rewardNames.join("\n")}`, buttonTexts: ["Back", "Next"], optionTexts: [] }, { text: "Review your details", buttonTexts: ["Back", "Confirm and join"], optionTexts: [] }] };
    expect(byId(stepped)).toMatchObject({ rewards: true, confirm: true, review: true });
  });
  it("do not count a Next or Continue button as the confirm button", () => {
    expect(byId({ ...first, buttonTexts: ["Next", "Continue"] }).confirm).toBe(false);
  });
});
