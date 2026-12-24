import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { presets, themeCss } from "@surfaces-ui/tokens";

// Parts of a page the page script draws from a plain HTML file: a Metric in a narrow editorial card, filters side by side,
// the label of a field beside a select, a status column and a chart that cannot be drawn. Needs `pnpm build`.
const root = join(import.meta.dirname, "..", "..", "..");
const dist = join(root, "packages", "page", "dist");
const echarts = join(root, "node_modules", ".pnpm", "echarts@6.1.0", "node_modules", "echarts", "dist", "echarts.min.js");

const wide = Array.from({ length: 6 }, (_, i) => ({ program: `LEAP-${i}`, lines_due: 40 + i, days_of_delay: 900 + i, share_of_lines: 0.2, delay_per_line: 12.5, value_due: 1000 * (i + 1), status: i % 2 ? "Over target" : "Within target" }));

const tables = {
  wide,
  now: [{ v: 212 }, { v: 4 }],
  before: [{ v: 153 }, { v: 3 }],
  parts: [
    { part: "A-1", criticality: "Flight-critical", status: "Delayed" },
    { part: "B-2", criticality: "Mission-essential", status: "At risk" },
    { part: "C-3", criticality: "Standard", status: "Delayed" },
  ],
};

async function open(page: Page, components: unknown[], theme: Record<string, unknown>, width: number, mount = "") {
  const doc = { id: "p", title: "P", a2ui: "1.0", catalogId: "urn:surfaces:catalog:analytics:v1", theme, components, data: { tables, filters: [], crit: { "flight-critical": { label: "Flight-critical" }, "mission-essential": { label: "Mission-essential" }, standard: { label: "Standard" } }, stat: { Delayed: { label: "Delayed" }, "At risk": { label: "At risk" } } } };
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="file://${join(dist, "surfaces-page.css")}"><style>body{margin:0}</style></head>
<body><div id="app"></div><script src="file://${echarts}"></script><script src="file://${join(dist, "surfaces-page.js")}"></script>
<script>surfaces.mountPage(document.getElementById("app"), ${JSON.stringify(doc)}, { fonts: false${mount} });</script></body></html>`;
  const file = join(mkdtempSync(join(tmpdir(), "sf-polish-")), "page.html");
  writeFileSync(file, html);
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`file://${file}`);
}

const box = (page: Page, selector: string, index = 0) => page.locator(selector).nth(index).evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; });

const metric = (id: string) => ({ id, component: "Metric", sourceId: "page", sql: "SELECT * FROM now", column: "v", aggregate: "sum", label: id, compare: { sql: "SELECT * FROM before", label: "H1 2025", current: "H1 2026", better: "up" } });

test("an editorial Metric too narrow for the earlier figure keeps its period and number at the card's start", async ({ page }) => {
  await open(page, [{ id: "root", component: "Row", children: ["a", "b", "c", "d"] }, ...["a", "b", "c", "d"].map(metric)], { preset: "Ink", layout: "editorial" }, 560);
  await expect(page.locator(".sf-metric-line").first()).toBeVisible();
  for (let i = 0; i < 4; i++) {
    const card = await box(page, ".sf-a2-stat", i);
    const label = await box(page, ".sf-a2-stat-label", i);
    for (const selector of [".sf-metric-now > .sf-metric-period", ".sf-a2-stat-value"]) {
      const part = await box(page, selector, i);
      expect(part.left).toBeGreaterThanOrEqual(card.left - 0.5);
      expect(Math.abs(part.left - label.left)).toBeLessThan(1);
    }
  }
  // The cards share one width and their numbers one line.
  const widths = await Promise.all([0, 1, 2, 3].map((i) => box(page, ".sf-a2-stat", i)));
  expect(Math.max(...widths.map((w) => w.width)) - Math.min(...widths.map((w) => w.width))).toBeLessThan(1);
  const tops = await Promise.all([0, 1, 2, 3].map((i) => box(page, ".sf-a2-stat-value", i)));
  // Two by two at this width: the numbers of one row share a line.
  expect(Math.abs(tops[0]!.top - tops[1]!.top)).toBeLessThan(1);
  expect(Math.abs(tops[2]!.top - tops[3]!.top)).toBeLessThan(1);
});

