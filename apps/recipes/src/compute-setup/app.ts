import { A2UI_VERSION, type AppDocument, type SurfaceComponent } from "@surfaces-ui/document";
import { analyticsCatalog } from "@surfaces-ui/spec";

const CATALOG = analyticsCatalog.id;
const text = (id: string, value: unknown, variant?: string): SurfaceComponent => ({ id, component: "Text", text: value, ...(variant ? { variant } : {}) });
const button = (id: string, label: string, action: unknown, extra: Record<string, unknown> = {}): SurfaceComponent[] => [{ id, component: "Button", child: `${id}-label`, action, ...extra }, text(`${id}-label`, label)];
const run = (operation: string, args: Record<string, unknown>, then?: unknown) => ({ functionCall: { "@call": "run", args: { operation, args, ...(then ? { then } : {}) } } });
const page = (id: string, title: string, components: SurfaceComponent[], extra: Record<string, unknown> = {}) => ({ id, title, catalogId: CATALOG, a2ui: A2UI_VERSION, components, ...extra });
const running = [{ column: "status", op: "eq", values: ["running"] }];
const here = { "@path": "/@route/name" };

/**
 * Setting up and configuring a database's compute, as one app document with no code: every compute and what it may
 * cost, a page that sets one up (the platform's own fields, drawn by a record form for a new record), and a page per
 * compute that changes its settings, suspends, resumes and deletes it. Every change is an operation the platform
 * defines; creating one costs money, so it is approved first, and deleting one cannot be undone.
 */
