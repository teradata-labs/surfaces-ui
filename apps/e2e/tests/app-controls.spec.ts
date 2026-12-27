import { expect, test } from "@playwright/test";
import { axeViolations, settled } from "./helpers.js";

// The everyday controls (a dialog, fields, a menu, chips, cards, a notice, a prompt, toasts, a diff), each on its own
// page in the catalog: the keys in a real browser, axe, and no sideways scroll at phone width.
const page = (name: string) => `/?source=retail&component=${name}#catalog`;

const noSidewaysScroll = async (p: import("@playwright/test").Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

for (const name of ["Select", "Checkbox", "Switch", "ChoiceCards", "ChipGroup", "Notice", "PermissionPrompt", "DiffView"]) {
  test(`${name} passes axe and fits a phone @phone`, async ({ page: p }) => {
    await p.goto(page(name));
    await expect(p.getByText("The component itself, with the props and parts below")).toBeVisible();
    expect(await axeViolations(p)).toEqual([]);
    await noSidewaysScroll(p);
  });
}

test.describe("Dialog", () => {
  test("starts on its first field, keeps focus inside, closes on Escape and gives focus back @phone", async ({ page: p }) => {
    await p.goto(page("Dialog"));
    const opener = p.getByRole("button", { name: "Add a phone…" });
    await opener.click();
    const dialog = p.getByRole("dialog", { name: "Add a phone" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Name")).toBeFocused();
    await dialog.evaluate((d) => Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished)));
    expect(await axeViolations(p)).toEqual([]);
    for (let i = 0; i < 8; i++) {
      await p.keyboard.press("Tab");
      expect(await dialog.evaluate((d) => d.contains(document.activeElement) || document.activeElement === document.body)).toBe(true);
    }
    await p.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });
});

test.describe("MenuButton", () => {
  test("opens onto its first entry, moves with the arrows, and a choice closes it @phone", async ({ page: p }) => {
    await p.goto(page("MenuButton"));
    const button = p.getByRole("button", { name: /^Sort/ });
    await button.click();
    await expect(p.getByRole("radio", { name: "Newest first" })).toBeFocused();
    expect(await axeViolations(p)).toEqual([]);
    await p.keyboard.press("ArrowDown");
    await expect(p.getByRole("radio", { name: "Name" })).toBeFocused();
    await p.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toBeFocused();
    await expect(button).toContainText("Name");
    await button.click();
    await p.keyboard.press("Escape");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toBeFocused();
  });
});

test.describe("ChoiceCards and ChipGroup", () => {
  test("move the choice with the arrow keys from one tab stop", async ({ page: p }) => {
    await p.goto(page("ChoiceCards"));
    const first = p.getByRole("radio", { name: "Match the computer" });
    await first.focus();
    await p.keyboard.press("ArrowRight");
    await expect(p.getByRole("radio", { name: "Light", exact: true })).toBeChecked();
    await p.goto(page("ChipGroup"));
    await p.getByRole("radio", { name: "This week" }).focus();
    await p.keyboard.press("ArrowRight");
    await expect(p.getByRole("radio", { name: "This month" })).toBeChecked();
  });
});

test.describe("toasts and tooltips", () => {
  test("a toast is announced, offers Undo and can be dismissed; a tooltip shows on focus @phone", async ({ page: p }) => {
    await p.goto(page("ToastProvider"));
    await p.getByRole("button", { name: "Remove", exact: true }).click();
    const region = p.getByRole("region", { name: "Notifications" });
    await expect(region).toContainText("Removed “Pizza night”");
    // The toast comes in over a moment: its words are read once it is fully there.
    await settled(p);
    expect(await axeViolations(p)).toEqual([]);
    await region.getByRole("button", { name: "Undo" }).click();
    await expect(region).not.toContainText("Removed");
    await p.goto(page("Tooltip"));
    const button = p.getByRole("button", { name: "Copy link" });
    await button.focus();
    await expect(p.getByRole("tooltip")).toHaveText("Copies a link anyone can open");
    await p.keyboard.press("Escape");
    await expect(p.getByRole("tooltip")).toHaveCount(0);
    await expect(button).toBeFocused();
  });
});
