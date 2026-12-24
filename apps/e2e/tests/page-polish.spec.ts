import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";

// Parts of a page the page script draws from a plain HTML file: a Metric in a narrow editorial card, filters side by side,
// the label of a field beside a select, a status column and a chart that cannot be drawn. Needs `pnpm build`.
const root = join(import.meta.dirname, "..", "..", "..");
const dist = join(root, "packages", "page", "dist");
const echarts = join(root, "node_modules", ".pnpm", "echarts@6.1.0", "node_modules", "echarts", "dist", "echarts.min.js");

const tables = {
  now: [{ v: 212 }, { v: 4 }],
  before: [{ v: 153 }, { v: 3 }],
  parts: [
    { part: "A-1", criticality: "Flight-critical", status: "Delayed" },
    { part: "B-2", criticality: "Mission-essential", status: "At risk" },
    { part: "C-3", criticality: "Standard", status: "Delayed" },
  ],
};

async function open(page: Page, components: unknown[], theme: Record<string, unknown>, width: number) {
  const doc = { id: "p", title: "P", a2ui: "1.0", catalogId: "urn:surfaces:catalog:analytics:v1", theme, components, data: { tables, filters: [], crit: { "flight-critical": { label: "Flight-critical" }, "mission-essential": { label: "Mission-essential" }, standard: { label: "Standard" } }, stat: { Delayed: { label: "Delayed" }, "At risk": { label: "At risk" } } } };
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="file://${join(dist, "surfaces-page.css")}"><style>body{margin:0}</style></head>
<body><div id="app"></div><script src="file://${echarts}"></script><script src="file://${join(dist, "surfaces-page.js")}"></script>
<script>surfaces.mountPage(document.getElementById("app"), ${JSON.stringify(doc)}, { fonts: false });</script></body></html>`;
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

test("four editorial Metrics with an earlier figure make two by two, each card wide enough for the full form, where four would not fit", async ({ page }) => {
  await open(page, [{ id: "root", component: "Row", children: ["a", "b", "c", "d"] }, ...["a", "b", "c", "d"].map(metric)], { preset: "Ink", layout: "editorial" }, 800);
  await expect(page.locator(".sf-metric-periods").first()).toBeVisible();
  const [a, b, c] = (await Promise.all([0, 1, 2].map((i) => box(page, ".sf-a2-stat", i)))) as [Awaited<ReturnType<typeof box>>, Awaited<ReturnType<typeof box>>, Awaited<ReturnType<typeof box>>];
  expect(Math.abs(a.top - b.top)).toBeLessThan(1);
  expect(c.top).toBeGreaterThan(a.bottom - 1);
});

test("an editorial Metric wide enough for the earlier figure sets the move beside the number and the figure at the end", async ({ page }) => {
  await open(page, [{ id: "root", component: "Row", children: ["a"] }, metric("a")], { preset: "Ink", layout: "editorial" }, 900);
  const value = await box(page, ".sf-a2-stat-value");
  const change = await box(page, ".sf-metric-periods > .sf-metric-change");
  const then = await box(page, ".sf-metric-figure");
  const card = await box(page, ".sf-a2-stat");
  expect(change.left - value.right).toBeLessThan(40);
  expect(then.right).toBeGreaterThan(card.right - 4);
  expect(then.left - change.right).toBeLessThan(140);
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

test("a page of inputs is a card of a form's measure in an editorial layout, with fields no wider than their answers, and says required once", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Column", children: ["lead", "po", "name", "go", "go-label"] },
      { id: "lead", component: "Text", variant: "body", text: "Fields are all required." },
      field("po", { maxLength: 12 }),
      field("name"),
      { id: "go", component: "Button", child: "go-label", requires: ["po", "name"], action: { event: { name: "go" } } },
      { id: "go-label", component: "Text", text: "Go" },
    ],
    { preset: "Ink", layout: "editorial" },
    1400,
  );
  const surface = await box(page, ".sf-surface");
  expect(surface.width).toBeLessThanOrEqual(42 * 16 + 1);
  const po = await box(page, ".sf-a2-field .sf-form-field", 0);
  const name = await box(page, ".sf-a2-field .sf-form-field", 1);
  expect(po.width).toBeLessThanOrEqual(14 * 16 + 1);
  expect(name.width).toBeLessThanOrEqual(28 * 16 + 1);
  await expect(page.getByText("(required)").first()).toBeHidden();
});

test("a paragraph and a caption are set with leading, in a host that sets none", async ({ page }) => {
  await open(page, [{ id: "root", component: "Column", children: ["p", "c", "b"] }, { id: "p", component: "Text", variant: "body", text: "A paragraph of plain words that runs to a second line when the column is narrow enough to need one, so its leading shows." }, { id: "c", component: "Text", variant: "caption", text: "A caption that also wraps to a second line when there is not room for all of its words in one." }, { id: "b", component: "Button", child: "bl", action: { event: { name: "go" } } }, { id: "bl", component: "Text", text: "Go" }], {}, 360);
  const ratio = (selector: string) => page.locator(selector).first().evaluate((el) => { const s = getComputedStyle(el); return Number.parseFloat(s.lineHeight) / Number.parseFloat(s.fontSize); });
  expect(await ratio('.sf-a2-text[data-variant="body"]')).toBeGreaterThanOrEqual(1.3);
  expect(await ratio('.sf-a2-text[data-variant="caption"]')).toBeGreaterThanOrEqual(1.3);
});
