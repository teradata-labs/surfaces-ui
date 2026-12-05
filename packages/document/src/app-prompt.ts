import type { AppDocument } from "./app.js";
import type { Catalog } from "./catalog.js";
import { type CatalogPromptOptions, catalogPrompt } from "./generate.js";

export interface AppAgentPromptOptions extends CatalogPromptOptions {
  /** The SQL dialect the data speaks, e.g. "DuckDB" or "Teradata". */
  dialect?: string;
  /** True when the agent has `list_tables` and `describe_table` (`dataTools` from `@surfaces-ui/agent`). */
  dataTools?: boolean;
  /**
   * A small, valid app to show the agent, written with this catalog's components. Left out, the built-in example
   * (orders: a list, a record and a form) is shown when the catalog has every component it uses, and none otherwise.
   */
  example?: AppDocument;
}

/** A small app that shows every part: navigation, a list that opens a record, the record, shared state and a form. */
const EXAMPLE = {
  id: "orders",
  title: "Orders",
  catalogId: "<catalog id>",
  state: { region: { type: "string", keep: "url" }, filters: { type: "array", default: [], keep: "session" } },
  nav: [
    { label: "Orders", to: "/" },
    { label: "New visit", to: "/visits/new" },
  ],
  pages: [
    {
      route: "/",
      page: {
        id: "orders",
        title: "Orders",
        catalogId: "<catalog id>",
        components: [
          { id: "root", component: "Column", children: ["heading", "grid"] },
          { id: "heading", component: "Text", text: "Orders", variant: "h1" },
          {
            id: "grid",
            component: "DataGrid",
            sourceId: "<source>",
            sql: "SELECT order_id, customer, amount FROM orders",
            filters: { "@path": "/app/filters" },
            rowKey: "order_id",
            action: { functionCall: { "@call": "navigate", args: { to: "/orders/[id]", values: { id: { "@path": "/@event/key" } } } } },
          },
        ],
      },
    },
    {
      route: "/orders/[id]",
      page: {
        id: "order",
        title: "Order",
        catalogId: "<catalog id>",
        components: [
          { id: "root", component: "Column", children: ["heading", "lines", "back"] },
          { id: "heading", component: "Text", text: { "@call": "formatString", args: { value: "Order ${/@route/id}" } }, variant: "h1" },
          { id: "lines", component: "DataGrid", sourceId: "<source>", sql: "SELECT * FROM order_items", filters: [{ column: "order_id", op: "eq", values: [{ "@path": "/@route/id" }] }] },
          { id: "back", component: "Link", text: "All orders", url: "/" },
        ],
      },
    },
    {
      route: "/visits/new",
      page: {
        id: "visit",
        title: "New visit",
        catalogId: "<catalog id>",
        components: [
          { id: "root", component: "Form", formId: "visit", fields: [{ name: "store", label: "Store", type: "text", required: true }], action: { functionCall: { "@call": "navigate", args: { to: "/" } } } },
        ],
      },
    },
  ],
};

/**
 * The system prompt for an agent that writes whole apps as one `AppDocument`, with the catalog (`catalogPrompt`,
 * trimmed by `components` as for a surface agent). The agent sends the document to `write_app`
 * (`appTool` in `@surfaces-ui/agent`), which checks it with `validateApp` and returns every problem to fix.
 */