test("four editorial Metrics with an earlier figure stack in a page with room, each wide enough for the full form", async ({ page }) => {
  await open(page, [{ id: "root", component: "Row", children: ["a", "b", "c", "d"] }, ...["a", "b", "c", "d"].map(metric)], { preset: "Ink", layout: "editorial" }, 800);
  await expect(page.locator(".sf-metric-periods").first()).toBeVisible();
  const [a, b] = (await Promise.all([0, 1].map((i) => box(page, ".sf-a2-stat", i)))) as [Awaited<ReturnType<typeof box>>, Awaited<ReturnType<typeof box>>];
  expect(b.top).toBeGreaterThan(a.bottom - 1);
  expect(Math.abs(a.width - b.width)).toBeLessThan(1);
});

test("an editorial Metric wide enough for the earlier figure keeps its name, number, move and earlier figure together", async ({ page }) => {
  await open(page, [{ id: "root", component: "Row", children: ["a"] }, metric("a")], { preset: "Ink", layout: "editorial" }, 1100);
  const value = await box(page, ".sf-a2-stat-value");
  const change = await box(page, ".sf-metric-periods > .sf-metric-change");
  const then = await box(page, ".sf-metric-figure");
  expect(change.left - value.right).toBeLessThan(80);
  expect(then.left - change.right).toBeLessThan(80);
});

const segmented = (id: string, column: string, values: string) => ({ id, component: "FilterSelect", label: id, column, filters: { "@path": "/filters" }, values: { "@path": values }, display: "segmented" });

for (const width of [1280, 760, 420]) {
  test(`filters in a Row never overlap or cut a segmented control at ${width}px`, async ({ page }) => {
    await open(
      page,
      [
        { id: "root", component: "Row", widths: [3, 2, 3, 2], children: ["q", "Criticality", "Status"], gap: 3 },
        { id: "q", component: "FilterSearch", label: "Search", column: "part", filters: { "@path": "/filters" } },
        segmented("Criticality", "criticality", "/crit"),
        segmented("Status", "status", "/stat"),
      ].map((c) => (c.id === "root" ? { ...c, widths: [3, 3, 2] } : c)),
      { preset: "Ink" },
      width,
    );
    await expect(page.locator(".sf-segmented-control").first()).toBeVisible();
    const controls = await page.locator(".sf-segmented-control").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, clipped: el.scrollWidth > el.clientWidth + 1 }; }));
    expect(controls).toHaveLength(2);
    for (const c of controls) {
      expect(c.clipped).toBe(false);
      expect(c.right).toBeLessThanOrEqual(width + 0.5);
    }
    const [a, b] = controls as [(typeof controls)[0], (typeof controls)[0]];
    const apart = a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
    expect(apart).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("a field beside a select sits right under its label, whatever the select's own height", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Column", children: ["row"] },
      { id: "row", component: "Row", gap: 4, align: "start", children: ["po", "supplier"] },
      { id: "po", component: "TextField", label: "Order number", value: { "@path": "/po" }, help: "Digits only." },
      { id: "supplier", component: "FilterSelect", label: "Supplier", column: "criticality", filters: { "@path": "/filters" }, sourceId: "page", sql: "SELECT * FROM parts", value: { "@path": "/supplier" } },
    ],
    { preset: "Ink" },
    900,
  );
  await expect(page.locator(".sf-fieldbox select")).toBeVisible();
  const label = await box(page, ".sf-form-label");
  const input = await box(page, ".sf-form-field .sf-input");
  const selectLabel = await box(page, ".sf-fieldbox-label");
  const select = await box(page, ".sf-fieldbox select");
  expect(input.top - label.bottom).toBeLessThan(8);
  expect(select.top - selectLabel.bottom).toBeLessThan(8);
  expect(Math.abs(input.top - select.top)).toBeLessThan(2);
});

