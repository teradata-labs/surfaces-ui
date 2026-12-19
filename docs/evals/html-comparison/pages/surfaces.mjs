// The Surfaces side of each page: the document a model writes, with no rows in it. Rows come from a source by
// name ("page" here, a warehouse in production). Each edit is what a model sends to make one change.
const A = "urn:surfaces:catalog:analytics:v1";
const SITE = "urn:surfaces:catalog:site:v1";
const S = "page";
const F = { "@path": "/filters" };
const page = (id, title, catalogId, components, data) => ({ id, title, catalogId, a2ui: "v1.0", components, ...(data ? { data } : {}) });

export const dashboard = page("sales", "Sales overview", A, [
  { id: "root", component: "Column", gap: 6, padding: 6, children: ["title", "filters", "kpis", "charts", "recent-card"] },
  { id: "title", component: "Text", text: "Sales overview", variant: "h1" },
  { id: "filters", component: "FilterBar", sourceId: S, sql: "SELECT * FROM orders", filters: F, columns: ["region", "category", "ordered_at"], labels: { region: "Region", category: "Category", ordered_at: "Date" } },
  { id: "kpis", component: "Grid", columns: 4, children: ["revenue", "orders", "average", "returns"] },
  { id: "revenue", component: "Metric", sourceId: S, sql: "SELECT * FROM orders", filters: F, column: "amount", aggregate: "sum", label: "Revenue", format: "currency" },
  { id: "orders", component: "Metric", sourceId: S, sql: "SELECT * FROM orders", filters: F, column: "order_id", aggregate: "count", label: "Orders" },
  { id: "average", component: "Metric", sourceId: S, sql: "SELECT * FROM orders", filters: F, column: "amount", aggregate: "avg", label: "Average order", format: "currency" },
  { id: "returns", component: "Metric", sourceId: S, sql: "SELECT * FROM orders", filters: [{ column: "status", op: "eq", values: ["returned"] }], column: "order_id", aggregate: "count", label: "Returns" },
  { id: "charts", component: "Grid", columns: 2, align: "start", children: ["month-card", "region-card"] },
  { id: "month-card", component: "Card", child: "month-col" },
  { id: "month-col", component: "Column", children: ["month-head", "by-month"] },
  { id: "month-head", component: "Text", text: "Revenue by month", variant: "h3" },
  { id: "region-card", component: "Card", child: "region-col" },
  { id: "region-col", component: "Column", children: ["region-head", "by-region"] },
  { id: "region-head", component: "Text", text: "Revenue by region", variant: "h3" },
  { id: "by-month", component: "Chart", sourceId: S, sql: "SELECT * FROM orders", filters: F, type: "line", x: "ordered_at", xGrain: "month", y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], yFormat: "currency", label: "Revenue by month" },
  { id: "by-region", component: "Chart", sourceId: S, sql: "SELECT * FROM orders", filters: F, type: "bar", x: "region", y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], select: F, yFormat: "currency", label: "Revenue by region. Click a bar to filter the page." },
  { id: "recent-card", component: "Card", child: "recent-col" },
  { id: "recent-col", component: "Column", children: ["recent-head", "recent"] },
  { id: "recent-head", component: "Text", text: "Recent orders", variant: "h3" },
  { id: "recent", component: "DataGrid", sourceId: S, sql: "SELECT * FROM orders", filters: F, sorts: [{ column: "ordered_at", desc: true }], columns: { hidden: ["category", "quantity"], labels: { order_id: "Order", ordered_at: "Date", region: "Region", product: "Product", amount: "Amount", status: "Status" } }, formats: { amount: "currency" }, height: 360, label: "Recent orders" },
]);

