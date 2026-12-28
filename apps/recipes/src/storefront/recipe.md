# A storefront: home, sale, product, cart, checkout and confirmation

A whole shop as one app document: a home page with a sale banner, a sale list with filters, category and product pages, a cart with quantities and a promo code, checkout, and the order's confirmation. It is drawn with this library's components and one of the shop's own (the banner), reads through a `DataSource` and changes the cart and places the order only through the shop's operations. Every product, price and person in it is made up, and it is in test mode: it takes only test card numbers, charges nothing and keeps only a card's last four digits.

The catalog is this library's analytics catalog plus the banner, added with `extendCatalog`:

{{file: catalog.ts}}

The banner's renderer uses the theme's variables only, so it follows light, dark and every preset; product pictures are names (`product-103`) that the page turns into addresses, since an `Image` never loads what a document wrote. Here they are drawn as SVG; a real shop returns its CDN's address:

{{file: renderers.tsx}}

The backend. The pages read seven tables (`products`, `sale`, `categories`, `cart_lines`, `cart`, `orders`, `order_lines`) and change them through five operations. The rules are the shop's, on its side: stock, promo codes, totals, and which cards are taken. It is in memory here; on your own backend the tables are your queries and each operation is your handler:

{{file: shop.ts}}

The app. Product cards are a `RowList` whose child reads each row's columns (`name`, `price_now`, and `product_id` for the picture and the page it opens). The sale list is filtered by a `FilterBar` whose filters are app state kept for the session. The product, cart, checkout and confirmation pages each read one record (`record`): the product, the cart's totals, the order. Buttons inside a row run an operation with that row's key. Checkout's button waits for every field it `requires`, and on success moves on to the order it made (`then` reads `/@run/place/result/order_id`); a declined card leaves the person where they were, with what they typed:

{{file: shopApp.ts}}

The shell:

{{file: App.tsx}}

The test checks the document against the catalog and the shop's operations, and every query against the data (with an order placed, so no table is empty); holds the shop to its rules (stock, a code it does not know, a declined card, a real card refused, a card number at its field, only the last four digits kept); and in the page adds two jackets from the product page and places the order from checkout:

{{file: storefront.test.tsx}}

## In a browser

See it with `pnpm --filter @surfaces-ui/recipes exec vite src/storefront` (`?mode=dark` for dark). `apps/e2e/tests/storefront.spec.ts` walks it in Chromium on every change, at desktop width in light and dark and at phone width: home, the sale filtered to jackets, a product, two added, more than the shop has (refused), one more in the cart, an unknown code and then WELCOME10, a declined test card, then 4242 4242 4242 4242 and the confirmation, with axe's WCAG 2.2 AA checks and no console errors at each step. The pictures are taken by that test (`SURFACES_EVIDENCE_DIR=… pnpm e2e storefront`).

The home page, with the shop's banner and new products:

![The storefront's home page: a sale banner and six product cards](screenshots/home-desktop-light.png)

The sale, filtered to jackets, in light and dark:

![The sale list filtered to jackets: three products with their reduced prices](screenshots/sale-filtered-desktop-light.png)

![The same sale list in dark mode](screenshots/sale-filtered-desktop-dark.png)

A product, with two added:

![The Harbor rain jacket's page with its price, sale badge, quantity and Add to cart](screenshots/product-desktop-light.png)

The cart with WELCOME10 applied, at desktop and phone width:

![The cart: three jackets, a 10% promo, free shipping, tax and the total, $385.79](screenshots/cart-desktop-light.png)

![The same cart at phone width](screenshots/cart-phone-light.png)

A declined test card: the shopper stays on checkout with what they typed:

![Checkout with the message that the card was declined and nothing was charged](screenshots/declined-desktop-light.png)

The confirmation, with only the card's last four digits:

![The order confirmation: thank you, the order number, what was ordered and the total](screenshots/confirmation-desktop-light.png)
