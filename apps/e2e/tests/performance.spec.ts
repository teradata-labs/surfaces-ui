import { type Locator, type Page, expect, test } from "@playwright/test";
import { axeViolations, open } from "./helpers.js";

// The Performance page draws the components that have to hold up at size and says what each costs the page. These
// tests hold them to it: the rows in the page do not grow with the data, a scroll from top to end never puts more
// than a screen of them there, and the last row can be reached. The budgets are loose on purpose (seconds, where a
// laptop takes tens of milliseconds): they are there to catch a list that draws everything, not to time a machine.

/** No list may hold more rows than this in the page, whatever the data holds. A screen of them is about twenty. */
const MOST_ROWS = 60;
/** First draw at the largest size, the query included. DuckDB in the page makes ten million rows in a few seconds. */
const FIRST_DRAW_MS = 30_000;
/** One frame of a scroll. A list that draws every row takes far longer than this at these sizes. */
const WORST_FRAME_MS = 2_000;

const bench = (page: Page, id: string) => page.locator(`[data-bench="${id}"]`);
const readout = (panel: Locator, name: string) => panel.locator(`[data-perf="${name}"]`);
/** A readout's number, once it has one. */
async function value(panel: Locator, name: string): Promise<number> {
  await expect(readout(panel, name)).toHaveAttribute("data-value", /^\d+$/);
  return Number(await readout(panel, name).getAttribute("data-value"));
}
/** Picks a size and waits until the component has drawn at it. */
async function choose(panel: Locator, size: string) {
  await panel.getByRole("radiogroup").getByText(size, { exact: true }).click();
  await value(panel, "first-draw-ms");
}

/** Each list at the size it opens on, 50,000, which is where the budgets are held, and at its largest. */
const WINDOWED: { id: string; sizes: { label: string; total: number; last: RegExp }[] }[] = [
  {
    id: "grid",
    sizes: [
      { label: "50K", total: 50_000, last: /^50000$/ },
      { label: "1M", total: 1_000_000, last: /^1000000$/ },
    ],
  },
  {
    id: "tree",
    sizes: [
      { label: "50K", total: 51_010, last: /Item 050000/ },
      { label: "100K", total: 102_010, last: /Item 100000/ },
    ],
  },
  { id: "tables", sizes: [{ label: "50K", total: 50_000, last: /table_050000/ }] },
  {
    id: "files",
    sizes: [
      { label: "50K", total: 50_000, last: /part-050000\.parquet/ },
      { label: "100K", total: 100_000, last: /part-100000\.parquet/ },
    ],
  },
];

for (const { id, sizes } of WINDOWED) {
  test(`${id}: the rows in the page do not grow with the data, and a scroll reaches the last`, async ({ page }) => {
    await open(page, "performance");
    const panel = bench(page, id);
    // It opens on 50,000.
    await value(panel, "first-draw-ms");
    expect(await value(panel, "rows-in-data")).toBe(sizes[0]!.total);
    await choose(panel, "1K");
    await expect.poll(() => value(panel, "rows-in-page")).toBeGreaterThan(5);
    const atSmall = await value(panel, "rows-in-page");

    for (const { label, total, last } of sizes) {
      await choose(panel, label);
      expect(await value(panel, "rows-in-data")).toBe(total);
      expect(await value(panel, "first-draw-ms")).toBeLessThan(FIRST_DRAW_MS);
      await expect.poll(() => value(panel, "rows-in-page")).toBeGreaterThan(5);
      const rows = await value(panel, "rows-in-page");
      // A screen of rows either way; a row or two may differ with where a block ends.
      expect(rows, `rows in the page at ${label}`).toBeLessThanOrEqual(atSmall + 4);
      expect(rows).toBeLessThan(MOST_ROWS);

      await panel.getByRole("button", { name: "Run scroll test" }).click();
      expect(await value(panel, "most-rows")).toBeLessThan(MOST_ROWS);
      expect(await value(panel, "worst-frame-ms")).toBeLessThan(WORST_FRAME_MS);
      await expect(panel.locator(".perf-actions").getByRole("status")).toContainText("never more than");
      // The test leaves the list at its end, with the last row drawn.
      await expect(panel.locator(".perf-stage").getByText(last).first()).toBeVisible();
    }
  });
}

for (const { id, large } of [
  { id: "chart-points", large: "100K" },
  { id: "chart-summary", large: "10M" },
]) {
  test(`${id}: draws on a canvas at its largest size, with a handful of elements in the page`, async ({ page }) => {
    await open(page, "performance");
    const panel = bench(page, id);
    await value(panel, "first-draw-ms");
    await choose(panel, large);
    await expect(panel.locator(".sf-chart-canvas canvas")).toBeVisible();
    await expect(panel.getByRole("alert")).toHaveCount(0);
    expect(await value(panel, "first-draw-ms")).toBeLessThan(FIRST_DRAW_MS);
    // The chart's hidden table for assistive technology lists at most 50 rows whatever the size (about 170 elements), so the count stays flat; 100,000 points as elements would be far past this.
    expect(await value(panel, "dom-elements")).toBeLessThan(300);
  });
}

test("performance passes axe and has no sideways scroll @phone", async ({ page }) => {
  await open(page, "performance");
  for (const id of ["grid", "tree", "tables", "files", "chart-points", "chart-summary"]) await value(bench(page, id), "first-draw-ms");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(page)).toEqual([]);
  const { scroll, view } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
  expect(scroll, `the page is ${scroll - view}px wider than the screen`).toBeLessThanOrEqual(view);
});
