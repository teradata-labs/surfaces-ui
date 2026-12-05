import type { AppDocument } from "@surfaces-ui/document";
import { analyticsCatalog } from "../analytics.js";
import { A2UI_VERSION } from "@surfaces-ui/document";
import type { SurfaceComponent } from "@surfaces-ui/document";

/** Sample rows for `ordersApp`, as source "memory" (tests) or "page" (a page's own rows). */
export const orderRows = [
  { order_id: "A-1", customer: "Ada", region: "North", amount: 120 },
  { order_id: "B-2", customer: "Grace", region: "South", amount: 80 },
  { order_id: "C-3", customer: "Edsger", region: "North", amount: 45 },
];

/** The source every data component reads: "memory" here; a page swaps it. */
const SOURCE = "memory";
const page = (id: string, title: string, components: SurfaceComponent[], data?: unknown) => ({ id, title, catalogId: analyticsCatalog.id, a2ui: A2UI_VERSION, components, ...(data ? { data } : {}) });
const text = (id: string, value: unknown, variant = "body") => ({ id, component: "Text", text: value, variant });
const regionFilter = { "@path": "/app/filters" };

/** Three screens and a form, with no code: a list that opens a record, the record, and a form that goes back. */
export const ordersApp: AppDocument = {
  id: "orders",
  title: "Orders",
  catalogId: analyticsCatalog.id,
  a2ui: A2UI_VERSION,
  state: {
    filters: { type: "array", default: [], keep: "session" },
    region: { type: "string", keep: "url" },
  },
  nav: [
    { label: "Overview", to: "/" },
    { label: "Orders", to: "/orders" },
    { label: "New visit", to: "/visits/new" },
  ],
  pages: [
    {
      route: "/",
      page: page("overview", "Overview", [
        { id: "root", component: "Column", children: ["heading", "revenue", "pick", "picked"] },
        text("heading", "Overview", "h1"),
        { id: "revenue", component: "Metric", sourceId: SOURCE, sql: "SELECT * FROM orders", column: "amount", aggregate: "sum", label: "Revenue", filters: regionFilter },
        { id: "pick", component: "ChoicePicker", label: "Region", options: ["North", "South"], value: { "@path": "/app/region" } },
        text("picked", { "@call": "formatString", args: { value: "Region: ${/app/region|any}" } }),
      ]),
    },
    {
      route: "/orders",
      page: page("orders", "Orders", [
        { id: "root", component: "Column", children: ["heading", "grid"] },
        text("heading", "Orders", "h1"),
        {
          id: "grid",
          component: "DataGrid",
          sourceId: SOURCE,
          sql: "SELECT * FROM orders",
          height: 300,
          label: "Orders",
          filters: regionFilter,
          rowKey: "order_id",
          action: { functionCall: { "@call": "navigate", args: { to: "/orders/[id]", values: { id: { "@path": "/@event/key" } } } } },
        },
      ]),
    },
    {
      route: "/orders/[id]",
      page: page("order", "Order", [
        { id: "root", component: "Column", children: ["heading", "record", "back"] },
        text("heading", { "@call": "formatString", args: { value: "Order ${/@route/id}" } }, "h1"),
        { id: "record", component: "RowList", sourceId: SOURCE, sql: "SELECT * FROM orders", label: "Order", filters: [{ column: "order_id", op: "eq", values: [{ "@path": "/@route/id" }] }], child: "card" },
        { id: "card", component: "Card", child: "who" },
        text("who", { "@call": "formatString", args: { value: "${customer} in ${region}: ${amount}" } }),
        { id: "back", component: "Link", text: "Back to orders", url: "/orders" },
      ]),
    },
    {
      route: "/visits/new",
      page: page("visit", "New visit", [
        { id: "root", component: "Column", children: ["form"] },
        {
          id: "form",
          component: "Form",
          formId: "visit",
          title: "New visit",
          fields: [{ name: "store", label: "Store", type: "text", required: true }],
          values: { "@path": "/draft" },
          action: { functionCall: { "@call": "navigate", args: { to: "/orders" } } },
        },
      ]),
    },
  ],
};

