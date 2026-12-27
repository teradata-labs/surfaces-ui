import { A2UI_VERSION, type AppDocument, type SurfaceComponent } from "@surfaces-ui/document";

const CATALOG = "urn:example:storefront:v1";
const text = (id: string, value: unknown, variant?: string): SurfaceComponent => ({ id, component: "Text", text: value, ...(variant ? { variant } : {}) });
const button = (id: string, label: unknown, action: unknown, extra: Record<string, unknown> = {}): SurfaceComponent[] => [{ id, component: "Button", child: `${id}-label`, action, ...extra }, text(`${id}-label`, label)];
const go = (to: string, values?: Record<string, unknown>) => ({ functionCall: { "@call": "navigate", args: { to, ...(values ? { values } : {}) } } });
const run = (operation: string, args: Record<string, unknown>, then?: unknown) => ({ functionCall: { "@call": "run", args: { operation, args, ...(then ? { then } : {}) } } });
const money = (path: string) => ({ "@call": "formatCurrency", args: { value: { "@path": path }, currency: "USD" } });
const page = (id: string, title: string, components: SurfaceComponent[], extra: Record<string, unknown> = {}) => ({ id, title, catalogId: CATALOG, a2ui: A2UI_VERSION, components, ...extra });

/**
 * One product card, drawn once per row of a `RowList`. Inside it a relative path reads the row's column: `name`,
 * `price_now`, and `product_id` for the picture's name and the product page it opens.
 */
const productCard = (prefix: string, sale: boolean): SurfaceComponent[] => [
  { id: `${prefix}-card`, component: "Card", child: `${prefix}-body` },
  { id: `${prefix}-body`, component: "Column", gap: 2, children: [`${prefix}-image`, `${prefix}-name`, `${prefix}-price`, ...(sale ? [`${prefix}-was`] : []), `${prefix}-view`] },
  { id: `${prefix}-image`, component: "Image", src: { "@call": "formatString", args: { value: "product-${product_id}" } }, alt: { "@call": "formatString", args: { value: "${name}, ${color}" } }, height: 180, fit: "cover" },
  text(`${prefix}-name`, { "@path": "name" }, "h3"),
  text(`${prefix}-price`, money("price_now")),
  ...(sale ? [text(`${prefix}-was`, { "@call": "formatString", args: { value: "Was $${price} · ${percent_off}% off" } }, "caption")] : []),
  ...button(`${prefix}-view`, { "@call": "formatString", args: { value: "View ${name}" } }, go("/products/[id]", { id: { "@path": "product_id" } })),
];

/**
 * The shop as one app document, with no code: a home page, a sale with filters, a category, a product, the cart,
 * checkout and the confirmation. It reads through the shop's `DataSource` (source `memory`) and changes the cart and
 * places the order only through the shop's operations.
 */
