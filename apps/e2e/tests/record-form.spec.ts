import { expect, test } from "@playwright/test";
import { axeViolations } from "./helpers.js";

// The record form on its Components page: a form for a new record, whose fields come from an operation the
// playground defines in memory. Everything here is done with the keyboard alone.
test.describe("Record form", () => {
  test("fills, fails, fixes and saves with no pointer @phone", async ({ page }) => {
    await page.goto("/catalog/RecordForm/?source=retail");
    const preview = page.getByRole("region", { name: "Preview" });
    const form = preview.getByRole("form", { name: "Ticket" });
    const subject = form.getByRole("textbox", { name: /Subject/ });
    await expect(subject).toBeVisible();
    // The fields are the operation's: a required choice and a date came with it, and nothing on the page lists them.
    await expect(form.getByRole("radiogroup", { name: /Priority/ })).toBeVisible();

    // Fill one field and press Enter: two things are wrong, so nothing is sent and the list of them takes focus.
    await subject.focus();
    await page.keyboard.press("Enter");
    const problems = form.getByRole("group", { name: "There are 2 problems" });
    await expect(problems).toBeFocused();
    await expect(form.getByRole("status")).toHaveText("Not saved: 2 fields need attention.");
    await expect(subject).toHaveAttribute("aria-invalid", "true");
    expect(await axeViolations(page)).toEqual([]);

    // The first link in the list goes to its field. Fix it: one problem is left, and focus goes straight to it.
    await page.keyboard.press("Tab");
    await expect(form.getByRole("link", { name: "Subject: Subject is required." })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(subject).toBeFocused();
    await page.keyboard.type("Projector will not start");
    await expect(subject).not.toHaveAttribute("aria-invalid", "true");
    await page.keyboard.press("Enter");
    await expect(form.getByRole("status")).toHaveText("Not saved: one field needs attention.");
    await expect(problems).toHaveCount(0);
    const low = form.getByRole("radio", { name: "low" });
    await expect(low).toBeFocused();
    await expect(form.getByText("Priority is required.")).toBeVisible();

    // Fix that with the arrow keys, Tab to the button and press it: saved, and said.
    await page.keyboard.press("ArrowRight");
    await expect(form.getByRole("radio", { name: "normal" })).toBeChecked();
    for (let i = 0; i < 6 && !(await form.getByRole("button", { name: "Add ticket" }).evaluate((button) => button === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(form.getByRole("button", { name: "Add ticket" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(form.getByText("Checked and accepted. The playground keeps nothing.")).toBeVisible();
    // Saved: the draft is gone, so the form is empty again.
    await expect(subject).toHaveValue("");
    expect(await axeViolations(page)).toEqual([]);
  });
});