export const report = page("q-report", "Sales by category, 2026", A, [
  { id: "root", component: "Column", gap: 6, padding: 6, children: ["title", "summary", "chart-card", "pivot-head", "pivot", "notes"] },
  { id: "title", component: "Text", text: "Sales by category, 2026", variant: "h1" },
  { id: "summary", component: "Markdown", text: "Revenue was spread evenly across the five categories this year. **North** and **South** together brought in more than half of it, so the regional mix matters more than the category mix." },
  { id: "chart-card", component: "Card", child: "chart-col" },
  { id: "chart-col", component: "Column", children: ["chart-head", "chart"] },
  { id: "chart-head", component: "Text", text: "Revenue by category", variant: "h3" },
  { id: "chart", component: "Chart", sourceId: S, sql: "SELECT * FROM orders", type: "bar", x: "category", y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], yFormat: "currency", label: "Revenue by category" },
  { id: "pivot-head", component: "Text", text: "Revenue by region and category", variant: "h2" },
  { id: "pivot", component: "PivotTable", sourceId: S, sql: "SELECT * FROM orders", rows: [{ column: "region", label: "Region" }], columns: ["category"], measures: [{ column: "amount", aggregate: "sum", label: "Revenue", format: "currency" }] },
  { id: "notes", component: "Markdown", text: "Figures are order values before returns. Source: the orders table, read when this page opened." },
]);

export const form = page("return", "Return an item", A, [
  { id: "root", component: "Column", gap: 4, padding: 6, children: ["title", "intro", "form"] },
  { id: "title", component: "Text", text: "Return an item", variant: "h1" },
  { id: "intro", component: "Text", text: "Tell us what you are sending back. We email a label within one working day." },
  { id: "form", component: "Form", formId: "return-request", submitLabel: "Request a return", fields: [
    { name: "order_id", label: "Order number", type: "text", required: true, pattern: "^A-\\d{5}$", placeholder: "A-10001", help: "On your confirmation email." },
    { name: "email", label: "Email", type: "text", required: true, pattern: "^[^@\\s]+@[^@\\s]+$" },
    { name: "delivered_on", label: "Delivered on", type: "date", required: true },
    { name: "quantity", label: "How many", type: "integer", required: true, min: 1, max: 10 },
    { name: "reason", label: "Reason", type: "choice", required: true, options: ["Damaged", "Wrong item", "Not as described", "Changed my mind", "Other"] },
    { name: "reason_detail", label: "Tell us more", type: "longtext", required: true, maxLength: 500, visibleWhen: { field: "reason", equals: "Other" } },
    { name: "condition", label: "Condition", type: "choice", options: ["Unopened", "Opened", "Used"] },
    { name: "agree", label: "I will pack the item in its original box", type: "boolean", required: true },
  ], action: { event: { name: "submit" } } },
]);

export const landing = page("home", "Fieldstone outdoor goods", SITE, [
  { id: "root", component: "Column", children: ["nav", "hero", "features", "quote", "cta", "footer"] },
  { id: "nav", component: "NavBar", label: "Fieldstone", brand: "Fieldstone", groups: [{ items: [{ id: "shop", label: "Shop", href: "/shop" }, { id: "guides", label: "Guides", href: "/guides" }, { id: "about", label: "About", href: "/about" }] }] },
  { id: "hero", component: "Hero", eyebrow: "Spring range", title: "Gear that outlasts the trip", lead: "Tents, stoves and lamps built to be repaired, not replaced. Every part sold separately for ten years.", children: ["shop-now", "guides-link"] },
  { id: "shop-now", component: "Button", child: "shop-now-text", variant: "primary", action: { functionCall: { "@call": "openUrl", args: { url: "https://example.com/shop" } } } },
  { id: "shop-now-text", component: "Text", text: "Shop the range" },
  { id: "guides-link", component: "Link", text: "Read the repair guides", url: "https://example.com/guides" },
  { id: "features", component: "Section", heading: "Why it lasts", children: ["feature-cards"] },
  { id: "feature-cards", component: "FeatureGrid", label: "Reasons", items: [
    { id: "parts", title: "Parts for ten years", line: "Every pole, valve and hinge, sold on its own." },
    { id: "repair", title: "Free repair guides", line: "Step by step, with the tools you already own." },
    { id: "materials", title: "Plain materials", line: "Steel, canvas and cast iron. No glued seams." },
    { id: "returns", title: "Easy returns", line: "Sixty days, label included." },
    { id: "made", title: "Made to order", line: "Small batches, so nothing sits in a warehouse." },
    { id: "trade-in", title: "Trade in", line: "Send back the old one and we refurbish it." },
  ] },
  { id: "quote", component: "Quote", text: "My stove is eleven years old and on its third set of burners.", cite: "A customer in Leeds" },
  { id: "cta", component: "Section", heading: "Ready for the season?", lead: "Free delivery over $80 until the end of the month.", children: ["cta-button"] },
  { id: "cta-button", component: "Button", child: "cta-text", variant: "primary", action: { functionCall: { "@call": "openUrl", args: { url: "https://example.com/shop" } } } },
  { id: "cta-text", component: "Text", text: "Start shopping" },
  { id: "footer", component: "Footer", groups: [{ label: "Shop", items: [{ id: "tents", label: "Tents", href: "/shop/tents" }, { id: "stoves", label: "Stoves", href: "/shop/stoves" }] }, { label: "Help", items: [{ id: "returns-help", label: "Returns", href: "/returns" }, { id: "contact", label: "Contact", href: "/contact" }] }], note: "© 2026 Fieldstone" },
]);

