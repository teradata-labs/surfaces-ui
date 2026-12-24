import { type Page, expect, test } from "@playwright/test";
import { axeViolations, open } from "./helpers.js";

const log = (page: Page) => page.getByRole("log", { name: "Conversation" });
const panels = (page: Page) => page.getByRole("group", { name: "Chat panels" });
const rail = (page: Page) => page.getByRole("toolbar", { name: "Chat panels: show or hide panels" });

test.describe("Analytics chat", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "chat");
    await expect(page.getByRole("textbox", { name: "Message" })).toBeVisible();
  });

  test("a suggestion draws a live chart in the reply and says who answered @phone", async ({ page }) => {
    await page.getByRole("group", { name: "Suggestions" }).getByRole("button", { name: "Chart revenue by month" }).click();
    await expect(log(page).getByRole("article").filter({ hasText: "You said:" })).toContainText("Chart revenue by month");
    const reply = log(page).getByRole("article").filter({ hasText: "The agent replied:" });
    await expect(reply.getByRole("img", { name: /(stacked [a-z]+|bar|line|area|scatter|pie|heatmap|funnel|treemap|sankey) chart(?: of |, \d)/i })).toBeVisible();
    await expect(reply.getByText(/^Answered by scripted demo/)).toBeVisible();
  });

  test("a reply's toolbar rates it, and its help chat explains and hands work back unsent @phone", async ({ page }) => {
    await page.getByRole("group", { name: "Suggestions" }).getByRole("button", { name: "Chart revenue by month" }).click();
    const tools = log(page).getByRole("toolbar", { name: "About this reply" });
    await tools.getByRole("button", { name: "Good reply" }).click();
    await expect(tools.getByRole("button", { name: "Good reply" })).toHaveAttribute("aria-pressed", "true");

    await tools.getByRole("button", { name: "Ask about this reply" }).click();
    const help = page.getByRole("dialog", { name: "Help with this reply" });
    const question = help.getByRole("textbox", { name: "Question about this reply" });
    await expect(question).toBeFocused();
    await question.fill("Break it down by region");
    await page.keyboard.press("Enter");
    const suggested = help.getByRole("group", { name: "Suggested for the main chat" });
    await expect(suggested).toBeVisible();
    await expect(help.getByText(/^Answered by scripted guide/)).toBeVisible();
    // The conversation itself has one question and one reply still.
    await expect(log(page).getByRole("article")).toHaveCount(2);
    // Checked from the top of the page: where a reply scrolled it to is not known (see this folder's notes).
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await axeViolations(page)).toEqual([]);

    await suggested.getByRole("button", { name: "Continue in chat" }).click();
    await expect(help).toBeHidden();
    await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("Break it down by region");
    await expect(log(page).getByRole("article")).toHaveCount(2);

    // The help chat was kept with the reply; Escape closes it and gives focus back to its button.
    const again = tools.getByRole("button", { name: /^Ask about this reply, with your earlier questions/ });
    await again.click();
    await expect(help.getByText("Break it down by region").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(help).toBeHidden();
    await expect(again).toBeFocused();
  });

  test("Enter sends what was typed, and Send waits for words", async ({ page }) => {
    const send = page.getByRole("button", { name: "Send" });
    await expect(send).toBeDisabled();
    await page.getByRole("textbox", { name: "Message" }).fill("Show the data model");
    await expect(send).toBeEnabled();
    await page.keyboard.press("Enter");
    await expect(log(page).getByRole("article").filter({ hasText: "You said:" })).toContainText("Show the data model");
    await expect(log(page).getByRole("group", { name: "Data model" }).first()).toBeVisible();
  });

  test("panels open from the rail, move from their menu, and stay where they were put after a reload", async ({ page }) => {
    await rail(page).getByRole("button", { name: "Data" }).click();
    const data = panels(page).getByRole("region", { name: "Data", exact: true });
    await expect(data).toBeVisible();

    await panels(page).getByRole("button", { name: "Move Data" }).click();
    await page.getByRole("menuitem", { name: "To a new column on the left" }).click();
    await expect(panels(page).getByRole("status").last()).toHaveText(/Data is now in column 1 of 2/);

    // The panels' headings in the order they are drawn, left to right.
    const order = async () => (await panels(page).getByRole("heading", { level: 3 }).allTextContents()).filter((t) => t === "Chat" || t === "Data");
    const before = await order();
    expect(before.indexOf("Data")).toBeLessThan(before.indexOf("Chat"));

    await page.reload();
    await expect(panels(page).getByRole("region", { name: "Data", exact: true })).toBeVisible();
    expect(await order()).toEqual(before);
  });
});
