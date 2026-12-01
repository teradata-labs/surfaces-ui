import { type Page, expect, test } from "@playwright/test";
import { axeViolations, open } from "./helpers.js";

const tiles = (page: Page) => page.getByRole("list", { name: "Icons", exact: true }).getByRole("button");
const search = (page: Page) => page.getByRole("searchbox", { name: "Search" });
const status = (page: Page) => page.getByRole("region", { name: "Find an icon" }).getByRole("status");

test.beforeEach(async ({ page }) => {
  await open(page, "icons");
  await expect(tiles(page).first()).toBeVisible();
});

test("icons are found by other words, category and source together, and the search is in the address @phone", async ({ page }) => {
  await expect(tiles(page)).toHaveCount(192);
  await search(page).fill("trash");
  await expect(status(page)).toHaveText("1 of 192 icons match.");
  await expect(tiles(page).first()).toContainText("remove");
  await search(page).fill("sql join");
  await expect(tiles(page)).toHaveCount(4);
  await page.getByRole("radiogroup", { name: "Icon source" }).getByText(/^Lucide/).click();
  await expect(page.getByText('No icon matches "sql join" from Lucide.')).toBeVisible();
  await expect(page).toHaveURL(/q=sql\+join&from=lucide/);
  await page.reload();
  await expect(status(page)).toHaveText("0 of 192 icons match.");
  await page.getByRole("button", { name: "Show all icons" }).click();
  await expect(tiles(page)).toHaveCount(192);
  await expect(search(page)).toBeFocused();
  await page.getByRole("combobox", { name: "Category" }).selectOption({ label: "Status and safety" });
  await expect(status(page)).toHaveText(/^\d\d of 192 icons match\.$/);
});

test("the icons are one tab stop, the arrows move between them, and Escape gives focus back", async ({ page }) => {
  expect(await tiles(page).evaluateAll((all) => all.filter((one) => (one as HTMLElement).tabIndex === 0).length)).toBe(1);
  await tiles(page).first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tiles(page).nth(1)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const below = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.iconName);
  await page.keyboard.press("ArrowUp");
  await expect(tiles(page).nth(1)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: below, exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`icon=${below}`));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(`[data-icon-name="${below}"]`)).toBeFocused();
  await expect(page).not.toHaveURL(/icon=/);
  await page.keyboard.press("End");
  await expect(tiles(page).last()).toBeFocused();
});

test("an icon's details have its code in every form, each copied and said so @phone", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator('[data-icon-name="left-join"]').click();
  const dialog = page.getByRole("dialog", { name: "left-join", exact: true });
  await expect(dialog.getByRole("button", { name: "Copy" })).toHaveCount(2);
  for (const [form, holds] of [
    ["React", 'import { Icon, leftJoinIcon } from "@surfaces-ui/icons";'],
    ["A2UI", '"component": "Icon"'],
    ["json-render", '"type": "Icon"'],
    ["JSX", '<Ui.Icon name="left-join"'],
    ["SVG", 'stroke-width="1.6"'],
  ] as const) {
    await dialog.getByRole("radiogroup", { name: "Write it as" }).getByText(form, { exact: true }).click();
    if (browserName !== "chromium") continue;
    const copy = dialog.getByRole("button", { name: "Copy" }).first();
    await expect(copy).toHaveAttribute("aria-live", "polite");
    await copy.click();
    await expect(dialog.getByRole("button", { name: "Copied" }).first()).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(holds);
  }
  expect(await axeViolations(page)).toEqual([]);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-icon-name="left-join"]')).toBeFocused();
});

test("an icon opens from its address, and one that does not exist opens nothing", async ({ page }) => {
  await open(page, "icons?icon=pivot");
  await expect(page.getByRole("dialog", { name: "pivot", exact: true })).toBeVisible();
  await open(page, "icons?icon=unicorn");
  await expect(tiles(page).first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a copy the browser refuses is said, and the code is left selected @phone", async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("refused")) }, configurable: true }));
  await page.locator('[data-icon-name="left-join"]').click();
  const dialog = page.getByRole("dialog", { name: "left-join", exact: true });
  await dialog.getByRole("button", { name: "Copy" }).first().click();
  await expect(dialog.getByRole("alert")).toContainText("Could not copy");
  expect(await page.evaluate(() => getSelection()!.toString())).toContain("leftJoinIcon");
  expect(await axeViolations(page)).toEqual([]);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
