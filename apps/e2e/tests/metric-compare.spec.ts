import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";

// A Metric with a named earlier period, drawn by the page script (packages/page) from a plain HTML file. Needs `pnpm build`.
const root = join(import.meta.dirname, "..", "..", "..");
const dist = join(root, "packages", "page", "dist");
const echarts = join(root, "node_modules", ".pnpm", "echarts@6.1.0", "node_modules", "echarts", "dist", "echarts.min.js");

const tables = { now: [{ v: 212 }, { v: 4 }], before: [{ v: 153 }, { v: 3 }], big: [{ v: 55_000_000 }], bigBefore: [{ v: 39_200_000 }] };
const metric = (id: string, label: string, over: string, against?: string, current?: string) => ({
  id, component: "Metric", sourceId: "page", sql: `SELECT * FROM ${over}`, column: "v", aggregate: "sum", label, ...(over.startsWith("big") ? { format: "currency" } : {}),
  ...(against ? { compare: { sql: `SELECT * FROM ${against}`, label: "last year", ...(current ? { current } : {}), better: "up" } } : {}),
});

async function open(page: Page, components: unknown[], theme: Record<string, unknown>, width: number) {
  const doc = { id: "p", title: "P", a2ui: "1.0", catalogId: "urn:surfaces:catalog:analytics:v1", theme, components, data: { tables } };
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="file://${join(dist, "surfaces-page.css")}"><style>body{margin:0}</style></head>
<body><div id="app"></div><script src="file://${echarts}"></script><script src="file://${join(dist, "surfaces-page.js")}"></script>
<script>surfaces.mountPage(document.getElementById("app"), ${JSON.stringify(doc)}, { fonts: false });</script></body></html>`;
  const file = join(mkdtempSync(join(tmpdir(), "sf-metric-")), "page.html");
  writeFileSync(file, html);
  await page.setViewportSize({ width, height: 700 });
  await page.goto(`file://${file}`);
  await expect(page.locator(".sf-metric-figure, .sf-metric-change").first()).toBeAttached();
}

const boxes = (page: Page, selector: string) => page.locator(selector).evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, shown: r.width > 0 }; }));

test("the number, its move and the earlier figure sit on one line, the move right after the number", async ({ page }) => {
  await open(page, [{ id: "root", component: "Row", children: ["a", "b"] }, metric("a", "Orders", "now", "before", "This year"), metric("b", "Value", "big", "bigBefore", "This year")], { preset: "Ink" }, 800);
  const [value, change, then] = await Promise.all(["#app .sf-a2-stat-value", "#app .sf-metric-periods > .sf-metric-change", "#app .sf-metric-figure"].map((s) => boxes(page, s)));
  for (const i of [0, 1]) {
    // One baseline: the bottoms of the three differ by less than a line's depth of their own sizes.
    expect(Math.abs(value![i]!.bottom - then![i]!.bottom)).toBeLessThan(8);
    expect(Math.abs(value![i]!.bottom - change![i]!.bottom)).toBeLessThan(10);
    // The move follows the number (one gap), and the earlier figure ends the row.
    expect(change![i]!.left - value![i]!.right).toBeGreaterThanOrEqual(0);
    expect(change![i]!.left - value![i]!.right).toBeLessThan(80);
    expect(then![i]!.left).toBeGreaterThanOrEqual(change![i]!.right);
  }
  // The card holds no second copy of the figure for a reader: the narrow line is out of sight.
  expect((await boxes(page, ".sf-metric-line"))[0]!.shown).toBe(false);
});

test("a narrow card falls back to the number with its one change line", async ({ page }) => {
  await open(page, [{ id: "root", component: "Row", children: ["a", "b", "c", "d"] }, ...["a", "b", "c", "d"].map((id) => metric(id, id, "now", "before"))], { preset: "Ink" }, 640);
  expect((await boxes(page, ".sf-metric-then"))[0]!.shown).toBe(false);
  await expect(page.locator(".sf-metric-line").first()).toBeVisible();
  await expect(page.locator(".sf-metric-line").first()).toContainText("from 156 last year");
});

test("a Metric beside the one that shows its earlier period keeps the change line", async ({ page }) => {
  await open(page, [{ id: "root", component: "Row", children: ["a", "b"] }, metric("a", "This year", "now", "before"), metric("b", "Last year", "before")], { preset: "Ink" }, 900);
  await expect(page.locator(".sf-metric-change")).toBeVisible();
  await expect(page.locator("[data-beside]")).toHaveCount(0);
  await expect(page.locator(".sf-metric-change")).toContainText("from 156 last year");
});

test("in an editorial column the Metrics are the rows of one table, their figures in the same columns", async ({ page }) => {
  await open(page, [{ id: "root", component: "Column", gap: 2, children: ["a", "b", "c"] }, metric("a", "Orders", "now", "before", "This year"), metric("b", "Value", "big", "bigBefore", "This year"), metric("c", "Backlog", "now", "before", "This year")], { preset: "Sand", scale: "bold", layout: "editorial" }, 1200);
  const then = await boxes(page, "#app .sf-metric-figure");
  const change = await boxes(page, "#app .sf-metric-periods > .sf-metric-change");
  expect(new Set(then.map((b) => Math.round(b.left))).size).toBe(1);
  expect(new Set(change.map((b) => Math.round(b.left))).size).toBe(1);
  // The name is at the start of the line with its figures close beside it, a rule between rows and no gap.
  const rows = await boxes(page, "#app .sf-a2-stat");
  expect(Math.abs(rows[0]!.bottom - rows[1]!.top)).toBeLessThan(1);
  const label = (await boxes(page, "#app .sf-a2-stat-label"))[0]!;
  expect(label.left).toBeLessThan(then[0]!.left);
  expect((await boxes(page, "#app .sf-a2-stat-value"))[0]!.left - label.right).toBeLessThan(180);
});
