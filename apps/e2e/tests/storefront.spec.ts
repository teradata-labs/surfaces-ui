import { expect, test } from "@playwright/test";
import { navTo, openRecipe } from "./recipes.js";

// The storefront recipe's page (apps/recipes/src/storefront): home to confirmation, and what goes wrong on the way. The
// shop runs in memory in the page and takes only test cards; every total here was worked out by hand.
for (const mode of ["light", "dark"] as const) {
  test(`a shopper finds a jacket on sale, buys two with a code and a test card, and gets the confirmation, ${mode}${mode === "light" ? " @phone" : ""}`, async ({ page }, info) => {
    const { look, live, errors } = await openRecipe(page, info, "storefront", mode);
    const body = page.locator("body");
    await expect(page.getByRole("heading", { level: 2, name: "Up to 40% off outerwear" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^View / })).toHaveCount(6);
    await look("home");

    await page.getByRole("button", { name: "Shop the sale", exact: true }).click();
    await expect(page.getByRole("button", { name: /^View / })).toHaveCount(11);
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await page.getByLabel("Column").selectOption("category");
    await page.getByLabel("Comparison").selectOption({ label: "is" });
    await page.getByLabel("Value").fill("Jackets");
    await page.getByRole("button", { name: "Add filter" }).click();
    await expect(page.getByRole("button", { name: /^View / })).toHaveCount(3);
    await look("sale-filtered");

    await page.getByRole("button", { name: "View Harbor rain jacket" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Harbor rain jacket" })).toBeVisible();
    await expect(body).toContainText("Sale: 30% off");
    await page.getByRole("spinbutton", { name: /Quantity/ }).fill("2");
    await page.getByRole("button", { name: "Add to cart", exact: true }).click();
    await expect(live).toHaveText("Added 2 × Harbor rain jacket to your cart.");
    await look("product");

    // More than the shop has is refused by the shop, and nothing is added.
    await page.goto(page.url().replace(/#.*$/, "#/products/107"));
    await expect(page.getByRole("heading", { level: 2, name: "Alpine hiking boot" })).toBeVisible();
    await page.getByRole("spinbutton", { name: /Quantity/ }).fill("5");
    await page.getByRole("button", { name: "Add to cart", exact: true }).click();
    await expect(body).toContainText("Only 3 left of the Alpine hiking boot.");

    await navTo(page, "Cart");
    await expect(page.getByRole("button", { name: "Remove", exact: true })).toHaveCount(1);
    await page.getByRole("button", { name: "One more" }).first().click();
    await expect(live).toContainText("3 × Harbor rain jacket in your cart");
    await page.getByRole("textbox", { name: /Promo code/ }).fill("FREESTUFF");
    await page.getByRole("button", { name: "Apply code", exact: true }).click();
    await expect(body).toContainText("FREESTUFF is not a code this shop knows.");
    await page.getByRole("textbox", { name: /Promo code/ }).fill("welcome10");
    await page.getByRole("button", { name: "Apply code", exact: true }).click();
    // 3 × $132.30 = $396.90; 10% off is $39.69; shipping free over $100; 8% tax on $357.21 is $28.58.
    await expect(body).toContainText("Promo (WELCOME10)");
    await expect(body).toContainText("-$39.69");
    await expect(body).toContainText("$385.79");
    await expect(page.getByRole("textbox", { name: /Promo code/ })).toHaveValue("");
    await look("cart");

    await page.getByRole("button", { name: "Check out", exact: true }).click();
    await expect(body).toContainText("Order summary");
    const field = (name: string) => page.getByRole("textbox", { name: new RegExp(`^${name}`) });
    await field("Full name").fill("Rosa Moreau");
    await field("Email").fill("rosa@example.com");
    await field("Address").fill("12 Harbour Road");
    await field("City").fill("Portland");
    await field("Postcode").fill("97201");
    await field("Card number").fill("4000 0000 0000 0002");
    await field("Expiry").fill("12/30");
    await field("Security code").fill("123");
    await page.getByRole("button", { name: /^Place order/ }).click();
    await expect(body).toContainText("The card was declined. Nothing was charged.");
    expect(new URL(page.url()).hash).toBe("#/checkout");
    await look("declined");

    await field("Card number").fill("4242 4242 4242 4242");
    await page.getByRole("button", { name: /^Place order/ }).click();
    await expect(page.getByRole("heading", { name: "Thank you, Rosa Moreau" })).toBeVisible();
    expect(new URL(page.url()).hash).toBe("#/orders/SO-1001");
    await expect(body).toContainText("Test card ending 4242");
    await expect(body).not.toContainText("4242 4242");
    await expect(body).toContainText("$385.79");
    await look("confirmation");
    expect(errors).toEqual([]);
  });
}