test("a rule on a text column draws the status as a badge, not a filled cell", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Column", children: ["grid"] },
      { id: "grid", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM parts", rules: [{ column: "status", op: "eq", value: "Delayed", tone: "danger", label: "Delayed" }, { column: "status", op: "eq", value: "At risk", tone: "warning", label: "At risk" }] },
    ],
    { preset: "Ink" },
    900,
  );
  const badge = page.locator(".sf-grid-cell .sf-status", { hasText: "Delayed" }).first();
  await expect(badge).toBeVisible();
  await expect(badge).toHaveAttribute("data-tone", "danger");
  await expect(page.locator(".sf-grid-cell[data-tone]")).toHaveCount(0);
  await expect(page.locator(".sf-grid-legend")).toHaveCount(0);
});

test("a chart that cannot be drawn is one quiet line, not a red monospace line in a tall hole", async ({ page }) => {
  await open(page, [{ id: "root", component: "Column", children: ["c"] }, { id: "c", component: "Chart", sourceId: "page", sql: "SELECT * FROM missing", type: "bar", x: "part", y: [{ column: "v", aggregate: "sum" }], height: 300 }], { preset: "Ink" }, 800);
  const line = page.locator(".sf-chart-message[role='alert']");
  await expect(line).toBeVisible();
  const style = await line.evaluate((el) => { const s = getComputedStyle(el); return { family: s.fontFamily, color: s.color, height: el.getBoundingClientRect().height, muted: getComputedStyle(document.body).getPropertyValue("--sf-color-muted") }; });
  expect(style.family).not.toMatch(/mono|courier/i);
  expect(style.height).toBeLessThan(100);
  expect(style.color).not.toMatch(/^rgb\((2\d\d|1[5-9]\d), \d{1,2}, \d{1,2}\)$/);
});

const field = (id: string, extra: Record<string, unknown> = {}) => ({ id, component: "TextField", label: id, value: { "@path": `/${id}` }, ...extra });

test("a page of inputs is a raised card of a form's measure, its stacked fields share one width, and each required field is marked", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Column", children: ["lead", "po", "name", "go", "go-label"] },
      { id: "lead", component: "Text", variant: "body", text: "Tell us who is asking." },
      field("po", { maxLength: 12 }),
      field("name"),
      { id: "go", component: "Button", child: "go-label", requires: ["po", "name"], action: { event: { name: "go" } } },
      { id: "go-label", component: "Text", text: "Go" },
    ],
    { preset: "Ink", layout: "editorial" },
    1400,
    ", ground: true",
  );
  const surface = await box(page, ".sf-surface");
  expect(surface.width).toBeLessThanOrEqual(40 * 16 + 1);
  const po = await box(page, ".sf-a2-field .sf-form-field", 0);
  const name = await box(page, ".sf-a2-field .sf-form-field", 1);
  expect(Math.abs(po.width - name.width)).toBeLessThan(1);
  const card = await page.locator(".sf-surface").evaluate((el) => { const s = getComputedStyle(el); const ground = getComputedStyle(el.closest(".sf-scope")!); return { edge: s.borderLeftWidth, top3: s.borderTopWidth, fill: s.backgroundColor, ground: ground.backgroundColor, top: el.getBoundingClientRect().top }; });
  expect(card.edge).toBe("1px");
  expect(card.top3).toBe("3px");
  expect(card.fill).not.toBe(card.ground);
  expect(card.top).toBeGreaterThan(40);
  await expect(page.getByText("(required)")).toHaveCount(2);
  await expect(page.getByText(/all fields are required/i)).toHaveCount(0);
});

const steps = ["Order and part", "Reason for the delay", "Review and submit"];

test("the steps of a form are at most two lines each, never clipped, at the width of the card", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Column", children: ["flow", "po", "name"] },
      { id: "flow", component: "StepFlow", label: "Progress", steps: steps.map((title, i) => ({ id: `s${i}`, title, status: i ? "pending" : "current" })) },
      field("po"),
      field("name"),
    ],
    { preset: "Ink" },
    700,
    ", ground: true",
  );
  await expect(page.locator(".sf-flow-title").first()).toBeVisible();
  const titles = await page.locator(".sf-flow-title").evaluateAll((els) => els.map((el) => ({ clipped: el.scrollHeight > el.clientHeight + 1, lines: el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).fontSize) })));
  for (const t of titles) {
    expect(t.clipped).toBe(false);
    expect(t.lines).toBeLessThan(2.6);
  }
});

