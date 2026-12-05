import { expect, test } from "@playwright/test";
import { navTo, openRecipe } from "./recipes.js";

// The web components recipe's page (apps/recipes/src/web-components): the MUI recipe's document drawn with plain
// custom elements in shadow DOM, the whole app itself one element (`<desk-app>`). Playwright's roles reach into open
// shadow roots as a screen reader does, so every step finds controls by their names.
for (const mode of ["light", "dark"] as const) {
  test(`an app drawn with web components adds a note and clears a flag after approval, ${mode}${mode === "light" ? " @phone" : ""}`, async ({ page }, info) => {
    const { look, live, errors } = await openRecipe(page, info, "web-components", mode);
    await expect(page.getByRole("heading", { name: "Add a note to an order" })).toBeVisible();
    // The order number is labelled, so a person reaches it by name; the label and box are inside <desk-field>.
    const order = page.getByRole("textbox", { name: /Order number/ });
    await order.fill("1002");
    await page.getByRole("textbox", { name: /^Note/ }).fill("Customer will call back after five.");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(live).toHaveText("Note added to order 1002.");
    await look("note-added");

    await order.fill("abc");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.getByText("Not in the expected format.")).toBeVisible();
    await expect(order).toHaveAttribute("aria-invalid", "true");
    await expect(order).toBeFocused();
    await look("refused");

    await navTo(page, "Review flags");
    await expect(page.getByRole("heading", { name: "Review flags" })).toBeVisible();
    await page.getByRole("textbox", { name: /Order number/ }).fill("1001");
    await page.getByRole("button", { name: "Clear flag" }).click();
    // A real modal <dialog>: the page behind it cannot be reached until it is answered.
    const dialog = page.getByRole("dialog", { name: "Clear flag?" });
    await expect(dialog.getByText("This cannot be undone.")).toBeVisible();
    await dialog.getByRole("textbox", { name: /Reason/ }).fill("Refund done.");
    await dialog.getByRole("textbox", { name: /confirm/ }).fill("confirm");
    await look("approve");
    await dialog.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(live).toHaveText("Cleared the flag on order 1001.");
    expect(errors).toEqual([]);
  });
}
