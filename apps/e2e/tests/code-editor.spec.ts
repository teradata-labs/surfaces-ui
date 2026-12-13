import { type Page, expect, test } from "@playwright/test";
import { axeViolations, open } from "./helpers.js";

const editor = (page: Page) => page.getByRole("textbox", { name: "SQL editor" });
const text = (page: Page) => page.locator(".sf-editor .cm-line").allInnerTexts().then((lines) => lines.join("\n"));
const box = (page: Page) => page.getByRole("textbox", { name: "Describe the query you want, or a change to this one" });

async function write(page: Page, sql: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(sql);
}

test.describe("Help in the SQL editor", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "workbench");
    await expect(page.getByRole("grid", { name: "Query result" })).toBeVisible();
  });

  test("a query is written from a description, and one press puts back what was there @phone", async ({ page }) => {
    const before = await text(page);
    // The rules need the tables' names, which are read after the page opens.
    await expect(async () => {
      await box(page).fill("count orders by channel");
      await page.getByRole("button", { name: "Write", exact: true }).click();
      await expect.poll(() => text(page), { timeout: 2000 }).toContain("GROUP BY channel");
    }).toPass();
    await expect(page.getByText(/^Answered by Demo rules/)).toBeVisible();
    await page.getByRole("button", { name: "Undo the change" }).click();
    await expect.poll(() => text(page)).toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await axeViolations(page)).toEqual([]);
  });

  test("a suggestion is greyed after a pause and Tab takes it", async ({ page }) => {
    await write(page, "SELECT count(order_id");
    // The editor closes its own brackets: take that one away, so there is something to suggest.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Delete");
    await expect(page.getByText(/^Suggested by Demo rules.*Press Tab to take it/)).toBeAttached();
    expect(await editor(page).locator("[aria-hidden]").last().innerText()).toBe(")");
    await page.keyboard.press("Tab");
    await expect(page.getByText(/^Suggested by/)).toHaveCount(0);
    expect(await text(page)).toBe("SELECT count(order_id)");
  });

  test("Format lays the query out, and one undo takes it back", async ({ page }) => {
    await write(page, "select store_id, count(*) from orders group by store_id");
    const before = await text(page);
    await page.getByRole("button", { name: "Format" }).click();
    await expect.poll(async () => (await text(page)).split("\n").length).toBeGreaterThan(3);
    await editor(page).click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => text(page)).toBe(before);
  });

  test("each query keeps its own text, and the runs are kept to use again", async ({ page }) => {
    const first = await text(page);
    await page.getByRole("button", { name: "New query" }).click();
    await expect(page.getByText(/^Nothing has run in/)).toBeVisible();
    await write(page, "SELECT channel FROM orders");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(page.getByRole("grid", { name: "Query result" }).getByRole("columnheader", { name: /^channel/ })).toBeVisible();
    await page.getByRole("group", { name: "Queries" }).getByRole("button", { pressed: false }).first().click();
    await expect.poll(() => text(page)).toBe(first);
    await page.locator("summary", { hasText: "History" }).click();
    await page.getByRole("button", { name: "Put this query in the editor: SELECT channel FROM orders" }).click();
    await expect.poll(() => text(page)).toBe("SELECT channel FROM orders");
  });

  test("the editor is made taller by its handle and goes back to its text", async ({ page }) => {
    const handle = page.getByRole("separator", { name: "Height of SQL editor" });
    const height = () => page.locator(".sf-editor").evaluate((el) => el.getBoundingClientRect().height);
    const before = await height();
    await handle.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect.poll(height).toBeGreaterThan(before + 40);
    await page.keyboard.press("Enter");
    await expect.poll(height).toBe(before);
  });
});
