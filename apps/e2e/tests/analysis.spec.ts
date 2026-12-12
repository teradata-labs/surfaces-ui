import { expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// The cohort grid, the metric tree and a chart's expected range: real SQL run by DuckDB in the page, real layout at
// both widths, and the keys a person opens the tree with.
const page = (name: string) => `/?source=retail&component=${name}#catalog`;
const noSidewaysScroll = async (p: import("@playwright/test").Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

test("CohortGrid counts in the engine and lays out the triangle @phone", async ({ page: p }) => {
  await p.goto(page("CohortGrid"));
  const table = p.getByRole("region", { name: "Preview" }).getByRole("table", { name: /Customers still ordering/ });
  await expect(table.getByRole("rowheader", { name: "2026-01" })).toBeVisible();
  // The first group has every month; the last has only its start. A share is of the group's own start.
  const cells = (name: string) => table.getByRole("row", { name: new RegExp(`^${name}`) }).getByRole("cell");
  await expect(cells("2026-01")).toHaveCount(10);
  await expect(cells("2026-01").nth(1)).toHaveText("100%");
  await expect(cells("2026-09").nth(2)).toHaveText("");
  await expect(table.getByRole("rowheader", { name: "All groups" })).toBeVisible();
  // A wide grid scrolls inside itself, reachable by keyboard, and never moves the page sideways.
  await p.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(p)).toEqual([]);
  await noSidewaysScroll(p);
});

test("MetricTree says how far each number moved, and opens with the keyboard @phone", async ({ page: p }) => {
  await p.goto(page("MetricTree"));
  const tree = p.getByRole("region", { name: "Preview" }).getByRole("group", { name: "Revenue" });
  await expect(tree.getByText(/Up 19\.6% from \$575\.3K last month/)).toBeVisible();
  await expect(tree.getByText("49% of Revenue")).toBeVisible();
  // The third level starts closed.
  await expect(tree.getByText("Europe, online")).toHaveCount(0);
  const show = tree.getByRole("button", { name: "Show the 2 under Europe" });
  await show.focus();
  await p.keyboard.press("Enter");
  await expect(tree.getByText("Europe, online")).toBeVisible();
  await expect(tree.getByRole("button", { name: "Hide the 2 under Europe" })).toHaveAttribute("aria-expanded", "true");
  await p.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(p)).toEqual([]);
  await noSidewaysScroll(p);
});

test("a chart draws its expected range and names the points outside it", async ({ page: p }) => {
  await p.goto("/pages/?source=retail");
  await p.getByRole("button", { name: /why a number moved/ }).click();
  const chart = p.locator(".sf-chart").filter({ has: p.locator("[data-band]") });
  await expect(chart.locator("[data-band]")).toHaveText(/Forecast is the shaded strip\. Ringed, outside it \(2\): 2026-03 at 586,000, expected 442,000 to 538,000; 2026-09 at 382,000/);
  await expect(chart.locator("canvas")).toBeVisible();
  // A month series with its forecast is a line in order: the chart has no advice to give about it.
  await expect(chart.locator(".sf-chart-advice")).toHaveCount(0);
  await p.evaluate(() => window.scrollTo(0, 0));
  expect(await axeViolations(p)).toEqual([]);
});