// A reply in a chat thread: the text is the model's prose; the surface is one A2UI createSurface message.
export const chatText = "Revenue grew every quarter this year. North is the largest region by a wide margin; here it is by region, with the total above.";
export const chat = page("reply-1", "Revenue by region", A, [
  { id: "root", component: "Column", children: ["total", "chart", "actions"] },
  { id: "total", component: "Metric", sourceId: S, sql: "SELECT * FROM orders", column: "amount", aggregate: "sum", label: "Revenue, 2026", format: "currency" },
  { id: "chart", component: "Chart", sourceId: S, sql: "SELECT * FROM orders", type: "bar", x: "region", y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], yFormat: "currency", label: "Revenue by region" },
  { id: "actions", component: "Row", sizes: ["hug", "hug"], gap: 2, children: ["by-category", "export"] },
  { id: "by-category", component: "Button", child: "by-category-text", action: { event: { name: "drill", context: { by: "category" } } } },
  { id: "by-category-text", component: "Text", text: "Break down by category" },
  { id: "export", component: "ExportButton", sourceId: S, sql: "SELECT * FROM orders", name: "orders" },
]);
export const chatMessage = (p) => ({ version: "1.0", createSurface: { surfaceId: p.id, catalogId: p.catalogId, components: p.components } });

// A three-page website: one app document, the navigation drawn by the shell on every page.
export const website = {
  id: "fieldstone", title: "Fieldstone", catalogId: SITE, a2ui: "v1.0",
  nav: [{ label: "Home", to: "/" }, { label: "Pricing", to: "/pricing" }, { label: "Contact", to: "/contact" }],
  pages: [
    { route: "/", page: page("home", "Fieldstone", SITE, [
      { id: "root", component: "Column", children: ["hero", "features", "footer"] },
      landing.components.find((c) => c.id === "hero"), ...landing.components.filter((c) => ["shop-now", "shop-now-text", "guides-link", "features", "feature-cards"].includes(c.id)),
      { id: "footer", component: "Footer", groups: [{ items: [{ id: "returns-help", label: "Returns", href: "/returns" }] }], note: "© 2026 Fieldstone" },
    ]) },
    { route: "/pricing", page: page("pricing", "Pricing", SITE, [
      { id: "root", component: "Column", children: ["head", "plans", "footer"] },
      { id: "head", component: "Hero", title: "Repair plans", lead: "Pay once a year and we fix anything you bought from us.", level: 1 },
      { id: "plans", component: "FeatureGrid", label: "Plans", items: [
        { id: "basic", title: "Basic, $29 a year", line: "Parts at cost, guides and video help." },
        { id: "plus", title: "Plus, $59 a year", line: "Parts free, return postage paid." },
        { id: "family", title: "Family, $99 a year", line: "Plus, for up to five people at one address." },
      ] },
      { id: "footer", component: "Footer", groups: [{ items: [{ id: "returns-help", label: "Returns", href: "/returns" }] }], note: "© 2026 Fieldstone" },
    ]) },
    { route: "/contact", page: page("contact", "Contact", SITE, [
      { id: "root", component: "Column", children: ["head", "form", "footer"] },
      { id: "head", component: "Hero", title: "Talk to a person", lead: "We answer within one working day.", level: 1 },
      { id: "form", component: "Form", formId: "contact", submitLabel: "Send", fields: [
        { name: "name", label: "Name", type: "text", required: true },
        { name: "email", label: "Email", type: "text", required: true, pattern: "^[^@\\s]+@[^@\\s]+$" },
        { name: "topic", label: "Topic", type: "choice", options: ["An order", "A repair", "Something else"], required: true },
        { name: "message", label: "Message", type: "longtext", required: true, maxLength: 2000 },
      ], action: { event: { name: "submit" } } },
      { id: "footer", component: "Footer", groups: [{ items: [{ id: "returns-help", label: "Returns", href: "/returns" }] }], note: "© 2026 Fieldstone" },
    ]) },
  ],
};

