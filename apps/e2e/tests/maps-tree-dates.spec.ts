import { expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// Maps over real shapes, a long tree that draws only what is in view, the calendar a date range is chosen on, small
// multiples and the folding side navigation: what jsdom cannot show (layout, a canvas, a real pointer and keys).
const page = (name: string) => `/?source=retail&component=${name}#catalog`;
// The page is ready when the preview has drawn something of this library's.
const ready = (p: import("@playwright/test").Page) => expect(p.getByRole("region", { name: "Preview" }).locator('[class^="sf-"]:not(.sf-segmented):not(.sf-segment)').first()).toBeVisible();
const noSidewaysScroll = async (p: import("@playwright/test").Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

for (const name of ["SmallMultiples", "ExportButton", "GeoMap", "TreeTable", "DateRangePicker", "FilterBar", "FilterSearch", "FilterSelect", "DataGrid", "RowList"]) {
  test(`${name} passes axe and fits a phone @phone`, async ({ page: p }) => {
    await p.goto(page(name));
    await ready(p);
    // A grid and a list are checked once their rows are in: while the query runs they draw no headings or items yet.
    const preview = p.getByRole("region", { name: "Preview" });
    if (name === "DataGrid") await expect(preview.getByRole("columnheader").first()).toBeVisible();
    if (name === "RowList") await expect(preview.locator(".sf-rowlist-press").first()).toBeVisible();
    expect(await axeViolations(p)).toEqual([]);
    await noSidewaysScroll(p);
  });
}

// A row chosen with `select` is marked in the grid and in the list, and still passes axe at WCAG 2.2 AA.
test("a chosen row of a DataGrid is marked, and the grid passes axe @phone", async ({ page: p }) => {
  await p.goto(page("DataGrid"));
  const preview = p.getByRole("region", { name: "Preview" });
  const row = preview.getByRole("row").nth(1);
  await expect(row).toBeVisible();
  await row.getByRole("gridcell").first().click();
  await expect(preview.locator('[role="row"][aria-selected="true"]')).toHaveCount(1);
  expect(await axeViolations(p)).toEqual([]);
  await row.getByRole("gridcell").first().click();
  await expect(preview.locator('[role="row"][aria-selected="true"]')).toHaveCount(0);
});

test("a chosen row of a RowList is pressed, and the list passes axe @phone", async ({ page: p }) => {
  await p.goto(page("RowList"));
  const preview = p.getByRole("region", { name: "Preview" });
  const first = preview.locator(".sf-rowlist-press").first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(preview.locator(".sf-rowlist-press[aria-pressed='true']")).toHaveCount(1);
  expect(await axeViolations(p)).toEqual([]);
  await first.click();
  await expect(preview.locator(".sf-rowlist-press[aria-pressed='true']")).toHaveCount(0);
});

test.describe("GeoMap", () => {
  test("draws the host's real shapes, and gives every place's number in a table", async ({ page: p }) => {
    await p.goto(page("GeoMap"));
    const preview = p.getByRole("region", { name: "Preview" });
    const map = preview.locator(".sf-map-canvas");
    await expect(map.locator("canvas")).toBeVisible();
    // Something is painted: the canvas is not one flat colour.
    await expect
      .poll(() =>
        map.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
          const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
          const seen = new Set<string>();
          for (let i = 0; i < data.length; i += 4 * 97) seen.add(`${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`);
          return seen.size;
        }),
      )
      .toBeGreaterThan(8);
    // Every state the query names is on this map.
    await expect(preview.getByText(/Not on this map/)).toHaveCount(0);
    await preview.getByText("Show as table").click();
    await expect(preview.getByRole("row", { name: /California/ })).toBeVisible();
  });

  test("draws the states and the world side by side on a page", async ({ page: p }) => {
    await p.goto("/pages/?source=retail");
    await p.getByRole("button", { name: /maps, small multiples and a tree/ }).click();
    await expect(p.locator(".sf-map-canvas canvas")).toHaveCount(2);
    // Each map is drawn at the width of its own column, not wider and cut off.
    for (const map of await p.locator(".sf-map-canvas").all()) {
      await expect.poll(() => map.evaluate((box) => Math.abs(box.querySelector("canvas")!.getBoundingClientRect().width - box.getBoundingClientRect().width))).toBeLessThan(2);
    }
    // The world has shapes with no row, and says how many.
    await expect(p.getByText(/Shapes with no value: \d+\./)).toBeVisible();
    await expect(p.getByRole("treegrid", { name: "Costs by account" })).toBeVisible();
    await p.evaluate(() => window.scrollTo(0, 0));
    expect(await axeViolations(p)).toEqual([]);
  });
});

