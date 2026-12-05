import { type DataSource, OperationError, type OperationSpec, memoryDataSource, memoryOperations } from "@surfaces-ui/data";

/** One product of the made-up shop. Every name, price and stock level here is invented. */
export type Product = {
  product_id: string;
  name: string;
  category: string;
  color: string;
  price: number;
  /** The price today: the sale price when it is on sale. */
  price_now: number;
  on_sale: boolean;
  percent_off: number;
  stock: number;
  featured: boolean;
  description: string;
};

const MADE_UP: [string, string, string, number, number, number, boolean, string][] = [
  ["Harbor rain jacket", "Jackets", "Navy", 189, 0.3, 14, true, "A light, fully taped shell that packs into its own pocket."],
  ["Summit down parka", "Jackets", "Black", 329, 0.4, 6, false, "Warm to minus twenty, with a hood that fits over a helmet."],
  ["Field quilted vest", "Jackets", "Olive", 119, 0.25, 22, false, "A quilted layer for cold mornings and long walks."],
  ["Coastline wool coat", "Jackets", "Camel", 279, 0, 9, true, "Double-faced wool, cut long, lined in recycled satin."],
  ["Trail running shoe", "Shoes", "Orange", 139, 0.2, 31, true, "A grippy outsole and a rock plate for rough trails."],
  ["City leather sneaker", "Shoes", "White", 129, 0, 40, false, "Full-grain leather on a cushioned cup sole."],
  ["Alpine hiking boot", "Shoes", "Brown", 219, 0.35, 3, false, "Waterproof leather with a stiff sole for steep ground."],
  ["Studio slip-on", "Shoes", "Grey", 79, 0.15, 18, false, "Knitted upper, no laces, made to be kicked off."],
  ["Commuter backpack", "Bags", "Black", 149, 0.2, 25, true, "A padded sleeve for a laptop and a pocket for everything else."],
  ["Weekend duffel", "Bags", "Green", 169, 0.3, 11, false, "Forty litres, a shoe pocket and handles that tuck away."],
  ["Market tote", "Bags", "Natural", 49, 0, 60, false, "Heavy canvas with a lined inner pocket."],
  ["Merino beanie", "Hats", "Red", 39, 0.25, 50, false, "Soft merino wool that does not itch."],
  ["Wide-brim sun hat", "Hats", "Sand", 59, 0, 17, true, "Packable, with a cord for windy days."],
  ["Fisherman sweater", "Knitwear", "Cream", 159, 0.3, 12, true, "A heavy cable knit in undyed wool."],
  ["Cashmere crew", "Knitwear", "Blue", 199, 0.2, 8, false, "Two-ply cashmere in a relaxed fit."],
  ["Ribbed cardigan", "Knitwear", "Rust", 129, 0, 15, false, "A long rib with horn buttons."],
];

/** The made-up catalogue: sixteen products in five categories, half of them on sale. */
export const sampleProducts = (): Product[] =>
  MADE_UP.map(([name, category, color, price, off, stock, featured, description], i) => ({
    product_id: String(101 + i),
    name,
    category,
    color,
    price,
    price_now: Math.round(price * (1 - off) * 100) / 100,
    on_sale: off > 0,
    percent_off: Math.round(off * 100),
    stock,
    featured,
    description,
  }));

/** Card numbers this shop takes. It is in test mode: no other number is accepted, and none is ever charged. */
export const TEST_CARDS = { works: "4242424242424242", declined: "4000000000000002" } as const;
const PROMO_CODES: Record<string, number> = { WELCOME10: 0.1 };
const money = (value: number) => Math.round(value * 100) / 100;

interface CartLine {
  product_id: string;
  quantity: number;
}
interface Order {
  order_id: string;
  name: string;
  email: string;
  ship_to: string;
  items: number;
  total: number;
  card: string;
  placed_at: string;
  lines: { product_id: string; name: string; quantity: number; line_total: number }[];
}

/**
 * The shop's backend, in memory: a `DataSource` that reads the products, the cart and the orders as they are now,
 * and the operations that change the cart and place an order. A page reads through one and writes through the
 * other, as it would against your own backend. One shopper, one cart.
 */
