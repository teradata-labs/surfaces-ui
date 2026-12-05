import { expect, test } from "@playwright/test";
import { navTo, openRecipe } from "./recipes.js";

// The MUI recipe's page (apps/recipes/src/mui-components): an app document drawn with MUI, adding a note, a refusal at
// the field the server named, and a change that cannot be undone approved in MUI's dialog.
for (const mode of ["light", "dark"] as const) {
  test(`an app drawn with MUI adds a note and clears a flag after approval, ${mode}${mode === "light" ? " @phone" : ""}`, async ({ page }, info) => {
    const { look, live, errors } = await openRecipe(page, info, "mui-components", mode);
    await expect(page.getByRole("heading", { name: "Add a note to an order" })).toBeVisible();
    await page.getByRole("textbox", { name: /Order number/ }).fill("1002");
    await page.getByRole("textbox", { name: /^Note/ }).fill("Customer will call back after five.");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(live).toHaveText("Note added to order 1002.");
    await look("note-added");

    await page.getByRole("textbox", { name: /Order number/ }).fill("abc");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.getByText("Not in the expected format.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: /Order number/ })).toBeFocused();
    await look("refused");

    await navTo(page, "Review flags");
    await expect(page.getByRole("heading", { name: "Review flags" })).toBeVisible();
    await page.getByRole("textbox", { name: /Order number/ }).fill("1001");
    await page.getByRole("button", { name: "Clear flag" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("This cannot be undone.")).toBeVisible();
    await dialog.getByRole("textbox", { name: /Reason/ }).fill("Refund done.");
    await dialog.getByRole("textbox", { name: /confirm/ }).fill("confirm");
    await look("approve");
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(live).toHaveText("Cleared the flag on order 1001.");
    expect(errors).toEqual([]);
  });
}
