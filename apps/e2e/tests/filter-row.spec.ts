import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";

// A row of mixed controls (a select, a search box, a date range, a segmented choice, a tick box, a button) and a strip of
// tabs, drawn by the page script from a plain HTML file. Needs `pnpm build`.
const root = join(import.meta.dirname, "..", "..", "..");
const dist = join(root, "packages", "page", "dist");
const echarts = join(root, "node_modules", ".pnpm", "echarts@6.1.0", "node_modules", "echarts", "dist", "echarts.min.js");

const tables = { parts: [{ part: "A-1", criticality: "Flight-critical", status: "Delayed", due: "2026-01-02" }, { part: "B-2", criticality: "Standard", status: "At risk", due: "2026-02-03" }] };

async function open(page: Page, components: unknown[], theme: Record<string, unknown>, width: number) {
  const doc = { id: "p", title: "P", a2ui: "1.0", catalogId: "urn:surfaces:catalog:analytics:v1", theme, components, data: { tables, filters: [], stat: { Delayed: { label: "Delayed" }, "At risk": { label: "At risk" } } } };
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="file://${join(dist, "surfaces-page.css")}"><style>body{margin:0}</style></head>
<body><div id="app"></div><script src="file://${echarts}"></script><script src="file://${join(dist, "surfaces-page.js")}"></script>
<script>surfaces.mountPage(document.getElementById("app"), ${JSON.stringify(doc)}, { fonts: false });</script></body></html>`;
  const file = join(mkdtempSync(join(tmpdir(), "sf-filters-")), "page.html");
  writeFileSync(file, html);
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`file://${file}`);
}

const mixed = [
  { id: "root", component: "Column", children: ["row"] },
  { id: "row", component: "Row", gap: 3, children: ["q", "crit", "dates", "stat", "late", "go"] },
  { id: "q", component: "FilterSearch", label: "Search", column: "part", filters: { "@path": "/filters" } },
  { id: "crit", component: "FilterSelect", label: "Criticality", column: "criticality", sourceId: "page", sql: "SELECT * FROM parts", filters: { "@path": "/filters" }, value: { "@path": "/crit" } },
  { id: "dates", component: "DateRangePicker", label: "Due date", column: "due", filters: { "@path": "/filters" } },
  { id: "stat", component: "FilterSelect", label: "A status with a long name that wraps", column: "status", filters: { "@path": "/filters" }, values: { "@path": "/stat" }, display: "segmented" },
  { id: "late", component: "CheckBox", label: "Late only", value: { "@path": "/late" } },
  { id: "go", component: "Button", child: "go-label", action: { event: { name: "apply" } } },
  { id: "go-label", component: "Text", text: "Apply" },
];

const box = (page: Page, selector: string, index = 0) => page.locator(selector).nth(index).evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; });

for (const width of [1280, 760]) {
  test(`a row of mixed controls shares one height and one line at ${width}px`, async ({ page }) => {
    await open(page, mixed, { preset: "Ink" }, width);
    await expect(page.locator(".sf-dates")).toBeVisible();
    // The control of each item: what a person presses or types in, not its label.
    const parts = await page.evaluate(() => {
      const row = document.querySelector(".sf-a2-row")!;
      const out: { name: string; top: number; bottom: number; height: number }[] = [];
      for (const el of row.querySelectorAll(":scope > .sf-filter-search, :scope > .sf-a2-choice, :scope > .sf-dates, :scope > .sf-a2-button, :scope > .sf-a2-field > .sf-form-check")) {
        const target = el.matches(".sf-a2-button, .sf-form-check") ? el : (el.querySelector("input, select, .sf-segmented, .sf-popover-button") as Element);
        const r = target.getBoundingClientRect();
        out.push({ name: el.className, top: r.top, bottom: r.bottom, height: r.height });
      }
      return out;
    });
    expect(parts).toHaveLength(6);
    // One height: a button and a date range are no taller than a text box or a select, and a tick box is as tall as its line.
    for (const p of parts) expect(Math.abs(p.height - parts[0]!.height), p.name).toBeLessThan(1);
    // Items on one line share a bottom edge: a label that wraps grows upwards and never pushes a control down.
    const lines: number[][] = [];
    for (const p of parts) {
      const line = lines.find((l) => Math.abs(l[0]! - p.bottom) < 24);
      if (line) line.push(p.bottom);
      else lines.push([p.bottom]);
    }
    for (const line of lines) expect(Math.max(...line) - Math.min(...line)).toBeLessThan(1);
  });
}

test("tabs are a strip of words over one rule across the whole width, the open one marked", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Tabs", tabs: [{ title: "Overview", child: "a" }, { title: "Suppliers", child: "b" }, { title: "Parts", child: "c" }] },
      { id: "a", component: "Text", text: "One" },
      { id: "b", component: "Text", text: "Two" },
      { id: "c", component: "Text", text: "Three" },
    ],
    { preset: "Ink" },
    1000,
  );
  const list = await box(page, ".sf-a2-tablist");
  const wrap = await box(page, ".sf-a2-tabs");
  expect(Math.abs(list.width - wrap.width)).toBeLessThan(1);
  const rule = await page.locator(".sf-a2-tablist").evaluate((el) => { const s = getComputedStyle(el); return { width: s.borderBlockEndWidth, color: s.borderBlockEndColor }; });
  expect(rule.width).toBe("1px");
  expect(rule.color).not.toBe("rgba(0, 0, 0, 0)");
  await expect(page.locator('.sf-a2-tablist [role="tab"][aria-selected="true"]')).toHaveText("Overview");
  const marks = await page.locator('.sf-a2-tablist [role="tab"]').evaluateAll((els) => els.map((el) => { const s = getComputedStyle(el); return { line: s.borderBlockEndWidth, color: s.borderBlockEndColor, weight: Number(s.fontWeight), selected: el.getAttribute("aria-selected") === "true" }; }));
  const on = marks.find((m) => m.selected)!;
  expect(on.line).toBe("3px");
  for (const m of marks.filter((m) => !m.selected)) {
    expect(m.color).not.toBe(on.color);
    expect(m.weight).toBeLessThan(on.weight);
  }
});