test("long step names wrap to two lines at their words instead of ending in an ellipsis", async ({ page }) => {
  const long = ["Order, supplier and part", "Why the line is running late", "Review and submit the request"];
  await open(
    page,
    [
      { id: "root", component: "Column", children: ["flow", "po"] },
      { id: "flow", component: "StepFlow", label: "Progress", steps: long.map((title, i) => ({ id: `s${i}`, title, status: i ? "pending" : "current" })) },
      field("po"),
    ],
    { preset: "Ink" },
    700,
    ", ground: true",
  );
  const titles = await page.locator(".sf-flow-title").evaluateAll((els) => els.map((el) => ({ clipped: el.scrollHeight > el.clientHeight + 1, lines: el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight) })));
  expect(titles).toHaveLength(3);
  for (const t of titles) {
    expect(t.clipped).toBe(false);
    expect(t.lines).toBeLessThanOrEqual(2.05);
  }
});

test("page tabs are a strip of body-size words over a full-width rule, the open one marked by an accent line", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Tabs", tabs: [{ title: "Overview", child: "t1" }, { title: "Suppliers", child: "t2" }] },
      { id: "t1", component: "Text", text: "One" },
      { id: "t2", component: "Text", text: "Two" },
    ],
    { preset: "Ink" },
    900,
  );
  const list = await box(page, ".sf-a2-tablist");
  const parent = await box(page, ".sf-a2-tabs");
  expect(Math.abs(list.width - parent.width)).toBeLessThan(1);
  const chosen = await page.locator(".sf-a2-tablist .sf-segment[data-checked]").evaluate((el) => { const s = getComputedStyle(el); return { line: s.borderBottomWidth, colour: s.borderBottomColor, size: Number.parseFloat(s.fontSize), accent: getComputedStyle(document.body).getPropertyValue("--sf-color-accent") }; });
  expect(chosen.line).toBe("3px");
  expect(chosen.size).toBeGreaterThanOrEqual(15);
  const shut = await page.locator(".sf-a2-tablist .sf-segment:not([data-checked])").first().evaluate((el) => getComputedStyle(el).borderBottomColor);
  expect(shut).not.toBe(chosen.colour);
  await page.getByRole("tab", { name: "Suppliers" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Two")).toBeVisible();
});

test("filters in a row are as wide as what they hold, on one height", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Row", children: ["q", "crit", "status"] },
      { id: "q", component: "FilterSearch", label: "Search", column: "part", filters: { "@path": "/filters" } },
      { id: "crit", component: "FilterSelect", label: "Criticality", column: "criticality", filters: { "@path": "/filters" }, values: { "@path": "/crit" } },
      segmented("status", "status", "/stat"),
    ],
    { preset: "Ink" },
    1400,
  );
  await expect(page.locator(".sf-fieldbox select")).toBeVisible();
  const search = await box(page, ".sf-filter-search");
  const select = await box(page, ".sf-fieldbox select");
  expect(search.width).toBeLessThanOrEqual(24 * 16 + 1);
  expect(select.width).toBeLessThanOrEqual(20 * 16 + 1);
  expect(select.width).toBeGreaterThanOrEqual(10 * 16 - 1);
  const input = await box(page, ".sf-filter-search .sf-input");
  const bar = await box(page, ".sf-segmented-control");
  expect(Math.abs(input.bottom - select.bottom)).toBeLessThan(1);
  expect(Math.abs(bar.bottom - select.bottom)).toBeLessThan(1);
  expect(Math.abs((bar.bottom - bar.top) - (select.bottom - select.top))).toBeLessThan(1);
});

