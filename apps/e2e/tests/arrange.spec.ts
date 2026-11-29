import { type Page, expect, test } from "@playwright/test";
import { open } from "./helpers.js";

/** The page's own studio, the side with Undo and the change log, and the components framed for arranging, in drawn order. */
const studio = (page: Page) => page.locator(".sf-studio-page");
const side = (page: Page) => page.getByRole("complementary", { name: "Change this page" });
const frames = (page: Page) => studio(page).locator(".sf-arrange-frame").evaluateAll((all) => all.map((f) => f.getAttribute("data-component")));

test.describe("Arranging a dashboard in the pages gallery", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "pages");
    await expect(studio(page)).toBeVisible();
    await side(page).getByRole("button", { name: "Arrange" }).click();
    await expect(studio(page).locator(".sf-arrange-frame").first()).toBeVisible();
  });

  test("a component moves by keyboard, is logged as the person's change, and Undo puts it back", async ({ page }) => {
    const before = await frames(page);
    // The first control that moves something later or down: a press by keyboard, as a person without a pointer would.
    const later = studio(page).locator('.sf-arrange-bar [data-control="later"]:not([aria-disabled]), .sf-arrange-bar [data-control="down"]:not([aria-disabled])').first();
    await later.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => frames(page)).not.toEqual(before);
    await expect(side(page).getByRole("list", { name: "Changes" })).toContainText("Arranged by");

    await side(page).getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => frames(page)).toEqual(before);
  });

  test("dragging a component by its bar to the side zone of another puts the two side by side, in the half the preview drew", async ({ page }) => {
    const ids = (await frames(page)).filter((id): id is string => !!id && id !== "root");
    // A component in a stack that holds nothing framed, so its own side is under the pointer, not a child's.
    const target = (await studio(page).locator(".sf-arrange-frame:not([data-across]):not(:has(.sf-arrange-frame))").first().getAttribute("data-component"))!;
    const moved = ids.filter((id) => id !== target).at(-1)!;
    const bar = studio(page).locator(`.sf-arrange-frame[data-component="${moved}"] > .sf-arrange-bar`);
    const onto = studio(page).locator(`.sf-arrange-frame[data-component="${target}"]`);
    await bar.scrollIntoViewIfNeeded();
    const from = (await bar.boundingBox())!;
    await page.mouse.move(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    // Mid-window, clear of the edges where a held drag scrolls the page.
    await onto.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const box = (await onto.boundingBox())!;
    // Straight down the left of it, past its side zone: above or below it, however long the pointer stays.
    await page.mouse.move(box.x + 140, box.y + box.height / 2, { steps: 10 });
    await page.waitForTimeout(500);
    await expect(page.locator(".sf-arrange-mark-half")).toHaveCount(0);
    // In the zone at its side: the column it would take is drawn, with no waiting.
    await page.mouse.move(box.x + 12, box.y + box.height / 2, { steps: 6 });
    const half = page.locator(".sf-arrange-mark-half");
    await expect(half).toHaveCount(1);
    const preview = (await half.boundingBox())!;
    await page.mouse.up();
    const grid = studio(page).locator('.sf-arrange-frame[data-component="side-by-side"]');
    await expect(grid).toBeVisible();
    expect(await frames(page)).toContain(moved);
    // Where the new column actually landed (its frame, once the page has settled), against what was drawn before the drop.
    await page.waitForTimeout(400);
    const landed = (await studio(page).locator(`.sf-arrange-frame[data-component="${moved}"]`).boundingBox())!;
    expect(Math.abs(landed.x - preview.x)).toBeLessThan(1);
    expect(Math.abs(landed.width - preview.width)).toBeLessThan(1);
    await expect(page.locator(".sf-arrange-marks")).toHaveCount(0);
  });

  test("Escape stops a drag: the marks go and nothing moves", async ({ page }) => {
    const before = await frames(page);
    const ids = before.filter((id): id is string => !!id && id !== "root");
    const bar = studio(page).locator(`.sf-arrange-frame[data-component="${ids.at(-1)}"] > .sf-arrange-bar`);
    await bar.scrollIntoViewIfNeeded();
    const from = (await bar.boundingBox())!;
    await page.mouse.move(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y - 80, { steps: 8 });
    await expect(page.locator(".sf-arrange-marks")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".sf-arrange-marks")).toHaveCount(0);
    await page.mouse.up();
    expect(await frames(page)).toEqual(before);
  });
});

test.describe("The page's own edge", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "pages");
    await expect(studio(page)).toBeVisible();
    await side(page).getByRole("button", { name: "Arrange" }).click();
    await expect(studio(page).locator(".sf-arrange-frame").first()).toBeVisible();
  });

  test("resting a dragged component at the page's left edge does not turn the page side by side", async ({ page }) => {
    const root = studio(page).locator('.sf-arrange-root[data-component="root"]');
    const before = await root.evaluate((element) => element.querySelector(":scope > *")?.className);
    const ids = (await frames(page)).filter((id): id is string => !!id && id !== "root");
    const bar = studio(page).locator(`.sf-arrange-frame[data-component="${ids.at(-1)}"] > .sf-arrange-bar`);
    await bar.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const from = (await bar.boundingBox())!;
    await page.mouse.move(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    const box = (await root.boundingBox())!;
    const y = Math.max(box.y + 20, Math.min(box.y + box.height - 20, page.viewportSize()!.height / 2));
    await page.mouse.move(box.x + 4, y, { steps: 12 });
    // Longer than the rest that used to turn it into a column.
    await page.waitForTimeout(900);
    await expect(page.locator(".sf-arrange-mark-half")).toHaveCount(0);
    await page.mouse.up();
    await expect(studio(page).locator(".sf-arrange-frame[data-component=page-content]")).toHaveCount(0);
    expect(await root.evaluate((element) => element.querySelector(":scope > *")?.className)).toBe(before);
  });
});

test.describe("App components in the Components area", () => {
  test("AnalyticsChat draws its Conversations panel only when the part is switched on @phone", async ({ page }) => {
    await open(page, "catalog");
    await page.goto("/?source=retail&component=AnalyticsChat#catalog");
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview.getByRole("textbox", { name: "Message" })).toBeVisible();
    const parts = page.getByRole("region", { name: "Parts" });
    const sessions = parts.getByRole("checkbox", { name: /Saved conversations/ });
    await expect(sessions).toBeChecked();
    await expect(preview.getByRole("button", { name: "Conversations" })).toBeVisible();

    await sessions.uncheck();
    await expect(preview.getByRole("button", { name: "Conversations" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Code" })).not.toContainText("sessions={sessions}");

    await sessions.check();
    await expect(preview.getByRole("button", { name: "Conversations" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Code" })).toContainText("sessions={sessions}");
  });
});