export const shopApp: AppDocument = {
  id: "storefront",
  title: "Northwind Outfitters",
  catalogId: CATALOG,
  a2ui: A2UI_VERSION,
  state: { saleFilters: { type: "array", default: [], keep: "session" } },
  nav: [
    { label: "Home", to: "/" },
    { label: "Sale", to: "/sale" },
    { label: "Cart", to: "/cart" },
  ],
  operations: ["add-to-cart", "change-quantity", "remove-from-cart", "apply-promo", "place-order"],
  pages: [
    {
      route: "/",
      page: page("home", "Home", [
        { id: "root", component: "Column", gap: 6, children: ["hero", "new-title", "new", "cat-title", "categories"] },
        { id: "hero", component: "SaleHero", eyebrow: "Winter sale", title: "Up to 40% off outerwear", text: "Jackets, boots and knitwear, while they last. Free shipping over $100.", level: 1, children: ["shop-sale"] },
        ...button("shop-sale", "Shop the sale", go("/sale"), { variant: "primary" }),
        text("new-title", "New this season", "h2"),
        { id: "new", component: "RowList", sourceId: "memory", sql: "SELECT * FROM products", filters: [{ column: "featured", op: "eq", values: [true] }], child: "new-card", label: "New this season", rowKey: "product_id", layout: "grid", pageSize: 8 },
        ...productCard("new", false),
        text("cat-title", "Shop by category", "h2"),
        { id: "categories", component: "RowList", sourceId: "memory", sql: "SELECT * FROM categories", child: "cat-card", label: "Categories", rowKey: "category", layout: "grid" },
        { id: "cat-card", component: "Card", child: "cat-body" },
        { id: "cat-body", component: "Column", gap: 2, children: ["cat-image", "cat-name", "cat-count", "cat-open"] },
        { id: "cat-image", component: "Image", src: { "@call": "formatString", args: { value: "category-${category}" } }, alt: "", height: 120, fit: "cover" },
        text("cat-name", { "@path": "category" }, "h3"),
        text("cat-count", { "@call": "formatString", args: { value: "${products} products" } }, "caption"),
        ...button("cat-open", { "@call": "formatString", args: { value: "Shop ${category}" } }, go("/category/[name]", { name: { "@path": "category" } })),
      ]),
    },
    {
      route: "/sale",
      page: page("sale", "Sale", [
        { id: "root", component: "Column", gap: 4, children: ["hero", "filters", "list"] },
        { id: "hero", component: "SaleHero", eyebrow: "Ends Sunday", title: "The winter sale", text: "Every price here is already reduced. Filter by category or colour.", level: 1 },
        { id: "filters", component: "FilterBar", sourceId: "memory", sql: "SELECT * FROM sale", filters: { "@path": "/app/saleFilters" }, columns: ["category", "color"] },
        { id: "list", component: "RowList", sourceId: "memory", sql: "SELECT * FROM sale", filters: { "@path": "/app/saleFilters" }, sorts: [{ column: "percent_off", desc: true }], child: "sale-card", label: "Products on sale", rowKey: "product_id", layout: "grid", emptyMessage: "Nothing on sale matches these filters." },
        ...productCard("sale", true),
      ]),
    },
    {
      route: "/category/[name]",
      page: page("category", "Category", [
        { id: "root", component: "Column", gap: 4, children: ["back", "heading", "list"] },
        { id: "back", component: "Link", text: "Home", url: "/" },
        text("heading", { "@path": "/@route/name" }, "h1"),
        { id: "list", component: "RowList", sourceId: "memory", sql: "SELECT * FROM products", filters: [{ column: "category", op: "eq", values: [{ "@path": "/@route/name" }] }], child: "cat-card", label: "Products", rowKey: "product_id", layout: "grid" },
        ...productCard("cat", false),
      ]),
    },
    {
      route: "/products/[id]",
      page: page(
        "product",
        "Product",
        [
          { id: "root", component: "Column", gap: 4, children: ["back", "top"] },
          { id: "back", component: "Link", text: "Back to the sale", url: "/sale" },
          { id: "top", component: "Grid", columns: 2, align: "start", children: ["image", "info"] },
          { id: "image", component: "Image", src: { "@call": "formatString", args: { value: "product-${/@route/id}" } }, alt: { "@call": "formatString", args: { value: "${/@record/page/name}, ${/@record/page/color}" } }, height: 420, fit: "cover" },
          { id: "info", component: "Column", gap: 3, children: ["badge", "name", "price", "was", "description", "facts", "qty", "add", "to-cart"] },
          { id: "badge", component: "Badge", text: { "@call": "formatString", args: { value: "Sale: ${/@record/page/percent_off}% off" } }, tone: "warning", visibleWhen: { path: "/@record/page/on_sale", equals: true } },
          text("name", { "@path": "/@record/page/name" }, "h1"),
          text("price", money("/@record/page/price_now"), "h2"),
          text("was", { "@call": "formatString", args: { value: "Was $${/@record/page/price}" } }, "caption"),
          text("description", { "@path": "/@record/page/description" }),
          {
            id: "facts",
            component: "KeyValue",
            items: [
              { label: "Category", value: { "@path": "/@record/page/category" } },
              { label: "Colour", value: { "@path": "/@record/page/color" } },
              { label: "In stock", value: { "@path": "/@record/page/stock" } },
            ],
          },
          { id: "qty", component: "NumberField", label: "Quantity", value: { "@path": "/qty" }, min: 1, max: 10, step: 1, required: true },
          ...button("add", "Add to cart", run("add-to-cart", { product_id: { "@path": "/@route/id" }, quantity: { "@path": "/qty" } }), { variant: "primary", requires: ["qty"] }),
          { id: "to-cart", component: "Link", text: "Go to your cart", url: "/cart" },
        ],
        { data: { qty: 1 }, record: { sourceId: "memory", sql: "SELECT * FROM products", key: { column: "product_id", value: { "@path": "/@route/id" } } } },
      ),
    },
    {
      route: "/cart",
      page: page(
        "cart",
        "Cart",
        [
          { id: "root", component: "Column", gap: 4, children: ["heading", "layout"] },
          text("heading", "Your cart", "h1"),
          { id: "layout", component: "Grid", columns: 2, widths: [2, 1], align: "start", children: ["lines", "summary"] },
          { id: "lines", component: "RowList", sourceId: "memory", sql: "SELECT * FROM cart_lines", child: "line", label: "Items in your cart", rowKey: "product_id", emptyMessage: "Your cart is empty." },
          { id: "line", component: "Card", child: "line-row" },
          { id: "line-row", component: "Row", align: "center", sizes: [{ fixed: 96 }, "fill", "hug"], children: ["line-image", "line-text", "line-actions"] },
          { id: "line-image", component: "Image", src: { "@call": "formatString", args: { value: "product-${product_id}" } }, alt: "", height: 96, fit: "cover" },
          { id: "line-text", component: "Column", gap: 1, children: ["line-name", "line-detail", "line-total"] },
          text("line-name", { "@path": "name" }, "h3"),
          text("line-detail", { "@call": "formatString", args: { value: "${color} · quantity ${quantity}" } }, "caption"),
          text("line-total", money("line_total")),
          { id: "line-actions", component: "Row", gap: 2, children: ["less", "more", "remove"] },
          ...button("less", "One less", run("change-quantity", { product_id: { "@path": "product_id" }, by: -1 })),
          ...button("more", "One more", run("change-quantity", { product_id: { "@path": "product_id" }, by: 1 })),
          ...button("remove", "Remove", run("remove-from-cart", { product_id: { "@path": "product_id" } })),
          { id: "summary", component: "Card", child: "summary-col" },
          { id: "summary-col", component: "Column", gap: 3, children: ["summary-title", "totals", "promo", "apply", "checkout"] },
          text("summary-title", "Summary", "h2"),
          {
            id: "totals",
            component: "KeyValue",
            items: [
              { label: "Items", value: { "@path": "/@record/page/items" } },
              { label: "Subtotal", value: money("/@record/page/subtotal") },
              { label: { "@call": "formatString", args: { value: "Promo (${/@record/page/promo})" } }, value: money("/@record/page/discount") },
              { label: "Shipping", value: money("/@record/page/shipping") },
              { label: "Tax", value: money("/@record/page/tax") },
              { label: "Total", value: money("/@record/page/total") },
            ],
          },
          { id: "promo", component: "TextField", label: "Promo code", value: { "@path": "/promo" }, help: "Try WELCOME10.", maxLength: 20, required: true },
          ...button("apply", "Apply code", run("apply-promo", { code: { "@path": "/promo" } }, { "@call": "setValue", args: { path: "/promo", value: "" } }), { requires: ["promo"] }),
          ...button("checkout", "Check out", go("/checkout"), { variant: "primary" }),
        ],
        { data: { promo: "" }, record: { sourceId: "memory", sql: "SELECT * FROM cart", key: { column: "cart", value: "current" } } },
      ),
    },
    {
      route: "/checkout",
      page: page(
        "checkout",
        "Checkout",
        [
          { id: "root", component: "Column", gap: 4, children: ["back", "heading", "layout"] },
          { id: "back", component: "Link", text: "Back to your cart", url: "/cart" },
          text("heading", "Checkout", "h1"),
          { id: "layout", component: "Grid", columns: 2, widths: [3, 2], align: "start", children: ["forms", "summary"] },
          { id: "forms", component: "Column", gap: 4, children: ["ship", "pay", "place"] },
          { id: "ship", component: "Card", child: "ship-col" },
          { id: "ship-col", component: "Column", gap: 3, children: ["ship-title", "name", "email", "address", "city-row"] },
          text("ship-title", "Shipping", "h2"),
          { id: "name", component: "TextField", label: "Full name", value: { "@path": "/checkout/name" }, required: true, maxLength: 80 },
          { id: "email", component: "TextField", label: "Email", value: { "@path": "/checkout/email" }, required: true, pattern: "[^@\\s]+@[^@\\s]+\\.[^@\\s]+", help: "Where the confirmation goes." },
          { id: "address", component: "TextField", label: "Address", value: { "@path": "/checkout/address" }, required: true, maxLength: 120 },
          { id: "city-row", component: "Row", children: ["city", "postcode"] },
          { id: "city", component: "TextField", label: "City", value: { "@path": "/checkout/city" }, required: true },
          { id: "postcode", component: "TextField", label: "Postcode", value: { "@path": "/checkout/postcode" }, required: true },
          { id: "pay", component: "Card", child: "pay-col" },
          { id: "pay-col", component: "Column", gap: 3, children: ["pay-title", "test-mode", "card", "card-row"] },
          text("pay-title", "Payment", "h2"),
          text("test-mode", "Test mode: no card is charged and only test cards are taken. Use 4242 4242 4242 4242 with any future date and any three digits; 4000 0000 0000 0002 is declined.", "caption"),
          { id: "card", component: "TextField", label: "Card number", value: { "@path": "/checkout/card" }, required: true, placeholder: "4242 4242 4242 4242", pattern: "[0-9 ]{12,23}" },
          { id: "card-row", component: "Row", children: ["expiry", "cvc"] },
          { id: "expiry", component: "TextField", label: "Expiry (MM/YY)", value: { "@path": "/checkout/expiry" }, required: true, placeholder: "12/30", pattern: "(0[1-9]|1[0-2])/[0-9]{2}" },
          { id: "cvc", component: "TextField", label: "Security code", value: { "@path": "/checkout/cvc" }, required: true, placeholder: "123", pattern: "[0-9]{3,4}" },
          ...button(
            "place",
            "Place order",
            run(
              "place-order",
              {
                name: { "@path": "/checkout/name" },
                email: { "@path": "/checkout/email" },
                address: { "@path": "/checkout/address" },
                city: { "@path": "/checkout/city" },
                postcode: { "@path": "/checkout/postcode" },
                card_number: { "@path": "/checkout/card" },
                expiry: { "@path": "/checkout/expiry" },
                cvc: { "@path": "/checkout/cvc" },
              },
              { "@call": "navigate", args: { to: "/orders/[id]", values: { id: { "@path": "/@run/place/result/order_id" } } } },
            ),
            { variant: "primary", requires: ["name", "email", "address", "city", "postcode", "card", "expiry", "cvc"] },
          ),
          { id: "summary", component: "Card", child: "summary-col" },
          { id: "summary-col", component: "Column", gap: 3, children: ["summary-title", "summary-lines", "totals"] },
          text("summary-title", "Order summary", "h2"),
          { id: "summary-lines", component: "RowList", sourceId: "memory", sql: "SELECT * FROM cart_lines", child: "summary-line", label: "Items", rowKey: "product_id", emptyMessage: "Your cart is empty." },
          { id: "summary-line", component: "Row", sizes: ["fill", "hug"], children: ["summary-line-name", "summary-line-total"] },
          text("summary-line-name", { "@call": "formatString", args: { value: "${quantity} × ${name}" } }),
          text("summary-line-total", money("line_total")),
          {
            id: "totals",
            component: "KeyValue",
            items: [
              { label: "Subtotal", value: money("/@record/page/subtotal") },
              { label: "Promo", value: money("/@record/page/discount") },
              { label: "Shipping", value: money("/@record/page/shipping") },
              { label: "Tax", value: money("/@record/page/tax") },
              { label: "Total", value: money("/@record/page/total") },
            ],
          },
        ],
        { record: { sourceId: "memory", sql: "SELECT * FROM cart", key: { column: "cart", value: "current" } } },
      ),
    },
    {
      route: "/orders/[id]",
      page: page(
        "confirmation",
        "Order placed",
        [
          { id: "root", component: "Column", gap: 4, children: ["badge", "heading", "intro", "cards", "continue"] },
          { id: "cards", component: "Grid", columns: 2, align: "start", children: ["facts-card", "lines-card"] },
          { id: "facts-card", component: "Card", child: "facts" },
          { id: "lines-card", component: "Card", child: "lines-col" },
          { id: "lines-col", component: "Column", gap: 3, children: ["lines-title", "lines"] },
          { id: "badge", component: "Badge", text: "Order placed", tone: "positive" },
          text("heading", { "@call": "formatString", args: { value: "Thank you, ${/@record/page/name}" } }, "h1"),
          text("intro", { "@call": "formatString", args: { value: "Order ${/@route/id} is on its way. A confirmation goes to ${/@record/page/email}." } }),
          {
            id: "facts",
            component: "KeyValue",
            items: [
              { label: "Order", value: { "@path": "/@route/id" } },
              { label: "Placed", value: { "@path": "/@record/page/placed_at" } },
              { label: "Ships to", value: { "@path": "/@record/page/ship_to" } },
              { label: "Paid with", value: { "@path": "/@record/page/card" } },
              { label: "Total", value: money("/@record/page/total") },
            ],
          },
          text("lines-title", "What you ordered", "h2"),
          { id: "lines", component: "RowList", sourceId: "memory", sql: "SELECT * FROM order_lines", filters: [{ column: "order_id", op: "eq", values: [{ "@path": "/@route/id" }] }], child: "line", label: "What you ordered", rowKey: "product_id" },
          { id: "line", component: "Row", sizes: ["fill", "hug"], children: ["line-name", "line-total"] },
          text("line-name", { "@call": "formatString", args: { value: "${quantity} × ${name}" } }),
          text("line-total", money("line_total")),
          ...button("continue", "Continue shopping", go("/"), { variant: "primary" }),
        ],
        { record: { sourceId: "memory", sql: "SELECT * FROM orders", key: { column: "order_id", value: { "@path": "/@route/id" } } } },
      ),
    },
  ],
};