test("a paragraph and a caption are set with leading, in a host that sets none", async ({ page }) => {
  await open(page, [{ id: "root", component: "Column", children: ["p", "c", "b"] }, { id: "p", component: "Text", variant: "body", text: "A paragraph of plain words that runs to a second line when the column is narrow enough to need one, so its leading shows." }, { id: "c", component: "Text", variant: "caption", text: "A caption that also wraps to a second line when there is not room for all of its words in one." }, { id: "b", component: "Button", child: "bl", action: { event: { name: "go" } } }, { id: "bl", component: "Text", text: "Go" }], {}, 360);
  const ratio = (selector: string) => page.locator(selector).first().evaluate((el) => { const s = getComputedStyle(el); return Number.parseFloat(s.lineHeight) / Number.parseFloat(s.fontSize); });
  expect(await ratio('.sf-a2-text[data-variant="body"]')).toBeGreaterThanOrEqual(1.3);
  expect(await ratio('.sf-a2-text[data-variant="caption"]')).toBeGreaterThanOrEqual(1.3);
});

const grid = {
  id: "g",
  component: "DataGrid",
  sourceId: "page",
  sql: "SELECT * FROM wide",
  columns: { labels: { program: "Engine program", lines_due: "Lines due, first half", days_of_delay: "Days of delay, first half", share_of_lines: "Share of all lines", delay_per_line: "Days of delay per line", value_due: "Value of lines due", status: "Against the target" } },
  formats: { value_due: "currency", status: "badge", share_of_lines: "percent" },
};

test("an editorial table keeps the measure's edges with the title, and its headings break onto two lines", async ({ page }) => {
  await open(page, [{ id: "root", component: "Column", children: ["h", "g"] }, { id: "h", component: "Text", variant: "h2", text: "Programs" }, grid], { preset: "Ink", layout: "editorial" }, 1440, ", ground: true");
  const table = page.locator(".sf-grid").first();
  await expect(table.locator(".sf-grid-cell").first()).toBeVisible();
  const surface = await box(page, ".sf-surface");
  const head = await box(page, ".sf-a2-text");
  const grown = await box(page, ".sf-grid");
  expect(grown.left).toBeGreaterThanOrEqual(surface.left - 1);
  expect(grown.right).toBeLessThanOrEqual(surface.right + 1);
  expect(Math.abs(grown.left - head.left)).toBeLessThan(1);
  expect(await table.innerText()).not.toMatch(/more columns?/i);
});

// The distance from the end of a name's text to the start of its figure.
const nameToFigure = (page: Page, i: number) =>
  page.locator(".sf-a2-stat-label").nth(i).evaluate((el, n) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const figure = document.querySelectorAll(".sf-a2-stat-value")[n]!.getBoundingClientRect();
    return { gap: figure.left - text.right, sameLine: Math.abs(figure.top - text.top) < 60 };
  }, i);

for (const count of [1, 2, 3, 4, 6, 8]) {
  for (const width of [1440, 900]) {
    test(`${count} editorial figures with an earlier figure read as rows of one table at ${width}px: each name sits next to its number`, async ({ page }) => {
      const ids = Array.from({ length: count }, (_, i) => `m${i}`);
      await open(page, [{ id: "root", component: "Row", children: ids }, ...ids.map((id) => ({ ...metric(id), label: "Order lines due" }))], { preset: "Ink", layout: "editorial" }, width, ", ground: true");
      await expect(page.locator(".sf-metric-beside").first()).toBeVisible();
      const surface = await box(page, ".sf-surface");
      const cards = await Promise.all(ids.map((_, i) => box(page, ".sf-a2-stat", i)));
      for (const [i, card] of cards.entries()) {
        expect(card.left).toBeGreaterThanOrEqual(surface.left - 1);
        expect(card.right).toBeLessThanOrEqual(surface.right + 1);
        if (count > 1) {
          expect(Math.abs(card.left - surface.left)).toBeLessThan(1);
          expect(Math.abs(card.right - surface.right)).toBeLessThan(1);
        }
        if (i) expect(card.top).toBeGreaterThanOrEqual(cards[i - 1]!.bottom - 1);
        // The number follows its name closely, never across the page from it.
        const { gap } = await nameToFigure(page, i);
        expect(gap).toBeLessThan(180);
      }
      // The figures of every line share their columns.
      const lefts = await Promise.all(ids.map((_, i) => box(page, ".sf-a2-stat-value", i)));
      expect(Math.max(...lefts.map((e) => e.left)) - Math.min(...lefts.map((e) => e.left))).toBeLessThan(1);
    });
  }
}