/** The contrast ratio of two CSS colours, read as the browser draws them. */
const contrast = (page: Page, a: string, b: string) =>
  page.evaluate(
    ([x, y]) => {
      const rgb = (css: string) => {
        const c = document.createElement("canvas").getContext("2d")!;
        c.fillStyle = "#000";
        c.fillStyle = css;
        c.fillRect(0, 0, 1, 1);
        return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => { const n = v / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; });
      };
      const lum = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
      const [l1, l2] = [lum(rgb(x!)), lum(rgb(y!))];
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    },
    [a, b],
  );

const step = [
  { id: "root", component: "Column", children: ["title", "po", "supplier", "facts", "next"] },
  { id: "title", component: "Text", text: "Request", variant: "h2" },
  { id: "po", component: "TextField", label: "Order number", value: { "@path": "/po" }, required: true },
  { id: "supplier", component: "FilterSelect", label: "Supplier", column: "criticality", sourceId: "page", sql: "SELECT * FROM parts", filters: { "@path": "/filters" }, value: { "@path": "/supplier" }, required: true },
  { id: "facts", component: "RowList", label: "Chosen supplier", sourceId: "page", sql: "SELECT * FROM parts", child: "kv", rowKey: "part", pageSize: 1, visibleWhen: { path: "/supplier", empty: false } },
  { id: "kv", component: "KeyValue", items: [{ label: "Risk tier", value: { "@path": "criticality" } }, { label: "Average lead time", value: { "@path": "status" } }] },
  { id: "next", component: "Button", variant: "primary", child: "next-label", requires: ["po", "supplier"], action: { event: { name: "next" } } },
  { id: "next-label", component: "Text", text: "Next" },
];

test("a primary button that waits for inputs is drawn at full strength, not as a disabled one", async ({ page }) => {
  await open(page, step, { preset: "Ink" }, 1000);
  const next = page.getByRole("button", { name: "Next" });
  await expect(next).toBeVisible();
  await expect(next).toHaveAttribute("data-waiting", "true");
  await expect(next).not.toHaveAttribute("aria-disabled", "true");
  const look = await next.evaluate((el) => { const s = getComputedStyle(el); return { opacity: s.opacity, background: s.backgroundColor, color: s.color }; });
  expect(look.opacity).toBe("1");
  expect(look.background).not.toBe("rgba(0, 0, 0, 0)");
  // Words readable on a fill that is the accent itself.
  expect(await contrast(page, look.color, look.background)).toBeGreaterThanOrEqual(4.5);
  const accent = await page.evaluate(() => getComputedStyle(document.querySelector(".sf-scope") ?? document.body).getPropertyValue("--sf-color-accent").trim());
  expect(await contrast(page, look.background, accent)).toBeLessThan(1.05);
  // It says what is missing beside it, and a press names it without sending anything.
  await expect(page.getByText("Still needed: Order number · Supplier")).toBeVisible();
  await next.click();
  await expect(page.getByRole("status")).toContainText("Nothing was sent");
});

test("a panel of facts that waits on a choice shows the lines it will fill, never an empty box", async ({ page }) => {
  await open(page, step, { preset: "Ink" }, 1000);
  const panel = page.locator("[data-waiting-fact]");
  await expect(panel).toBeVisible();
  expect(await panel.locator("dt").allTextContents()).toEqual(["Risk tier", "Average lead time"]);
  // Each line holds a visible mark for its value, and the panel is taller than its heading alone.
  for (const dd of await panel.locator("dd").allTextContents()) expect(dd.trim().length).toBeGreaterThan(0);
  const heading = await box(page, "[data-waiting-fact] > .sf-form-label");
  const whole = await box(page, "[data-waiting-fact]");
  expect(whole.height).toBeGreaterThan(heading.height * 3);
  // A screen reader is told in words what the panel is waiting for.
  await expect(panel.locator(".sf-visually-hidden")).toHaveText(/will show once you choose the supplier/);
});

test("a button in a row whose cells have widths of their own is no taller than the selects beside it", async ({ page }) => {
  await open(
    page,
    [
      { id: "root", component: "Row", children: ["crit", "stat", "go"], sizes: ["fill", "fill", "hug"], align: "end", gap: 3 },
      { id: "crit", component: "FilterSelect", label: "Criticality", column: "criticality", sourceId: "page", sql: "SELECT * FROM parts", filters: { "@path": "/filters" }, value: { "@path": "/crit" } },
      { id: "stat", component: "FilterSelect", label: "Status", column: "status", sourceId: "page", sql: "SELECT * FROM parts", filters: { "@path": "/filters" }, value: { "@path": "/stat" } },
      { id: "go", component: "Button", child: "go-label", action: { event: { name: "clear" } } },
      { id: "go-label", component: "Text", text: "Clear filters" },
    ],
    { preset: "Ink" },
    1000,
  );
  const select = await box(page, "select", 0);
  const button = await box(page, ".sf-a2-button");
  expect(Math.abs(button.height - select.height)).toBeLessThan(1);
  expect(Math.abs(button.bottom - select.bottom)).toBeLessThan(1);
});
