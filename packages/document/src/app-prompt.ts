import type { AppDocument, AppOperation, AppOperationArg } from "./app.js";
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
  /**
   * The operations the server defines (`Operations.listOperations`), so the agent can build apps that change data.
   * Each is listed with its id, what it does and its arguments, under one rule: use only these. Left out, the agent
   * is told an app only reads.
   */
  operations?: readonly AppOperation[];
}

/**
 * A small, valid app that runs one operation from a button: each required argument typed into a field, the button
 * waiting for them, and a move to "/" once it is done. What `appAgentPrompt` shows for the first operation it is
 * given, when the catalog has the components it uses (Column, Text, TextField, Button).
 */
export function operationExample(catalogId: string, operation: AppOperation): AppDocument {
  const required = (operation.args ?? []).filter((field) => field.required);
  const fields = required.map((field) => ({ id: `field-${field.name}`, component: "TextField", label: field.label || field.name, value: { "@path": `/draft/${field.name}` }, required: true }));
  const title = operation.title || operation.id;
  return {
    id: "example",
    title,
    catalogId,
    operations: [operation.id],
    pages: [
      {
        route: "/",
        page: {
          id: "start",
          title,
          catalogId,
          components: [
            { id: "root", component: "Column", children: ["heading", ...fields.map((field) => field.id), "go"] },
            { id: "heading", component: "Text", text: title, variant: "h1" },
            ...fields,
            {
              id: "go",
              component: "Button",
              child: "go-label",
              variant: "primary",
              ...(fields.length ? { requires: fields.map((field) => field.id) } : {}),
              action: {
                functionCall: {
                  "@call": "run",
                  args: { operation: operation.id, args: Object.fromEntries(required.map((field) => [field.name, { "@path": `/draft/${field.name}` }])), then: { "@call": "navigate", args: { to: "/" } } },
                },
              },
            },
            { id: "go-label", component: "Text", text: title },
          ],
        },
      },
    ],
  };
}

const ARG_TYPES = ["", "text", "number", "integer", "boolean", "date", "datetime", "choice"];

/** An argument's type as a plain word, whether the server sent `FieldType`'s number or its name. */
function argType(field: AppOperationArg): string {
  if (typeof field.type === "number") return ARG_TYPES[field.type] ?? "";
  const name = String(field.type ?? "").toLowerCase().replace(/^field_type_/, "");
  return name === "unspecified" ? "" : name;
}

