// @vitest-environment jsdom
import { validateApp, validateAppData } from "@surfaces-ui/document";
import { appOperationChecks } from "@surfaces-ui/spec";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Shop } from "./App.js";
import { shopApp } from "./shopApp.js";
import { shopCatalog } from "./catalog.js";
import { TEST_CARDS, shopBackend } from "./shop.js";

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

const checkout = { name: "Rosa Moreau", email: "rosa@example.com", address: "12 Harbour Road", city: "Portland", postcode: "97201", expiry: "12/30", cvc: "123" };
const placed = async (shop: ReturnType<typeof shopBackend>, card: string) => {
  const answer = await shop.operations.run({ operationId: "place-order", args: { ...checkout, card_number: card } });
  return { status: answer.status, message: answer.message };
};

describe("a storefront as one app document", () => {
  it("passes validateApp with the shop's operations, and every query names columns the data has", async () => {
    const shop = shopBackend();
    const { operations } = await shop.operations.listOperations({});
    expect(validateApp(shopApp, shopCatalog, appOperationChecks(operations))).toEqual([]);
    // With something in the cart and an order placed, every table has rows, so every column is checked.
    await shop.operations.run({ operationId: "add-to-cart", args: { product_id: "101", quantity: 1 } });
    await placed(shop, "4242 4242 4242 4242");
    await shop.operations.run({ operationId: "add-to-cart", args: { product_id: "102", quantity: 1 } });
    const report = await validateAppData(shopApp, shopCatalog, shop.dataSource);
    expect(report.problems).toEqual([]);
    expect(report.skipped).toEqual([]);
  });

  it("keeps the shop's rules on its own side: stock, codes, and test cards only", async () => {
    const shop = shopBackend();
    const add = (product_id: string, quantity: number) => shop.operations.run({ operationId: "add-to-cart", args: { product_id, quantity } });
    expect((await placed(shop, TEST_CARDS.works)).message).toBe("Your cart is empty, so there is nothing to order.");
    expect((await add("107", 5)).message).toBe("Only 3 left of the Alpine hiking boot.");
    await add("101", 3);
    expect((await shop.operations.run({ operationId: "apply-promo", args: { code: "FREESTUFF" } })).message).toBe("FREESTUFF is not a code this shop knows.");
    await shop.operations.run({ operationId: "apply-promo", args: { code: "welcome10" } });
    // 3 × $132.30, 10% off, free shipping over $100, 8% tax.
    expect(shop.cart()).toMatchObject({ items: 3, subtotal: 396.9, discount: -39.69, shipping: 0, tax: 28.58, total: 385.79 });
    expect((await placed(shop, "4000 0000 0000 0002")).message).toBe("The card was declined. Nothing was charged. Try test card 4242 4242 4242 4242.");
    expect((await placed(shop, "4111 1111 1111 1111")).message).toMatch(/test mode and takes only its test cards/);
    // A card number that is not a number is refused at its field before the shop's code runs.
    const wrong = await shop.operations.run({ operationId: "place-order", args: { ...checkout, card_number: "abcd" } });
    expect(wrong.errors.map((e) => e.field)).toEqual(["card_number"]);
    expect(shop.orders()).toHaveLength(0);
    expect(await placed(shop, "4242 4242 4242 4242")).toMatchObject({ message: "Order SO-1001 placed." });
    // Only the last four digits are kept.
    expect(JSON.stringify(shop.orders())).not.toContain("4242424242424242");
    expect(shop.orders()[0]).toMatchObject({ card: "Test card ending 4242", total: 385.79, items: 3 });
    expect(shop.cart().items).toBe(0);
  });

  it("adds to the cart from the product page and places the order from checkout", async () => {
    const shop = shopBackend();
    const { operations } = await shop.operations.listOperations({});
    window.location.hash = "#/products/101";
    render(<Shop dataSource={shop.dataSource} operations={shop.operations} operationDefinitions={operations} />);
    const live = () => document.querySelector(".sf-app-live")!.textContent!.trim();
    await screen.findByRole("heading", { name: "Harbor rain jacket" });
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity/ }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    await waitFor(() => expect(live()).toBe("Added 2 × Harbor rain jacket to your cart."));
    expect(shop.cart().items).toBe(2);

    window.location.hash = "#/checkout";
    await screen.findByRole("heading", { name: "Checkout" });
    const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
    fill(/^Full name/, checkout.name);
    fill(/^Email/, checkout.email);
    fill(/^Address/, checkout.address);
    fill(/^City/, checkout.city);
    fill(/^Postcode/, checkout.postcode);
    fill(/^Card number/, "4242 4242 4242 4242");
    fill(/^Expiry/, checkout.expiry);
    fill(/^Security code/, checkout.cvc);
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    // `then` moves on to the order the operation made.
    await screen.findByRole("heading", { name: "Thank you, Rosa Moreau" }, { timeout: 5000 });
    expect(window.location.hash).toBe("#/orders/SO-1001");
    expect(screen.getByText("Test card ending 4242")).toBeTruthy();
  });
});
