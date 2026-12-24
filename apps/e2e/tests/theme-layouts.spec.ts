import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// A theme's layout, scale, typeface and ground, drawn by the page script (packages/page) from a plain HTML file: the
// way an artifact page is drawn, with no server. Needs `pnpm build` to have written packages/page/dist.
const root = join(import.meta.dirname, "..", "..", "..");
const dist = join(root, "packages", "page", "dist");
const echarts = join(root, "node_modules", ".pnpm", "echarts@6.1.0", "node_modules", "echarts", "dist", "echarts.min.js");

const rows = [
  { region: "North", orders: 120, revenue: 4800 },
  { region: "South", orders: 90, revenue: 3100 },
  { region: "West", orders: 150, revenue: 5600 },
];

/** A report: a finding as the title, a read-out, figures, a card holding a table. */
const page = (theme: Record<string, unknown>) => ({
  id: "report",
  title: "Report",
  a2ui: "1.0",
  catalogId: "urn:surfaces:catalog:analytics:v1",
  theme,
  components: [
    { id: "root", component: "Column", children: ["title", "read", "figures", "card"] },
    { id: "title", component: "Text", text: "West leads on revenue while South trails on orders", variant: "h1" },
    { id: "read", component: "Markdown", text: "Revenue is led by the West region.\n\n- North holds steady\n- South trails on orders\n- West has the most orders and the most revenue, more than the other two regions together would suggest" },
    { id: "figures", component: "Row", children: ["orders", "revenue"] },
    { id: "orders", component: "Metric", sourceId: "page", sql: "SELECT * FROM sales", column: "orders", aggregate: "sum", label: "Orders" },
    { id: "revenue", component: "Metric", sourceId: "page", sql: "SELECT * FROM sales", column: "revenue", aggregate: "sum", label: "Revenue", format: "currency" },
    { id: "card", component: "Card", child: "grid" },
    { id: "grid", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM sales", height: 220, label: "Sales by region" },
  ],
  data: { tables: { sales: rows } },
});

/** Opens the page in a window of its own file, so its script and styles load from the build as they would from the CDN. */
async function open(pageObject: Page, theme: Record<string, unknown>, options: Record<string, unknown> = {}, width = 1400) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Report</title><link rel="stylesheet" href="file://${join(dist, "surfaces-page.css")}"><style>:root{--ground:#ffffff} html{background:var(--ground)} body{margin:0}</style></head>
<body><div id="app"></div><script src="file://${echarts}"></script><script src="file://${join(dist, "surfaces-page.js")}"></script>
<script>surfaces.mountPage(document.getElementById("app"), ${JSON.stringify(page(theme))}, ${JSON.stringify({ fonts: false, ...options })});</script></body></html>`;
  const file = join(mkdtempSync(join(tmpdir(), "sf-theme-")), "page.html");
  writeFileSync(file, html);
  await pageObject.setViewportSize({ width, height: 900 });
  await pageObject.goto(`file://${file}`);
  await expect(pageObject.getByRole("heading", { level: 2 }).first()).toBeVisible();
}

const px = (page: Page, selector: string, property: string) =>
  page.locator(selector).first().evaluate((el, prop) => Number.parseFloat(getComputedStyle(el).getPropertyValue(prop)), property);

test.describe("layout", () => {
  test("editorial sets the page in a centred measure, flat cards and a large first heading", async ({ page }) => {
    await open(page, { preset: "Sand", scale: "bold", layout: "editorial", typeface: { display: "Fraunces", body: "Source Serif 4" } });
    const surface = page.locator(".sf-surface").first();
    const box = (await surface.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(72 * 16 + 0.5);
    // Centred: the same room either side.
    expect(Math.abs(box.x - (1400 - box.x - box.width))).toBeLessThan(2);
    expect(await px(page, ".sf-a2-text[data-variant='h1']", "font-size")).toBeGreaterThanOrEqual(40);
    expect(await page.locator(".sf-a2-text[data-variant='h1']").evaluate((el) => getComputedStyle(el).fontFamily)).toContain("Surfaces Fraunces");
    expect(await page.locator(".sf-a2-card").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    expect(await px(page, ".sf-a2-card", "border-top-width")).toBe(1);
    expect(await px(page, ".sf-a2-card", "border-bottom-width")).toBe(0);
    // Prose keeps a reading measure, and the items of a list are set apart.
    expect((await page.locator(".sf-markdown").first().boundingBox())!.width).toBeLessThanOrEqual(740);
    expect(await px(page, ".sf-markdown li + li", "margin-top")).toBeGreaterThan(0);
  });

  test("dashboard is the full width and keeps its boxes", async ({ page }) => {
    await open(page, { preset: "Harbor", layout: "dashboard" });
    expect((await page.locator(".sf-surface").first().boundingBox())!.width).toBeGreaterThan(1300);
    expect(await page.locator(".sf-a2-card").evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  });

  for (const mode of ["light", "dark"] as const) {
    test(`an editorial page passes axe in ${mode} and holds at a 420px container @phone`, async ({ page }) => {
      await open(page, { preset: "Berry", mode, scale: "bold", layout: "editorial", neutral: "plum", typeface: "Newsreader" }, {}, 420);
      await page.waitForLoadState("networkidle");
      expect(await axeViolations(page)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      // The title scales to its container rather than the large size of a wide page.
      expect(await px(page, ".sf-a2-text[data-variant='h1']", "font-size")).toBeLessThanOrEqual(40);
    });
  }
});

test.describe("type scale", () => {
  // The second figure: the first of a band leads with a larger number.
  test("bold lifts titles and figures far above the text, compact tightens them, and the text grows a pixel", async ({ page }) => {
    await open(page, { preset: "Ink", scale: "bold" });
    const bold = { title: await px(page, ".sf-a2-text[data-variant='h1']", "font-size"), figure: await px(page, ".sf-a2-stat + .sf-a2-stat .sf-a2-stat-value", "font-size"), text: await px(page, ".sf-markdown", "font-size") };
    await open(page, { preset: "Ink", scale: "compact" });
    const compact = { title: await px(page, ".sf-a2-text[data-variant='h1']", "font-size"), figure: await px(page, ".sf-a2-stat + .sf-a2-stat .sf-a2-stat-value", "font-size") };
    await open(page, { preset: "Ink" });
    const standard = { title: await px(page, ".sf-a2-text[data-variant='h1']", "font-size"), figure: await px(page, ".sf-a2-stat + .sf-a2-stat .sf-a2-stat-value", "font-size"), text: await px(page, ".sf-markdown", "font-size") };
    expect(bold.title).toBeGreaterThanOrEqual(40);
    expect(bold.figure).toBeGreaterThanOrEqual(34);
    expect(bold.text).toBe(standard.text + 1);
    expect(compact.title).toBeLessThan(standard.title);
    expect(compact.figure).toBeLessThan(standard.figure);
    expect(standard.figure).toBe(28);
  });
});

test.describe("the frame around a page that fills the window", () => {
  for (const mode of ["light", "dark"] as const) {
    test(`takes the theme's ground in ${mode}, with no strip of the host's own`, async ({ page }) => {
      await open(page, { preset: "Aurora", mode, neutral: "sage" }, { ground: true });
      const [html, scope] = await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle([...document.querySelectorAll(".sf-scope")].at(-1)!).backgroundColor]);
      expect(html).toBe(scope);
      // The host's own ground (white here) is gone: the page theme's, tinted, is behind and around it (the innermost scope is the page's).
      expect(html).not.toBe("rgb(255, 255, 255)");
    });
  }

  test("is left to the host unless asked for", async ({ page }) => {
    await open(page, { preset: "Aurora", mode: "dark" });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(255, 255, 255)");
  });
});

test.describe("font files", () => {
  test("load from the CDN for the families a page names, and a page that cannot load them still reads", async ({ page }) => {
    const asked: string[] = [];
    await page.route("https://cdn.jsdelivr.net/npm/@fontsource**", (route) => {
      asked.push(route.request().url());
      return route.abort();
    });
    await open(page, { typeface: { display: "Fraunces", body: "Inter" } }, { fonts: "cdn" });
    await page.waitForLoadState("networkidle");
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((url) => /@fontsource-variable\/(fraunces|inter)@\d+\.\d+\.\d+\/files\/.+\.woff2$/.test(url))).toBe(true);
    expect(new Set(asked).size).toBe(asked.length);
    // Refused files change the letterforms and nothing else: the page is there, with no notice about it.
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
    await expect(page.locator(".sf-surface-notice")).toHaveCount(0);
    expect(await page.locator("style[data-sf-font]").count()).toBe(2);
  });

  test("none is asked for when a page names none, or when loading is off", async ({ page }) => {
    const asked: string[] = [];
    await page.route("https://cdn.jsdelivr.net/**", (route) => {
      asked.push(route.request().url());
      return route.abort();
    });
    await open(page, { preset: "Ink" }, { fonts: "cdn" });
    await open(page, { typeface: "Inter" }, { fonts: false });
    expect(asked.filter((url) => url.includes("@fontsource"))).toEqual([]);
  });
});
