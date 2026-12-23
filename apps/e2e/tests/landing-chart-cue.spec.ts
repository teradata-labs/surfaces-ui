import { type FrameLocator, type Page, expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// Batch five: the landing page components, a chart read to a screen reader, and the grid's cue that columns lie out of view.

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// The site catalog's landing page components on their component pages: Hero with an aside, Plans, Steps and Figures as cards.
for (const component of ["Hero", "Plans", "Steps", "Figures"]) {
  for (const mode of ["Light", "Dark"]) {
    test(`${component} is clear of axe in ${mode.toLowerCase()}, never scrolls the page sideways and its buttons take the keyboard @phone`, async ({ page }) => {
      await page.goto(`/?source=retail&component=${component}#catalog`);
      const preview = page.getByRole("region", { name: "Preview" });
      await preview.getByRole("radio", { name: mode }).check();
      if (component === "Plans") await expect(preview.getByRole("list", { name: "Plans" }).getByRole("listitem")).toHaveCount(2);
      if (component === "Steps") await expect(preview.getByRole("list", { name: "How it works" }).getByRole("listitem")).toHaveCount(3);
      if (component === "Hero") await expect(preview.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await axeViolations(page)).toEqual([]);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      // Every control in the preview is reached by Tab, in the order it is read.
      const controls = await preview.locator("a[href], button:not([disabled])").evaluateAll((els) => els.map((el) => el.textContent?.trim() ?? ""));
      if (component === "Plans") expect(controls).toHaveLength(2);
      if (controls.length === 0) return;
      const reached: string[] = [];
      await preview.locator("a[href], button:not([disabled])").first().focus();
      for (let i = 0; i < controls.length; i++) {
        reached.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ""));
        await page.keyboard.press("Tab");
      }
      expect(reached).toEqual(controls);
    });
  }
}

test("a chart is named by its title and a sentence, and its table is read in place and chosen from the keyboard @phone", async ({ page }) => {
  await page.goto("/?source=retail#view?page=3");
  const bars = page.getByRole("img", { name: /by [a-z_ ]+; click a bar to filter the page\. Bar chart of / });
  await expect(bars.first()).toBeVisible();
  const table = page.getByRole("table", { name: /^Data for / }).first();
  await expect(table).toBeAttached();
  // Chosen from the keyboard: the row's name is a button, and pressing it filters the page like a click on the bar.
  const rows = page.getByRole("grid").first();
  await expect(rows).toBeVisible();
  const before = Number(await rows.getAttribute("aria-rowcount"));
  const pick = table.getByRole("button").first();
  await pick.focus();
  await expect(pick).toBeFocused();
  // While focus is inside it, the table is shown over the chart, so a sighted keyboard user sees where they are.
  await expect(table).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(async () => expect(Number(await rows.getAttribute("aria-rowcount"))).toBeLessThan(before)).toPass();
  await expect(pick).toHaveAttribute("aria-pressed", "true");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

/** Draws a sample surface in the MCP preview's frame, which settles for a moment. */
async function draw(page: Page, sample: string, ready: (app: FrameLocator) => Promise<void>) {
  await page.goto("/mcp/?source=retail");
  const app = page.frameLocator("iframe");
  await expect(async () => {
    await page.getByRole("button", { name: sample }).click();
    await ready(app);
  }).toPass({ timeout: 60_000 });
  await page.locator("iframe").scrollIntoViewIfNeeded();
  return app;
}

test("a grid wider than its box says how many columns lie out of view, and the button brings the next ones in @phone", async ({ page }) => {
  const app = await draw(page, "render_surface (wide report)", async (a) => {
    await expect(a.getByRole("grid", { name: "Cell report" })).toBeVisible({ timeout: 8000 });
  });
  const grid = app.getByRole("grid", { name: "Cell report" });
  const more = app.getByRole("button", { name: /^Show \d+ more columns?$/ });
  // A grid that fits says nothing: the cue is only where something lies out of view.
  const sizes = await grid.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  if (sizes.scroll <= sizes.client + 1) {
    await expect(more).toHaveCount(0);
    return;
  }
  await expect(more).toBeVisible();
  const height = (await grid.boundingBox())!.height;
  const count = Number((await more.getAttribute("aria-label"))!.match(/\d+/)![0]);
  // The count is the columns that are not wholly in view.
  const hidden = await grid.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const heads = [...el.querySelectorAll<HTMLElement>(".sf-grid-head")];
    return heads.filter((h) => h.getBoundingClientRect().right > box.right + 1).length;
  });
  const total = Number(await grid.getAttribute("aria-colcount"));
  expect(total).toBeGreaterThan(count);
  expect(count).toBeGreaterThanOrEqual(hidden);
  const before = await grid.evaluate((el) => el.scrollLeft);
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(async () => expect(await grid.evaluate((el) => el.scrollLeft)).toBeGreaterThan(before)).toPass();
  expect((await grid.boundingBox())!.height).toBe(height);
  await expect(app.getByRole("button", { name: /^Show \d+ earlier columns?$/ })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