/** What an agent needs to build the right control for an argument: its label, whether it is required, and what it takes. */
function argNotes(field: AppOperationArg): string[] {
  const type = argType(field);
  const notes = [...(field.label && field.label !== field.name ? [field.label] : []), ...(field.required ? ["required"] : [])];
  if (type === "choice" && field.options?.length) notes.push(`one of ${field.options.map((option) => `\`${option}\``).join(", ")}`);
  else if (type === "integer") notes.push("a whole number");
  else if (type === "number") notes.push("a number");
  else if (type === "boolean") notes.push("true or false");
  else if (type === "date") notes.push("a date, YYYY-MM-DD");
  else if (type === "datetime") notes.push("a date and time");
  if (field.min !== undefined && field.max !== undefined) notes.push(`from ${field.min} to ${field.max}`);
  else if (field.min !== undefined) notes.push(`at least ${field.min}`);
  else if (field.max !== undefined) notes.push(`at most ${field.max}`);
  if (field.maxLength) notes.push(`at most ${field.maxLength} characters`);
  return notes;
}

function operationLine(operation: AppOperation): string {
  const args = (operation.args ?? []).map((field) => {
    const notes = argNotes(field);
    return `\`${field.name}\`${notes.length ? ` (${notes.join(", ")})` : ""}`;
  });
  const title = operation.title && operation.title !== operation.id ? ` (${operation.title})` : "";
  const does = operation.description ? ` ${operation.description.replace(/\s+/g, " ").trim().replace(/[.]?$/, ".")}` : "";
  return `  - \`${operation.id}\`${title}:${does} ${args.length ? `Arguments: ${args.join(", ")}.` : "No arguments."}${operation.takesMatching ? " Takes `matching`." : ""}`;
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
  const operations = options.operations;
  const runnable = operations && operations.length > 0 && ["Column", "Text", "TextField", "Button"].every(has) ? operations[0] : undefined;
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
    '- A control\'s `action` may be `{ "functionCall": { "@call": "navigate", "args": { "to": "/orders/[id]", "values": { "id": … } } } }`: `to` is a route, `values` fill its brackets. `values` may also carry a state value kept in the address (`keep: "url"`), by its name: `{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }` opens the orders with the region that was pressed, and the page reads it at `/app/region`.',
    ...(has("DataGrid") ? ['- A `DataGrid` with `rowKey` (a column such as the id) and an `action` runs the action when a row is opened, with that row\'s key at `/@event/key`: the list-to-record pattern.'] : []),
    ...(has("Link") ? ["- A `Link` whose `url` is a route of the app (`/orders`) opens it in place."] : []),
    '- `setValue` (`{ "path": "/app/region", "value": … }`) changes a value with no page change: a step in a form, a choice.',
    ...(has("Form") ? ["- A `Form`'s `action` runs after its values pass every check: navigate on to the next page."] : []),
    ...(operations
      ? []
      : ["- An app only reads data. Nothing in it saves, assigns, closes or changes a record: a `Form` hands its values to the host, which keeps them only if it is connected to a forms backend. When a brief asks for a change to stick, build the form and say plainly that nothing is saved until the host connects it."]),
    "",
    ...(operations
      ? [
          "## Changing data",
          "",
          '- An app changes data only by running an operation the server defines. A control\'s `action` may be `{ "functionCall": { "@call": "run", "args": { "operation": "<id>", "args": { … }, "then": … } } }`. `operation` is the id written out, never a binding. `args` are its arguments by name, each a value or a binding (`{ "@path": "/@route/id" }`, a field\'s path). `then` is one `navigate` or `setValue` call, run once the operation is done.',
          "- List every operation the app runs in the app's `operations`, and nothing else there.",
          operations.length > 0
            ? "- Use only the operations below. Never invent an operation, and never write SQL that changes data: every `sql` stays a read-only SELECT."
            : "- This server defines no operations, so this app can change nothing: build it to read, and say plainly that nothing is saved.",
          ...operations.map(operationLine),
          "- The server checks the arguments and who is asking, and asks the person to approve where the operation needs it. Do not build a confirmation step of your own, and do not tell the person it ran: the app says how it went.",
          "- An argument that is one of a list takes only those values: let the person pick from exactly them (a choice, not a text box where the catalog has one), each written as listed.",
          "- What a person types into a text box is text: declare state they type into as a `string`, even an order number. The server reads the number from it.",
          "- Give each argument the value the person entered, as it is. Text put around a field (a `formatString` with words of its own) is never empty, so the server can no longer tell the person they left the field out.",
          "- While and after it runs, `/@run/<the control's id>` holds how it went (`status`, and `result` when it is done), read-only. A value the server refuses is said beside the input the argument was bound to.",
          ...(takes("sql") ? ["- The views that show what an operation changed read again by themselves. Do not navigate away and back to refresh them."] : []),
          "- When a brief asks for a change no operation makes, build what can be built and say plainly which change is not available.",
          "",
          ...(runnable ? ["### An app that runs an operation", "", "```json", JSON.stringify(operationExample(catalog.id, runnable)), "```", ""] : []),
        ]
      : []),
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
    ...(has("RecordForm")
      ? [
          "## One record on a page",
          "",
          '- A page about one record reads it once: give the page `"record": { "sourceId", "sql", "key": { "column": "id", "value": { "@path": "/@route/id" } } }` (beside `components`). The row is at `/@record/page`, read-only, for any component of the page: a heading\'s `{ "@path": "/@record/page/subject" }`. Never read the same record with a query per component.',
          "- To show and change it, use a `RecordForm` with the same `sourceId` and `sql`, and the same key as its `recordKey`. Its fields come from the operation that saves it: never list a field's label or type. What the person has changed and not saved is a draft the app keeps; the record itself is never in the page's `data` and nothing writes `/@record`.",
          ...(operations ? [] : ["- A `RecordForm` saves by running an operation. This app was given none, so do not use one: show the record with bindings to `/@record/page`."]),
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