export function shopBackend(options: { now?: () => Date } = {}) {
  const products = sampleProducts();
  const byId = new Map(products.map((p) => [p.product_id, p]));
  let cart: CartLine[] = [];
  let promo = "";
  const orders: Order[] = [];
  const now = options.now ?? (() => new Date());

  const totals = () => {
    const lines = cart.map((line) => ({ ...line, product: byId.get(line.product_id)! }));
    const items = lines.reduce((sum, line) => sum + line.quantity, 0);
    const subtotal = money(lines.reduce((sum, line) => sum + line.quantity * line.product.price_now, 0));
    // The discount is negative, so it reads as money off wherever it is shown.
    const discount = -money(subtotal * (PROMO_CODES[promo] ?? 0));
    const shipping = items === 0 || subtotal + discount >= 100 ? 0 : 7.95;
    const tax = money((subtotal + discount) * 0.08);
    return { lines, items, subtotal, discount, shipping, tax, total: money(subtotal + discount + shipping + tax) };
  };
  // The tables the pages read. The memory source copies its rows when it is made, so it is made again after a change.
  const tables = () => {
    const t = totals();
    return {
      products,
      sale: products.filter((p) => p.on_sale),
      categories: [...new Set(products.map((p) => p.category))].map((category) => ({ category, products: products.filter((p) => p.category === category).length, first_product: products.find((p) => p.category === category)!.product_id })),
      cart_lines: t.lines.map(({ product, quantity }) => ({ product_id: product.product_id, name: product.name, color: product.color, quantity, price_now: product.price_now, line_total: money(quantity * product.price_now) })),
      cart: [{ cart: "current", items: t.items, subtotal: t.subtotal, discount: t.discount, promo: promo || "None", shipping: t.shipping, tax: t.tax, total: t.total }],
      orders: orders.map(({ lines: _lines, ...order }) => order),
      order_lines: orders.flatMap((order) => order.lines.map((line) => ({ order_id: order.order_id, ...line }))),
    };
  };
  let source = memoryDataSource({ tables: tables() });
  const changed = () => {
    source = memoryDataSource({ tables: tables() });
  };
  const dataSource = new Proxy({} as DataSource, { get: (_target, key) => (...args: unknown[]) => (source as unknown as Record<PropertyKey, (...a: unknown[]) => unknown>)[key]!(...args) });

  const product = (id: unknown) => {
    const found = byId.get(String(id));
    if (!found) throw new OperationError(`There is no product ${String(id)}.`);
    return found;
  };
  const inCart = (id: string) => cart.find((line) => line.product_id === id)?.quantity ?? 0;
  const put = (id: string, quantity: number) => {
    cart = quantity <= 0 ? cart.filter((line) => line.product_id !== id) : inCart(id) ? cart.map((line) => (line.product_id === id ? { ...line, quantity } : line)) : [...cart, { product_id: id, quantity }];
    changed();
  };
  const specs: OperationSpec[] = [
    {
      id: "add-to-cart",
      title: "Add to cart",
      description: "Puts a number of one product in the cart, as long as the shop has that many.",
      effect: "update",
      target: "shop.cart",
      args: [
        { name: "product_id", label: "Product", type: "text", required: true },
        { name: "quantity", label: "Quantity", type: "number", required: true, min: 1, max: 10 },
      ],
      refreshes: ["memory"],
      run: (args) => {
        const p = product(args.product_id);
        const want = inCart(p.product_id) + Number(args.quantity);
        if (want > p.stock) throw new OperationError(`Only ${p.stock} left of the ${p.name}${inCart(p.product_id) ? `, and ${inCart(p.product_id)} are in your cart` : ""}.`);
        put(p.product_id, want);
        return { affected: 1, message: `Added ${args.quantity} × ${p.name} to your cart.` };
      },
    },
    {
      id: "change-quantity",
      title: "Change quantity",
      description: "One more or one less of a product already in the cart; one less of the last one takes it out.",
      effect: "update",
      target: "shop.cart",
      args: [
        { name: "product_id", label: "Product", type: "text", required: true },
        { name: "by", label: "By", type: "number", required: true, min: -1, max: 1 },
      ],
      refreshes: ["memory"],
      run: (args) => {
        const p = product(args.product_id);
        const want = inCart(p.product_id) + Number(args.by);
        if (want > p.stock) throw new OperationError(`Only ${p.stock} left of the ${p.name}.`);
        put(p.product_id, want);
        return { affected: 1, message: want === 0 ? `Took the ${p.name} out of your cart.` : `${want} × ${p.name} in your cart.` };
      },
    },
    {
      id: "remove-from-cart",
      title: "Remove from cart",
      description: "Takes a product out of the cart.",
      effect: "update",
      target: "shop.cart",
      risk: "low",
      args: [{ name: "product_id", label: "Product", type: "text", required: true }],
      refreshes: ["memory"],
      run: (args) => {
        const p = product(args.product_id);
        put(p.product_id, 0);
        return { affected: 1, message: `Took the ${p.name} out of your cart.` };
      },
    },
    {
      id: "apply-promo",
      title: "Apply promo code",
      description: "Applies a promo code to the cart.",
      effect: "update",
      target: "shop.cart",
      args: [{ name: "code", label: "Promo code", type: "text", required: true, maxLength: 20 }],
      refreshes: ["memory"],
      run: (args) => {
        const code = String(args.code).trim().toUpperCase();
        if (!(code in PROMO_CODES)) throw new OperationError(`${code} is not a code this shop knows.`);
        promo = code;
        changed();
        return { affected: 1, message: `${code} applied: ${PROMO_CODES[code]! * 100}% off.` };
      },
    },
    {
      id: "place-order",
      title: "Place order",
      description: "Places an order for what is in the cart, paid by card. Test mode: only the shop's test cards are taken and nothing is charged.",
      effect: "create",
      target: "shop.orders",
      args: [
        { name: "name", label: "Full name", type: "text", required: true, maxLength: 80 },
        { name: "email", label: "Email", type: "text", required: true, pattern: "[^@\\s]+@[^@\\s]+\\.[^@\\s]+" },
        { name: "address", label: "Address", type: "text", required: true, maxLength: 120 },
        { name: "city", label: "City", type: "text", required: true, maxLength: 60 },
        { name: "postcode", label: "Postcode", type: "text", required: true, pattern: "[A-Za-z0-9 -]{3,10}" },
        { name: "card_number", label: "Card number", type: "text", required: true, pattern: "[0-9 ]{12,23}" },
        { name: "expiry", label: "Expiry", type: "text", required: true, pattern: "(0[1-9]|1[0-2])/[0-9]{2}" },
        { name: "cvc", label: "Security code", type: "text", required: true, pattern: "[0-9]{3,4}" },
      ],
      refreshes: ["memory"],
      run: (args) => {
        const t = totals();
        if (t.items === 0) throw new OperationError("Your cart is empty, so there is nothing to order.");
        for (const line of t.lines) if (line.quantity > line.product.stock) throw new OperationError(`Only ${line.product.stock} of the ${line.product.name} are left. Change your cart, then try again.`);
        const [month, year] = String(args.expiry).split("/").map(Number);
        const today = now();
        if (2000 + year! < today.getUTCFullYear() || (2000 + year! === today.getUTCFullYear() && month! < today.getUTCMonth() + 1)) throw new OperationError("That card has expired. Nothing was charged.");
        const card = String(args.card_number).replace(/\s/g, "");
        if (card === TEST_CARDS.declined) throw new OperationError("The card was declined. Nothing was charged. Try test card 4242 4242 4242 4242.");
        if (card !== TEST_CARDS.works) throw new OperationError("This shop is in test mode and takes only its test cards: use 4242 4242 4242 4242. No real card is charged.");
        const order_id = `SO-${1001 + orders.length}`;
        // The card number is never kept: only its last four digits.
        orders.push({
          order_id,
          name: String(args.name),
          email: String(args.email),
          ship_to: `${String(args.address)}, ${String(args.city)} ${String(args.postcode)}`,
          items: t.items,
          total: t.total,
          card: `Test card ending ${card.slice(-4)}`,
          placed_at: today.toISOString().slice(0, 16).replace("T", " "),
          lines: t.lines.map((line) => ({ product_id: line.product_id, name: line.product.name, quantity: line.quantity, line_total: money(line.quantity * line.product.price_now) })),
        });
        for (const line of t.lines) line.product.stock -= line.quantity;
        cart = [];
        promo = "";
        changed();
        return { affected: 1, result: { order_id }, message: `Order ${order_id} placed.` };
      },
    },
  ];
  const operations = memoryOperations({ operations: specs, actor: () => ({ id: "shopper", name: "Shopper" }) });
  return { dataSource, operations, cart: () => totals(), orders: () => orders };
}
