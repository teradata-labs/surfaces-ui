import { type Page, expect, test } from "@playwright/test";
import { navTo, openRecipe } from "./recipes.js";

// The compute setup recipe's page (apps/recipes/src/compute-setup): set up a compute, approved first, over the account's
// credit limit and then within it; change one's settings; and delete one, which must be suspended first.
const approve = async (page: Page, reason?: string) => {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (reason) {
    await dialog.getByLabel(/^Reason/).fill(reason);
    const word = dialog.getByLabel(/Type/);
    if (await word.isVisible()) await word.fill("confirm");
  }
  return dialog;
};
const allow = (page: Page) => page.getByRole("dialog").getByRole("button").filter({ hasNotText: /^cancel$/i }).last();

for (const mode of ["light", "dark"] as const) {
  test(`a compute is set up within the credit limit, reconfigured, suspended and deleted, ${mode}${mode === "light" ? " @phone" : ""}`, async ({ page }, info) => {
    const { look, errors } = await openRecipe(page, info, "compute-setup", mode);
    const body = page.locator("body");
    await expect(body).toContainText("3 rows");
    await expect(body).toContainText(/Running\s*2/);
    await look("list");

    await page.getByRole("button", { name: "Set up compute" }).last().click();
    await expect(page.getByRole("spinbutton", { name: /Suspend after idle/ })).toHaveValue("10");
    await page.getByRole("textbox", { name: /^Name/ }).fill("Ad hoc XL");
    await page.getByRole("combobox", { name: /^Size/ }).selectOption("XL");
    await page.getByRole("spinbutton", { name: /^Most clusters/ }).fill("2");
    await page.getByRole("button", { name: "Create compute" }).click();
    // The name is refused at its field before anyone is asked.
    await expect(body).toContainText("Not in the expected format.");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("textbox", { name: /^Name/ }).fill("adhoc-xl");
    await page.getByRole("button", { name: "Create compute" }).click();
    const asked = await approve(page);
    await expect(asked).toContainText("adhoc-xl");
    await expect(asked).toContainText("uses credits from the moment it starts");
    await look("approve");
    await allow(page).click();
    await expect(body).toContainText("That needs up to 32 credits an hour, and running compute already uses up to 20 of the account's 48.");
    expect(new URL(page.url()).hash).toBe("#/new");
    await expect(page.getByRole("textbox", { name: /^Name/ })).toHaveValue("adhoc-xl");
    await look("over-limit");

    await page.getByRole("spinbutton", { name: /^Most clusters/ }).fill("1");
    await page.getByRole("button", { name: "Create compute" }).click();
    await approve(page);
    await allow(page).click();
    await expect(page).toHaveURL(/#\/compute\/adhoc-xl$/);
    await expect(body).toContainText(/Credits an hour, at most\s*16/);

    await navTo(page, "Compute");
    await expect(body).toContainText("4 rows");
    await page.getByRole("grid", { name: "Compute" }).getByRole("row", { name: /^reporting/ }).click();
    await expect(page.getByRole("heading", { name: "reporting" })).toBeVisible();
    await page.getByRole("combobox", { name: /^Size/ }).selectOption("L");
    await page.getByRole("spinbutton", { name: /^Most clusters/ }).fill("2");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(body).toContainText("Saved reporting.");
    await look("configured");

    // Deleting cannot be undone: it asks for a reason and the word, and the platform refuses a running compute.
    await page.getByRole("button", { name: "Delete compute" }).click();
    await approve(page, "No longer needed.");
    await allow(page).click();
    await expect(body).toContainText("reporting is running. Suspend it first");
    await page.getByRole("button", { name: "Suspend", exact: true }).click();
    await expect(body).toContainText("It is suspended and costs nothing");
    await page.getByRole("button", { name: "Delete compute" }).click();
    await approve(page, "No longer needed.");
    await allow(page).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(body).toContainText("3 rows");
    expect(errors).toEqual([]);
  });
}
