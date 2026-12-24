import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";

// A page of figures and charts that names no structure of its own, drawn by the page script from a plain HTML file:
// the title block, the band of figures, the order of size among charts, and the bar of controls. Needs `pnpm build`.
const root = join(import.meta.dirname, "..", "..", "..");
const dist = join(root, "packages", "page", "dist");
const echarts = join(root, "node_modules", ".pnpm", "echarts@6.1.0", "node_modules", "echarts", "dist", "echarts.min.js");

const months = Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, "0")}`, days: 400 + ((i * 97) % 500), plant: i % 2 ? "North" : "South" }));

const chart = (id: string, title: string) => ({ id, component: "Chart", sourceId: "page", sql: "SELECT * FROM months", type: "bar", x: "month", y: [{ column: "days", aggregate: "sum" }], title, height: 240 });
const figure = (id: string, label: string) => ({ id, component: "Metric", sourceId: "page", sql: "SELECT * FROM months", column: "days", aggregate: "sum", label });

function dashboard(charts: number) {
  const ids = Array.from({ length: charts }, (_, i) => `c${i}`);
  return [
    { id: "root", component: "Column", gap: 6, children: ["title", "lead", "controls", "figures", "head", "grid"] },
    { id: "title", component: "Text", variant: "h2", text: "Which parts are holding up our work orders?" },
    { id: "lead", component: "Text", variant: "body", text: "Work-order figures follow the plant you choose. Delay data runs to September 2026." },
    { id: "controls", component: "Row", gap: 4, children: ["plant", "program"] },
    { id: "plant", component: "FilterSelect", label: "Plant", column: "plant", filters: { "@path": "/filters" }, sourceId: "page", sql: "SELECT * FROM months" },
    { id: "program", component: "FilterSelect", label: "Program", column: "plant", filters: { "@path": "/filters" }, sourceId: "page", sql: "SELECT * FROM months" },
    { id: "figures", component: "Grid", columns: 4, gap: 4, children: ["f0", "f1", "f2", "f3"] },
    figure("f0", "Work orders on hold"),
    figure("f1", "Parts blocking"),
    figure("f2", "Lines running late"),
    figure("f3", "Days of delay"),
    { id: "head", component: "Text", variant: "h3", text: "Where deliveries are slipping" },
    { id: "grid", component: "Grid", columns: 2, gap: 4, align: "start", children: ids },
    ...ids.map((id, i) => chart(id, `Chart ${i + 1}`)),
  ];
}

async function open(page: Page, components: unknown[], width = 1440) {
  const doc = { id: "p", title: "P", a2ui: "1.0", catalogId: "urn:surfaces:catalog:analytics:v1", theme: { preset: "Ink" }, components, data: { tables: { months }, filters: [] } };
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="file://${join(dist, "surfaces-page.css")}"><style>body{margin:0}</style></head>
<body><div id="app"></div><script src="file://${echarts}"></script><script src="file://${join(dist, "surfaces-page.js")}"></script>
<script>surfaces.mountPage(document.getElementById("app"), ${JSON.stringify(doc)}, { fonts: false });</script></body></html>`;
  const file = join(mkdtempSync(join(tmpdir(), "sf-dash-")), "page.html");
  writeFileSync(file, html);
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`file://${file}`);
  await expect(page.locator(".sf-chart").first()).toBeVisible();
  await expect(page.locator(".sf-a2-stat-value").first()).toHaveText(/\d/);
}

const boxes = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, bottom: r.bottom, right: r.right }; }));

test.describe("a dashboard's default hierarchy", () => {
  test("the title leads, the figures are one band with the first leading, and the controls are a short bar", async ({ page }) => {
    await open(page, dashboard(4));
    const size = (selector: string) => page.locator(selector).first().evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(await size(".sf-a2-text[data-variant='h2']")).toBeGreaterThan(await size(".sf-a2-text[data-variant='h3']"));
    expect(await size(".sf-a2-text[data-variant='h3']")).toBeGreaterThan(await size(".sf-a2-text[data-variant='body']"));

    // One band: the figures share a row and a surface, and none has a box of its own.
    const stats = await boxes(page, ".sf-a2-stat");
    expect(stats).toHaveLength(4);
    expect(new Set(stats.map((s) => Math.round(s.top))).size).toBe(1);
    const band = await page.locator(".sf-a2-grid").first().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(band).not.toBe("rgba(0, 0, 0, 0)");
    const own = await page.locator(".sf-a2-stat").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
    expect(new Set(own)).toEqual(new Set(["rgba(0, 0, 0, 0)"]));
    // The first figure leads with a larger number.
    const values = await page.locator(".sf-a2-stat-value").evaluateAll((els) => els.map((el) => Number.parseFloat(getComputedStyle(el).fontSize)));
    expect(values[0]!).toBeGreaterThan(values[1]!);
    expect(values[1]).toBe(values[2]);

    // The controls are a bar, not a panel.
    const bar = (await boxes(page, ".sf-a2-row"))[0]!;
    expect(bar.height).toBeLessThan(96);

    // The first chart begins within the first screen.
    const first = (await boxes(page, ".sf-chart"))[0]!;
    expect(first.top).toBeLessThan(900);
  });

  test("a lead chart is larger than the supporting ones, and an orphan fills its row", async ({ page }) => {
    await open(page, dashboard(3));
    const three = await boxes(page, ".sf-a2-grid:last-of-type > .sf-chart");
    expect(three).toHaveLength(3);
    // Three in two columns: the first across the top, the others share the row, as tall as each other.
    expect(three[0]!.width).toBeGreaterThan(three[1]!.width * 1.8);
    expect(Math.abs(three[1]!.width - three[2]!.width)).toBeLessThan(1);
    expect(Math.abs(three[1]!.height - three[2]!.height)).toBeLessThan(1);
    expect(three[0]!.top).toBeLessThan(three[1]!.top);

    await open(page, dashboard(5));
    const five = await boxes(page, ".sf-a2-grid:last-of-type > .sf-chart");
    expect(five).toHaveLength(5);
    expect(Math.abs(five[4]!.width - (five[1]!.right - five[0]!.left))).toBeLessThan(1);
    expect(Math.abs(five[0]!.height - five[1]!.height)).toBeLessThan(1);
  });

  test("a section heading has more room above it than the gap between cards", async ({ page }) => {
    await open(page, dashboard(4));
    const [figures] = await boxes(page, ".sf-a2-grid");
    const [heading] = await boxes(page, ".sf-a2-text[data-variant='h3']");
    const [firstChart] = await boxes(page, ".sf-chart");
    expect(heading!.top - figures!.bottom).toBeGreaterThan(firstChart!.top - heading!.bottom);
    await expect(page.locator(".sf-a2-text[data-variant='h3']")).toHaveCSS("border-top-style", "solid");
  });
});