test("a table that does not fit breaks its headings, tightens its cells and drops its text a size, in that order, before it scrolls, and keeps the column it is sorted by in view", async ({ page }) => {
  await open(page, [{ id: "root", component: "Column", children: ["g"] }, { ...grid, sorts: [{ column: "value_due", desc: true }] }], {}, 900, ", ground: true");
  const table = page.locator(".sf-grid").first();
  await expect(table.locator(".sf-grid-cell").first()).toBeVisible();
  const seen: string[] = [];
  for (let width = 1000; width >= 760; width -= 10) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(250);
    const state = await table.evaluate((el) => ({ compact: el.hasAttribute("data-compact"), small: el.hasAttribute("data-small"), tall: el.hasAttribute("data-tall-head"), more: /more columns?/.test(el.textContent ?? "") }));
    // Smaller text only comes with tight cells, and only where it saves a scroll.
    if (state.small) expect(state).toMatchObject({ compact: true, more: false });
    if (state.compact) expect(state.tall).toBe(true);
    seen.push(state.more ? "scrolls" : state.small ? "small" : state.compact ? "tight" : state.tall ? "headings" : "plain");
    // Wherever the columns end, the one it is sorted by is in view.
    const view = await table.locator(".sf-grid-scroll").evaluate((el) => el.getBoundingClientRect().right);
    const sorted = await table.locator('.sf-grid-head[aria-sort="descending"]').evaluate((el) => el.getBoundingClientRect().right);
    expect(sorted).toBeLessThanOrEqual(view + 1);
  }
  const order = ["plain", "headings", "tight", "small", "scrolls"];
  expect(seen.map((step) => order.indexOf(step))).toEqual([...seen.map((step) => order.indexOf(step))].sort((a, b) => a - b));
  // The sweep runs from a table that fits to one that cannot.
  expect(seen).toContain("headings");
  expect(seen).toContain("scrolls");
});

// The site components' markup as they draw it (a Hero whose aside is Figures with `cards`, and ranked Figures), set with the library's own styles.
const siteMarkup = `<div class="sf-surface sf-container"><section class="sf-site-hero" data-align="start" data-aside=""><div class="sf-site-hero-split"><div class="sf-site-hero-text"><h1 class="sf-site-hero-title">Know early</h1><p class="sf-site-lead">Warns before a date slips.</p></div><div class="sf-site-hero-aside"><div class="sf-site-figures" data-cards=""><ul class="sf-site-figures-list" aria-label="Today" data-count="3"><li class="sf-site-figure" style="--sf-chars:7"><span class="sf-site-figure-value">$115.3M</span><span class="sf-site-figure-label">late value</span></li><li class="sf-site-figure" style="--sf-chars:3"><span class="sf-site-figure-value">121</span><span class="sf-site-figure-label">on hold</span></li><li class="sf-site-figure" style="--sf-chars:1"><span class="sf-site-figure-value">6</span><span class="sf-site-figure-label">plants</span></li></ul></div></div></div></section><div class="sf-site-figures" data-display="bars"><ul class="sf-site-figures-list" aria-label="By plant"><li class="sf-site-figure" data-top=""><span class="sf-site-figure-words"><span class="sf-site-figure-label">North</span></span><span class="sf-site-figure-measure"><span class="sf-site-figure-value">40</span><span class="sf-site-figure-track" aria-hidden="true"><span style="inline-size:100%"></span></span></span></li><li class="sf-site-figure"><span class="sf-site-figure-words"><span class="sf-site-figure-label">South</span></span><span class="sf-site-figure-measure"><span class="sf-site-figure-value">25</span><span class="sf-site-figure-track" aria-hidden="true"><span style="inline-size:62.5%"></span></span></span></li></ul></div></div>`;

