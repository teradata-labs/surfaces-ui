import { expect, test } from "@playwright/test";

// The bar across the top gives up room in two steps: what is at its end shrinks to icons, then the sections fold into
// the menu. Neither depends on a fixed width, so the test finds each step by narrowing the window.
test("the bar shrinks its end to icons before its sections fold, and opens out again", async ({ page: p }, info) => {
  test.skip(info.project.name !== "desktop", "the steps are found by resizing a desktop window");
  await p.setViewportSize({ width: 1440, height: 700 });
  await p.goto("/start/");
  const bar = p.locator(".sf-navbar");
  const sections = p.locator(".sf-navbar-sections");
  const menu = p.locator(".sf-navbar-menu");
  const github = p.locator(".shell-github", { hasText: "GitHub" });
  await expect(sections).toBeVisible();
  await expect(bar).not.toHaveAttribute("data-compact");
  const full = (await github.boundingBox())!.width;

  // Narrow until the end shrinks: the sections are still there, and nothing overlaps the brand.
  let width = 1440;
  while (width > 700 && (await bar.getAttribute("data-compact")) === null && !(await menu.isVisible())) {
    width -= 60;
    await p.setViewportSize({ width, height: 700 });
    await p.waitForTimeout(150);
  }
  await expect(bar).toHaveAttribute("data-compact", "true");
  await expect(sections).toBeVisible();
  expect((await github.boundingBox())!.width).toBeLessThan(full);
  // The link keeps its name for assistive technology while it shows only its mark.
  await expect(p.getByRole("link", { name: /GitHub/ }).first()).toBeVisible();
  const brand = (await p.locator(".sf-navbar-brand").boundingBox())!;
  const first = (await sections.locator("li").first().boundingBox())!;
  expect(first.x).toBeGreaterThanOrEqual(brand.x + brand.width - 1);

  // Narrower still, the sections fold into the menu.
  while (width > 500 && !(await menu.isVisible())) {
    width -= 60;
    await p.setViewportSize({ width, height: 700 });
    await p.waitForTimeout(150);
  }
  await expect(menu).toBeVisible();
  expect(width).toBeGreaterThan(768);
  expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

  // Wide again, it opens out all the way.
  await p.setViewportSize({ width: 1440, height: 700 });
  await expect(sections).toBeVisible();
  await expect(bar).not.toHaveAttribute("data-compact");
});
