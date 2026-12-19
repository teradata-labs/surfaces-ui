// The sample both sides of every page are drawn from: 2,400 orders over 2026, made from the row number so every run
// makes the same rows. The Surfaces pages read these rows (source "page"); the HTML pages carry the figures worked
// out from them below, as a model writing HTML has to type its numbers into the page.
const REGIONS = ["North", "South", "East", "West", "Central", "Coastal"];
const CATEGORIES = ["Outdoor", "Kitchen", "Garden", "Lighting", "Storage"];
const PRODUCTS = ["Trail tent", "Camp stove", "Cast pan", "Knife set", "Hose reel", "Planter", "Desk lamp", "Lantern", "Shelf unit", "Crate"];
const STATUS = ["delivered", "delivered", "delivered", "shipped", "returned"];

const hash = (i, k) => (Math.imul(i + k, 2654435761) >>> 0) % 1009;
export const orders = Array.from({ length: 2400 }, (_, i) => {
  const p = (i * 7) % PRODUCTS.length;
  const qty = 1 + (hash(i, 6) % 4);
  const price = 18 + ((p * 37 + hash(i, 7)) % 160) + Math.floor(i / 400) * 6;
  return {
    order_id: `A-${String(10001 + i)}`,
    ordered_at: `2026-${String(1 + Math.floor(i / 200)).padStart(2, "0")}-${String(1 + ((i * 11) % 28)).padStart(2, "0")}`,
    region: REGIONS[hash(i, 1) % 9 > 5 ? hash(i, 2) % 2 : hash(i, 3) % REGIONS.length],
    category: CATEGORIES[Math.floor(p / 2)],
    product: PRODUCTS[p],
    quantity: qty,
    amount: qty * price,
    status: hash(i, 4) % 100 < 6 + (hash(i, 1) % 9) ? "returned" : STATUS[hash(i, 5) % 4],
  };
});

const sum = (rows, f) => rows.reduce((a, r) => a + f(r), 0);
const by = (rows, key) => Object.groupBy(rows, (r) => r[key]);
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function figures(rows = orders) {
  const revenue = sum(rows, (r) => r.amount);
  const byMonth = MONTHS.map((_, m) => sum(rows.filter((r) => +r.ordered_at.slice(5, 7) === m + 1), (r) => r.amount));
  const byRegion = Object.entries(by(rows, "region")).map(([k, v]) => [k, sum(v, (r) => r.amount)]).sort((a, b) => b[1] - a[1]);
  const byCategory = Object.entries(by(rows, "category")).map(([k, v]) => [k, sum(v, (r) => r.amount)]).sort((a, b) => b[1] - a[1]);
  const returnsByRegion = Object.entries(by(rows, "region")).map(([k, v]) => [k, v.filter((r) => r.status === "returned").length]).sort((a, b) => b[1] - a[1]);
  return {
    revenue, orders: rows.length, average: revenue / rows.length,
    returnRate: rows.filter((r) => r.status === "returned").length / rows.length,
    byMonth, byRegion, byCategory, returnsByRegion,
    regionMonth: Object.fromEntries(REGIONS.map((g) => [g, MONTHS.map((_, m) => sum(rows.filter((r) => r.region === g && +r.ordered_at.slice(5, 7) === m + 1), (r) => r.amount))])),
    regionKpis: Object.fromEntries(REGIONS.map((g) => { const x = rows.filter((r) => r.region === g); const s = sum(x, (r) => r.amount); return [g, [s, x.length, x.filter((r) => r.status === "returned").length]]; })),
    regionCategory: Object.fromEntries(REGIONS.map((g) => [g, CATEGORIES.map((c) => sum(rows.filter((r) => r.region === g && r.category === c), (r) => r.amount))])),
    recent: rows.slice(-20).reverse(),
    // For the operations console: every month, region and category's revenue and orders, the halves, and the
    // largest orders.
    cube: REGIONS.map((g) => CATEGORIES.map((c) => MONTHS.map((_, m) => { const x = rows.filter((r) => r.region === g && r.category === c && +r.ordered_at.slice(5, 7) === m + 1); return [sum(x, (r) => r.amount), x.length]; }))),
    halves: [[1, 6], [7, 12]].map(([a, b]) => { const x = rows.filter((r) => +r.ordered_at.slice(5, 7) >= a && +r.ordered_at.slice(5, 7) <= b); const s = sum(x, (r) => r.amount); return { revenue: s, orders: x.length, average: s / x.length, units: sum(x, (r) => r.quantity), unitsPer: sum(x, (r) => r.quantity) / x.length }; }),
    monthly: MONTHS.map((_, m) => { const x = rows.filter((r) => +r.ordered_at.slice(5, 7) === m + 1); const s = sum(x, (r) => r.amount); return [s, x.length, s / x.length, sum(x, (r) => r.quantity)]; }),
    byStatus: Object.entries(by(rows, "status")).map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]),
    largest: [...rows].sort((a, b) => b.amount - a.amount).slice(0, 25),
  };
}
export { REGIONS, CATEGORIES };