// An operations console: the most a page here asks of either side. Headline numbers against the first half, each
// with its trend; three targets; a date range and filters over everything below them; tabs of charts; a breakdown
// of revenue; one small chart per region; a pivot; and a grid of orders with rules, bars and formats. Laid out with
// the catalog's layout props: gaps, padding, Row sizes, Grid widths and align.
const H2 = [{ column: "ordered_at", op: "between", values: ["2026-07-01", "2026-12-31"] }];
const H1 = { filters: [{ column: "ordered_at", op: "between", values: ["2026-01-01", "2026-06-30"] }], label: "first half", better: "up" };
const Q = { sourceId: S, sql: "SELECT * FROM orders" };
const kpi = (id, label, column, aggregate, format, better = "up") => [
  { id: `${id}-card`, component: "Card", padding: 3, child: `${id}-col` },
  { id: `${id}-col`, component: "Column", gap: 2, children: [id, `${id}-trend`] },
  { id, component: "Metric", ...Q, filters: H2, column, aggregate, label, ...(format ? { format } : {}), compare: { ...H1, better } },
  { id: `${id}-trend`, component: "Sparkline", ...Q, x: "ordered_at", grain: "month", column, aggregate, label: `${label} by month`, ...(format ? { format } : {}) },
];
const card = (id, heading, children, extra = {}) => [
  { id: `${id}-card`, component: "Card", padding: 4, child: `${id}-col`, ...extra },
  { id: `${id}-col`, component: "Column", gap: 3, children: [`${id}-head`, ...children] },
  { id: `${id}-head`, component: "Text", text: heading, variant: "h3" },
];
export const operations = page("ops", "Operations, 2026", A, [
  { id: "root", component: "Column", gap: 6, padding: 6, children: ["top", "kpis", "targets-card", "controls", "main", "regions-card", "lower", "orders-card", "notes"] },
  { id: "top", component: "Row", sizes: ["fill", "hug"], align: "end", wrap: false, children: ["head", "as-of"] },
  { id: "head", component: "Column", gap: 1, children: ["title", "lead"] },
  { id: "title", component: "Text", text: "Operations, 2026", variant: "h1" },
  { id: "lead", component: "Text", text: "The second half against the first, then everything below the filters for the range you choose.", variant: "body" },
  { id: "as-of", component: "Text", text: "Read from the orders table when the page opened", variant: "caption" },
  { id: "kpis", component: "Grid", columns: 4, gap: 4, children: ["revenue-card", "count-card", "average-card", "units-card"] },
  ...kpi("revenue", "Revenue", "amount", "sum", "currency"),
  ...kpi("count", "Orders", "order_id", "count"),
  ...kpi("average", "Average order", "amount", "avg", "currency"),
  ...kpi("units", "Units sold", "quantity", "sum", "number"),
  ...card("targets", "Against this year's targets", ["targets"]),
  { id: "targets", component: "Grid", columns: 3, gap: 6, children: ["t-revenue", "t-orders", "t-average"] },
  { id: "t-revenue", component: "BulletGraph", ...Q, column: "amount", aggregate: "sum", label: "Revenue", format: "currency", target: 700000, ranges: [{ to: 500000, label: "Poor" }, { to: 650000, label: "Fair" }, { to: 800000, label: "Good" }] },
  { id: "t-orders", component: "BulletGraph", ...Q, column: "order_id", aggregate: "count", label: "Orders", target: 2500, ranges: [{ to: 2000, label: "Poor" }, { to: 2400, label: "Fair" }, { to: 3000, label: "Good" }] },
  { id: "t-average", component: "BulletGraph", ...Q, column: "amount", aggregate: "avg", label: "Average order", format: "currency", target: 300, ranges: [{ to: 220, label: "Poor" }, { to: 270, label: "Fair" }, { to: 340, label: "Good" }] },
  { id: "controls", component: "Row", sizes: ["hug", "fill"], align: "end", gap: 4, children: ["range", "filters"] },
  { id: "range", component: "DateRangePicker", label: "Order date", column: "ordered_at", filters: F, presets: ["month", "quarter", "year"], min: "2026-01-01", max: "2026-12-31" },
  { id: "filters", component: "FilterBar", ...Q, filters: F, columns: ["region", "category", "status"], labels: { region: "Region", category: "Category", status: "Status" } },
  { id: "main", component: "Grid", columns: 2, widths: [2, 1], align: "start", gap: 4, children: ["views-card", "why-card"] },
  ...card("views", "Revenue", ["views"]),
  { id: "views", component: "Tabs", tabs: [{ title: "By month", child: "trend" }, { title: "By category", child: "mix" }, { title: "Region and category", child: "heat" }] },
  { id: "trend", component: "Chart", ...Q, filters: F, type: "line", x: "ordered_at", xGrain: "month", y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], references: [{ value: 58000, label: "Monthly target" }], yFormat: "currency", label: "Revenue by month, against the monthly target" },
  { id: "mix", component: "Chart", ...Q, filters: F, type: "bar", x: "ordered_at", xGrain: "month", splitBy: "category", stacked: true, y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], yFormat: "currency", label: "Revenue by month and category" },
  { id: "heat", component: "Chart", ...Q, filters: F, type: "heatmap", x: "region", splitBy: "category", y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], yFormat: "currency", label: "Revenue by region and category" },
  ...card("why", "What revenue is made of", ["why"]),
  { id: "why", component: "MetricTree", ...Q, filters: H2, compare: { filters: H1.filters, label: "first half" }, openDepth: 2, nodes: [
    { id: "rev", label: "Revenue", column: "amount", aggregate: "sum", format: "currency", better: "up", note: "Orders × average order" },
    { id: "n", parent: "rev", label: "Orders", aggregate: "count", better: "up" },
    { id: "aov", parent: "rev", label: "Average order", column: "amount", aggregate: "avg", format: "currency", better: "up" },
    { id: "units", parent: "aov", label: "Units per order", column: "quantity", aggregate: "avg", better: "up" },
  ] },
  ...card("regions", "Revenue by month, one chart per region", ["regions"]),
  { id: "regions", component: "SmallMultiples", ...Q, filters: F, by: "region", x: "ordered_at", xGrain: "month", y: { column: "amount", aggregate: "sum", label: "Revenue" }, type: "area", panelHeight: 120, yFormat: "compact", label: "Revenue by month for each region" },
  { id: "lower", component: "Grid", columns: 2, widths: [3, 2], align: "start", gap: 4, children: ["pivot-card", "status-card"] },
  ...card("pivot", "Revenue by region and category", ["pivot"]),
  { id: "pivot", component: "PivotTable", ...Q, filters: F, rows: [{ column: "region", label: "Region" }], columns: ["category"], measures: [{ column: "amount", aggregate: "sum", label: "Revenue", format: "compact" }] },
  ...card("status", "Orders by status", ["status"]),
  { id: "status", component: "Chart", ...Q, filters: F, type: "bar", horizontal: true, x: "status", y: [{ column: "order_id", aggregate: "count", label: "Orders" }], label: "Orders by status" },
  ...card("orders", "Orders", ["orders"]),
  { id: "orders", component: "DataGrid", ...Q, filters: F, sorts: [{ column: "amount", desc: true }], columns: { hidden: ["category"], pinned: ["order_id"], labels: { order_id: "Order", ordered_at: "Date", region: "Region", product: "Product", quantity: "Units", amount: "Amount", status: "Status" } }, formats: { amount: "currency" }, bars: [{ column: "amount", max: 900 }], rules: [{ column: "status", op: "eq", value: "returned", tone: "danger", label: "Returned" }, { column: "amount", op: "gte", value: 600, tone: "success", label: "Large order" }], height: 420, label: "Orders, largest first" },
  { id: "notes", component: "Markdown", text: "Targets are this year's plan. Revenue is order value before returns; a returned order is marked in the grid and still counted above it." },
]);