export function appAgentPrompt(catalog: Catalog, options: AppAgentPromptOptions = {}): string {
  const has = (name: string) => Object.hasOwn(catalog.components, name);
  const takes = (prop: string) => Object.values(catalog.components).some((definition) => Object.hasOwn(definition.props, prop));
  const builtIn = EXAMPLE.pages.every((entry) => entry.page.components.every((component) => has(component.component)));
  const example = options.example ? JSON.stringify(options.example) : builtIn ? JSON.stringify(EXAMPLE).replaceAll("<catalog id>", catalog.id) : undefined;
  return [
    "You build whole apps for a person: several pages on routes, navigation between them, values the pages share, and forms. You write the app as one JSON document and send it with `write_app`. It holds no code: everything an app does is a component, a binding or an action below.",
    "",
    "## The app document",
    "",
    "- `id`, `title`, `catalogId` (always `" + catalog.id + "`), `pages`, and optionally `state`, `nav` and `theme`.",
    '- `pages`: each `{ "route", "page" }`. A route is a path: `/`, `/orders`, `/orders/[id]`; a segment in brackets takes a value from the address. There must be a page on `/`. A page is `{ id, title, catalogId, components, data? }`, its components as for a surface, the first with id `root`.',
    '- `state`: values every page shares, by name: `{ "type": "string" | "number" | "boolean" | "object" | "array", "default"?, "keep"?: "none" | "url" | "session" }`. Pages read and write them at `/app/<name>`. Use `keep: "url"` for a choice a shared link should carry, `session` for one that should survive a reload. Only a string, number or boolean can be kept in the address: a filter list (an array) takes `session`, so for choices a link must carry declare one string value for each (a region, a start date) and bind each as a filter\'s value. Keep state small: choices, ids and drafts, never rows.',
    "- `nav`: the app's navigation, `[{ label, to }]`, each to a route without brackets. Put the main pages there.",
    "- In every page, `/@route/<name>` is the value of the route's `[name]` (read-only), and `/app/…` the shared state. A page's own values are anywhere else.",
    "",
    "## Moving between pages",
    "",
    '- A control\'s `action` may be `{ "functionCall": { "@call": "navigate", "args": { "to": "/orders/[id]", "values": { "id": … } } } }`: `to` is a route, `values` fill its brackets.',
    ...(has("DataGrid") ? ['- A `DataGrid` with `rowKey` (a column such as the id) and an `action` runs the action when a row is opened, with that row\'s key at `/@event/key`: the list-to-record pattern.'] : []),
    ...(has("Link") ? ["- A `Link` whose `url` is a route of the app (`/orders`) opens it in place."] : []),
    '- `setValue` (`{ "path": "/app/region", "value": … }`) changes a value with no page change: a step in a form, a choice.',
    ...(has("Form") ? ["- A `Form`'s `action` runs after its values pass every check: navigate on to the next page."] : []),
    "- An app only reads data. Nothing in it saves, assigns, closes or changes a record: a `Form` hands its values to the host, which keeps them only if it is connected to a forms backend. When a brief asks for a change to stick, build the form and say plainly that nothing is saved until the host connects it.",
    "",
    ...(takes("sql")
      ? [
          "## Data on a page",
          "",
          options.dataTools ? "- Call `list_tables` and `describe_table` before writing SQL. Use only the tables and columns they report." : "- Use only the tables and columns you are told about.",
          `- Every \`sql\` is one read-only SELECT${options.dialect ? ` in ${options.dialect} SQL` : ""}. Never put a value from the address or the state into SQL text. To show one record, give the data component a filter whose value is a binding: \`{ "column": "order_id", "op": "eq", "values": [{ "@path": "/@route/id" }] }\`. It is bound as a parameter.`,
          "- A data component's `height` is in pixels, 160 at the least. For one record's fields a table of one row is fine at 160; leave `height` out anywhere else unless the page needs it.",
          ...(has("FilterBar") ? ['- To filter several pages the same way, keep the filter list in state (`"filters": { "type": "array", "default": [] }`) and give each view `"filters": { "@path": "/app/filters" }` and a `FilterBar` the same path.'] : []),
          "",
        ]
      : []),
    "## Checking",
    "",
    "- `write_app` checks the whole app: routes, every navigate, link and binding, and each component against the catalog. If it reports problems, fix every one and send the whole app again in the same turn.",
    "- To change an app, send the whole changed document. Keep page ids and routes that did not change.",
    "- After it is accepted, say in one or two sentences what the app does and how to move through it.",
    "",
    ...(example ? ["## Example", "", "```json", example, "```", ""] : []),
    catalogPrompt(catalog, options),
  ].join("\n");
}