export const computeApp: AppDocument = {
  id: "compute",
  title: "Compute",
  catalogId: CATALOG,
  a2ui: A2UI_VERSION,
  nav: [
    { label: "Compute", to: "/" },
    { label: "Set up compute", to: "/new" },
  ],
  operations: ["create-compute", "update-compute", "suspend-compute", "resume-compute", "delete-compute"],
  pages: [
    {
      route: "/",
      page: page("computes", "Compute", [
        { id: "root", component: "Column", gap: 4, children: ["heading", "intro", "figures", "list", "new"] },
        text("heading", "Compute", "h1"),
        text("intro", "Each compute is a pool of clusters that runs queries. It uses credits while it runs; a suspended one costs nothing. Open one to change it.", "caption"),
        { id: "figures", component: "Grid", columns: 3, children: ["running", "credits", "limit"] },
        { id: "running", component: "Metric", sourceId: "memory", sql: "SELECT * FROM computes", filters: running, column: "name", aggregate: "count", label: "Running", format: "number" },
        { id: "credits", component: "Metric", sourceId: "memory", sql: "SELECT * FROM computes", filters: running, column: "most_credits_per_hour", aggregate: "sum", label: "Credits an hour, at most", format: "number" },
        { id: "limit", component: "Stat", label: "Account limit", value: "48 credits an hour" },
        {
          id: "list",
          component: "DataGrid",
          sourceId: "memory",
          sql: "SELECT * FROM computes",
          label: "Compute",
          rowKey: "name",
          sorts: [{ column: "name" }],
          columns: {
            hidden: ["version", "credits_per_hour", "min_clusters", "auto_resume", "workload", "created_by"],
            labels: { name: "Name", region: "Region", size: "Size", max_clusters: "Most clusters", auto_suspend_minutes: "Suspend after (min)", status: "Status", most_credits_per_hour: "Credits/hour at most" },
            widths: { name: 160, region: 130, size: 80, max_clusters: 120, auto_suspend_minutes: 160, status: 110, most_credits_per_hour: 170 },
          },
          action: { functionCall: { "@call": "navigate", args: { to: "/compute/[name]", values: { name: { "@path": "/@event/key" } } } } },
        },
        ...button("new", "Set up compute", { functionCall: { "@call": "navigate", args: { to: "/new" } } }, { variant: "primary" }),
      ]),
    },
    {
      route: "/new",
      page: page(
        "new",
        "Set up compute",
        [
        { id: "root", component: "Column", gap: 4, children: ["heading", "intro", "layout"] },
        text("heading", "Set up compute", "h1"),
        text("intro", "Name it, choose where it runs and how big it is, and set how it scales and when it stops. You are asked to approve before it starts, since it uses credits from then on.", "caption"),
        { id: "layout", component: "Grid", columns: 2, widths: [3, 2], align: "start", children: ["form-card", "help-card"] },
        { id: "form-card", component: "Card", child: "setup" },
        // A record form with no record is a form for a new one: its fields are the operation's own arguments.
        {
          id: "setup",
          component: "RecordForm",
          label: "Compute",
          fields: ["name", "workload", "region", "size", "min_clusters", "max_clusters", "auto_suspend_minutes", "auto_resume"],
          save: { operation: "create-compute", label: "Create compute", then: { "@call": "navigate", args: { to: "/compute/[name]", values: { name: { "@path": "/@run/setup/result/name" } } } } },
        },
        { id: "help-card", component: "Card", child: "help" },
        { id: "help", component: "Column", gap: 3, children: ["sizes-title", "sizes", "budget-title", "budget", "budget-help"] },
        text("sizes-title", "Sizes", "h2"),
        { id: "sizes", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM sizes", label: "Sizes", rowKey: "size", columns: { labels: { size: "Size", vcpus: "vCPUs", memory_gb: "Memory (GB)", credits_per_hour: "Credits/hour" }, widths: { size: 64, vcpus: 72, memory_gb: 110, credits_per_hour: 110 } } },
        text("budget-title", "What is in use", "h2"),
        { id: "budget", component: "Metric", sourceId: "memory", sql: "SELECT * FROM computes", filters: running, column: "most_credits_per_hour", aggregate: "sum", label: "Credits an hour, at most, of 48", format: "number" },
        text("budget-help", "A compute counts at its size's credits times its most clusters. The platform refuses one that would take running compute past the account's limit.", "caption"),
        ],
        // Where the form starts: the record form keeps its draft at `/draft/<its id>`, so a page can fill it in first.
        { data: { draft: { setup: { workload: "Analytics", region: "us-east", size: "S", min_clusters: 1, max_clusters: 1, auto_suspend_minutes: 10, auto_resume: true } } } },
      ),
    },
    {
      route: "/compute/[name]",
      page: page(
        "compute",
        "Compute",
        [
          { id: "root", component: "Column", gap: 4, children: ["back", "title-row", "layout"] },
          { id: "back", component: "Link", text: "All compute", url: "/" },
          { id: "title-row", component: "Row", align: "center", sizes: ["hug", "hug"], children: ["heading", "status"] },
          text("heading", here, "h1"),
          { id: "status", component: "Badge", text: { "@path": "/@record/page/status" }, tone: "neutral" },
          { id: "layout", component: "Grid", columns: 2, align: "start", children: ["facts-card", "settings-card"] },
          { id: "facts-card", component: "Card", child: "facts-col" },
          { id: "facts-col", component: "Column", gap: 3, children: ["facts-title", "facts", "running-note", "suspend", "suspended-note", "resume", "delete-warn", "delete"] },
          text("facts-title", "About it", "h2"),
          {
            id: "facts",
            component: "KeyValue",
            items: [
              { label: "Workload", value: { "@path": "/@record/page/workload" } },
              { label: "Region", value: { "@path": "/@record/page/region" } },
              { label: "Credits an hour, per cluster", value: { "@path": "/@record/page/credits_per_hour" } },
              { label: "Credits an hour, at most", value: { "@path": "/@record/page/most_credits_per_hour" } },
              { label: "Fewest clusters", value: { "@path": "/@record/page/min_clusters" } },
              { label: "Created by", value: { "@path": "/@record/page/created_by" } },
            ],
          },
          { ...text("running-note", "It is running and using credits.", "caption"), visibleWhen: { path: "/@record/page/status", equals: "running" } },
          ...button("suspend", "Suspend", run("suspend-compute", { name: here }), { visibleWhen: { path: "/@record/page/status", equals: "running" } }),
          { ...text("suspended-note", "It is suspended and costs nothing until it starts again.", "caption"), visibleWhen: { path: "/@record/page/status", equals: "suspended" } },
          ...button("resume", "Resume", run("resume-compute", { name: here }), { variant: "primary", visibleWhen: { path: "/@record/page/status", equals: "suspended" } }),
          text("delete-warn", "Deleting removes the compute and its settings for good. Your data is not touched. Suspend it first.", "caption"),
          ...button("delete", "Delete compute", run("delete-compute", { name: here }, { "@call": "navigate", args: { to: "/" } })),
          { id: "settings-card", component: "Card", child: "settings-col" },
          { id: "settings-col", component: "Column", gap: 3, children: ["settings-title", "settings"] },
          text("settings-title", "Settings", "h2"),
          {
            id: "settings",
            component: "RecordForm",
            label: "Compute settings",
            sourceId: "memory",
            sql: "SELECT * FROM computes",
            recordKey: { column: "name", value: here },
            fields: ["size", "max_clusters", "auto_suspend_minutes"],
            version: "version",
            save: { operation: "update-compute", label: "Save settings" },
            back: "/",
          },
        ],
        { record: { sourceId: "memory", sql: "SELECT * FROM computes", key: { column: "name", value: here } } },
      ),
    },
  ],
};