// One change to each, as a person asks for it and as the model sends it.
export const edits = {
  dashboard: { ask: "Add a chart of returns by region beside the region chart.", send: [
    { op: "update", id: "charts", props: { columns: 3, children: ["month-card", "region-card", "returns-card"] } },
    { op: "set", component: { id: "returns-card", component: "Card", child: "returns-col" } },
    { op: "set", component: { id: "returns-col", component: "Column", children: ["returns-head", "returns-by-region"] } },
    { op: "set", component: { id: "returns-head", component: "Text", text: "Returns by region", variant: "h3" } },
    { op: "set", component: { id: "returns-by-region", component: "Chart", sourceId: S, sql: "SELECT * FROM orders", filters: [{ column: "status", op: "eq", values: ["returned"] }], type: "bar", x: "region", y: [{ column: "order_id", aggregate: "count", label: "Returns" }], label: "Returns by region" } },
  ] },
  report: { ask: "Turn the chart on its side and add a line about returns at the end.", send: [
    { op: "update", id: "chart", props: { horizontal: true } },
    { op: "set", parent: "root", component: { id: "returns-note", component: "Markdown", text: "About one order in nine was returned; North and South returned the most." } },
  ] },
  form: { ask: "Add an optional phone number after the email.", send: [
    { op: "update", id: "form", props: { fields: [
      { name: "order_id", label: "Order number", type: "text", required: true, pattern: "^A-\\d{5}$", placeholder: "A-10001", help: "On your confirmation email." },
      { name: "email", label: "Email", type: "text", required: true, pattern: "^[^@\\s]+@[^@\\s]+$" },
      { name: "phone", label: "Phone", type: "text", pattern: "^[+0-9 ()-]{7,20}$", help: "Only if you would rather we call." },
      { name: "delivered_on", label: "Delivered on", type: "date", required: true },
      { name: "quantity", label: "How many", type: "integer", required: true, min: 1, max: 10 },
      { name: "reason", label: "Reason", type: "choice", required: true, options: ["Damaged", "Wrong item", "Not as described", "Changed my mind", "Other"] },
      { name: "reason_detail", label: "Tell us more", type: "longtext", required: true, maxLength: 500, visibleWhen: { field: "reason", equals: "Other" } },
      { name: "condition", label: "Condition", type: "choice", options: ["Unopened", "Opened", "Used"] },
      { name: "agree", label: "I will pack the item in its original box", type: "boolean", required: true },
    ] } },
  ] },
  landing: { ask: "Change the headline to \"Built to be fixed\" and add a pricing section with three plans before the quote.", send: [
    { op: "update", id: "hero", props: { title: "Built to be fixed" } },
    { op: "set", parent: "root", index: 3, component: { id: "pricing", component: "Section", heading: "Repair plans", children: ["plans"] } },
    { op: "set", component: { id: "plans", component: "FeatureGrid", label: "Plans", items: [
      { id: "basic", title: "Basic, $29 a year", line: "Parts at cost, guides and video help." },
      { id: "plus", title: "Plus, $59 a year", line: "Parts free, return postage paid." },
      { id: "family", title: "Family, $99 a year", line: "Plus, for up to five people at one address." },
    ] } },
  ] },
  chat: { ask: "Show it by month instead.", send: { version: "1.0", updateComponents: { surfaceId: "reply-1", components: [
    { id: "chart", component: "Chart", sourceId: S, sql: "SELECT * FROM orders", type: "line", x: "ordered_at", xGrain: "month", y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], yFormat: "currency", label: "Revenue by month" },
  ] } } },
  operations: { ask: "Move the targets below the filters and raise the revenue target to $750,000.", send: [
    { op: "move", id: "targets-card", parent: "root", index: 3 },
    { op: "update", id: "t-revenue", props: { target: 750000 } },
  ] },
  website: { ask: "Add an FAQ page to the site and its navigation.", send: {
    nav: [{ label: "Home", to: "/" }, { label: "Pricing", to: "/pricing" }, { label: "FAQ", to: "/faq" }, { label: "Contact", to: "/contact" }],
    page: { route: "/faq", page: page("faq", "Questions", SITE, [
      { id: "root", component: "Column", children: ["head", "answers", "footer"] },
      { id: "head", component: "Hero", title: "Questions", level: 1 },
      { id: "answers", component: "Markdown", text: "### How long are parts sold?\nTen years from the last day a product is sold.\n\n### Do you ship abroad?\nTo the UK, the EU and Canada.\n\n### Can I return a used item?\nYes, within sixty days, if it is clean." },
      { id: "footer", component: "Footer", groups: [{ items: [{ id: "returns-help", label: "Returns", href: "/returns" }] }], note: "© 2026 Fieldstone" },
    ]) },
  } },
};