test.describe("TreeTable", () => {
  test("draws only the rows in view of 300, and End scrolls to the last and focuses it", async ({ page: p }) => {
    await p.goto(page("TreeTable"));
    const grid = p.getByRole("region", { name: "Preview" }).getByRole("treegrid");
    await expect(grid).toHaveAttribute("aria-rowcount", "305");
    expect(await grid.getByRole("row").count()).toBeLessThan(40);
    await expect(grid.getByRole("row", { name: /SKU 0300/ })).toHaveCount(0);
    await grid.getByRole("row", { name: /Operations/ }).focus();
    await p.keyboard.press("End");
    const last = grid.getByRole("row", { name: /SKU 0300/ });
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport();
    // The headings stay above the rows as they scroll.
    await expect(grid.getByRole("columnheader", { name: "Account" })).toBeInViewport();
    expect(await grid.getByRole("row").count()).toBeLessThan(40);
    // Left steps out to the parent, which is scrolled back to and drawn again.
    await p.keyboard.press("ArrowLeft");
    await expect(grid.getByRole("row", { name: /Products/ })).toBeFocused();
    // A wheel moves through the middle without the page scrolling itself on.
    await grid.locator("xpath=..").evaluate((box) => (box.scrollTop = 36 * 150));
    await expect(grid.getByRole("row", { name: /SKU 01[45]\d/ }).first()).toBeVisible();
    expect(await grid.locator("xpath=..").evaluate((box) => box.scrollTop)).toBe(36 * 150);
  });
});

test.describe("DateRangePicker", () => {
  test("chooses fixed days on the calendar under Custom, by pointer and by keys @phone", async ({ page: p }) => {
    await p.goto(page("DateRangePicker"));
    const preview = p.getByRole("region", { name: "Preview" });
    const button = preview.getByRole("button").first();
    await button.click();
    const panel = p.getByRole("dialog");
    await expect(panel.getByRole("table")).toHaveCount(0);
    await panel.getByRole("radio", { name: "Custom" }).check();
    const calendar = panel.getByRole("table");
    await expect(calendar).toBeVisible();
    // No browser date box anywhere: the days are this library's own buttons.
    await expect(panel.locator('input[type="date"]')).toHaveCount(0);
    await panel.getByRole("button", { name: "Previous month" }).click();
    const days = calendar.locator(".sf-calendar-day");
    await days.nth(2).click();
    // From the first day, a week on by keyboard.
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("Enter");
    await expect(days.nth(10)).toHaveAttribute("aria-pressed", "true");
    await expect(days.nth(5)).toHaveAccessibleName(/in the range/);
    const from = await panel.getByLabel("From", { exact: true }).inputValue();
    const to = await panel.getByLabel("To", { exact: true }).inputValue();
    expect(from).toMatch(/^\d{4}-\d{2}-03$/);
    expect(to).toMatch(/^\d{4}-\d{2}-11$/);
    await expect(button).toContainText("–");
    expect(await axeViolations(p)).toEqual([]);
    // A last day before the first is refused in words, and the range in force stays.
    await panel.getByLabel("To", { exact: true }).fill(`${from.slice(0, 8)}01`);
    await expect(panel.getByRole("alert")).toHaveText("The first day is after the last.");
    await noSidewaysScroll(p);
  });
});

test.describe("SideNav", () => {
  test("folds to a strip, opens over the page on hover and on keyboard focus, and Escape folds it", async ({ page: p }) => {
    await p.goto(page("SideNav"));
    const nav = p.getByRole("region", { name: "Preview" }).locator(".sf-sidenav");
    await expect(nav).toBeVisible();
    if ((await nav.getAttribute("data-pinned")) === "true") await nav.getByRole("button", { name: "Collapse" }).click();
    await expect(nav).toHaveAttribute("data-pinned", "false");
    await p.mouse.move(1270, 850);
    await expect(nav).not.toHaveAttribute("data-open", "true");
    // Folding is animated: the strip is measured once it has stopped.
    await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThan(60);
    const strip = (await nav.boundingBox())!.width;
    await nav.hover();
    await expect(nav).toHaveAttribute("data-open", "true");
    // The panel opens over the page: the strip keeps its place in the layout.
    expect((await nav.boundingBox())!.width).toBe(strip);
    await expect.poll(async () => (await nav.locator(".sf-sidenav-panel").boundingBox())!.width).toBeGreaterThan(strip + 60);
    expect(await axeViolations(p)).toEqual([]);
    await p.mouse.move(1270, 850);
    await expect(nav).not.toHaveAttribute("data-open", "true");
    await nav.getByRole("link").or(nav.getByRole("button")).first().focus();
    await p.keyboard.press("Tab");
    await p.keyboard.press("Shift+Tab");
    await expect(nav).toHaveAttribute("data-open", "true");
    await p.keyboard.press("Escape");
    await expect(nav).not.toHaveAttribute("data-open", "true");
  });
});