test("figures beside a hero's words are one panel with a ruled list, never cards in a card, and a ranked bar is a stout one", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const css = readFileSync(join(root, "packages", "components", "dist", "styles.css"), "utf8");
  await page.setContent(`<!doctype html><style>${themeCss(presets[0]!)}</style><style>${css}</style><body style="margin:0">${siteMarkup}</body>`);
  const figure = page.locator(".sf-site-hero-aside .sf-site-figure").first();
  const look = await figure.evaluate((el) => { const s = getComputedStyle(el); return { border: s.borderLeftWidth, fill: s.backgroundColor, radius: s.borderTopLeftRadius }; });
  expect(look).toEqual({ border: "0px", fill: "rgba(0, 0, 0, 0)", radius: "0px" });
  const panel = await box(page, ".sf-site-hero-aside");
  expect(panel.width).toBeGreaterThanOrEqual(20 * 16 - 1);
  // As tall as the words, whatever they are (`hero-composition.spec.ts` holds the whole composition).
  const text = await box(page, ".sf-site-hero-text");
  expect(Math.abs(panel.top - text.top)).toBeLessThan(2);
  expect(panel.bottom).toBeGreaterThanOrEqual(text.bottom - 2);
  const track = await box(page, ".sf-site-figure-track");
  expect(track.bottom - track.top).toBeGreaterThanOrEqual(10);
  expect(track.bottom - track.top).toBeLessThanOrEqual(12.5);
});

test("a page that fills the window keeps a margin of its own that grows with the width, and a landing page has none", async ({ page }) => {
  const parts = [{ id: "root", component: "Column", children: ["t"] }, { id: "t", component: "Text", variant: "h2", text: "Orders" }];
  const margin = () => page.locator(".sf-scope").last().evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingLeft));
  await open(page, parts, { preset: "Ink" }, 390, ", ground: true");
  await expect(page.getByText("Orders")).toBeVisible();
  expect(await margin()).toBe(16);
  await page.setViewportSize({ width: 800, height: 800 });
  expect(await margin()).toBeGreaterThanOrEqual(22);
  expect(await margin()).toBeLessThanOrEqual(26);
  await page.setViewportSize({ width: 1440, height: 800 });
  expect(await margin()).toBeGreaterThanOrEqual(32);
  expect(await margin()).toBeLessThanOrEqual(40);
  // Not doubled by the two regions a themed page has, and not added where the page is not painting the document.
  expect(await page.locator(".sf-scope").evaluateAll((els) => els.filter((el) => Number.parseFloat(getComputedStyle(el).paddingLeft) > 0).length)).toBe(1);
  await open(page, parts, { preset: "Ink", layout: "landing" }, 1440, ", ground: true");
  await expect(page.getByText("Orders")).toBeVisible();
  expect(await margin()).toBe(0);
  await open(page, parts, { preset: "Ink" }, 1440);
  expect(await margin()).toBe(0);
});

test("two figures above a table share the row with it, and a working page's title is not a poster's", async ({ page }) => {
  await open(page, [{ id: "root", component: "Column", children: ["h", "row", "g"] }, { id: "h", component: "Text", variant: "h1", text: "Programs" }, { id: "row", component: "Row", children: ["a", "b"] }, metric("a"), metric("b"), grid], { preset: "Ink", typeScale: "bold" }, 1400, ", ground: true");
  await expect(page.locator(".sf-grid-cell").first()).toBeVisible();
  const tiles = await Promise.all([0, 1].map((i) => box(page, ".sf-a2-stat", i)));
  const table = await box(page, ".sf-grid");
  expect(Math.abs(tiles[0]!.left - table.left)).toBeLessThan(2);
  expect(Math.abs(tiles[1]!.right - table.right)).toBeLessThan(2);
  expect(await page.locator('.sf-a2-text[data-variant="h1"]').evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))).toBeLessThanOrEqual(42);
  expect(await page.locator(".sf-grid-cell").first().evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
});
