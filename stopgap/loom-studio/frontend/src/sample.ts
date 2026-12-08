import { memoryStorage } from "@surfaces-ui/data";
import { type AgentBackend, agentEvent, scriptedAgent } from "@surfaces-ui/agent";
import { type DataSource, memoryDataSource } from "@surfaces-ui/data";
import { StepStatus } from "@surfaces-ui/proto";
import { type AppDocument, analyticsCatalog } from "@surfaces-ui/spec";
import type { Backend, Change, ProjectState, ServiceState, VersionEntry } from "./backend.js";

/**
 * The sample project: a small account desk over rows held in the page, and an agent whose turns are written here.
 * It is what the window shows when no Studio process is behind it, and it says so on screen. The in-memory source
 * reads whole tables only (`SELECT * FROM t`), so every query in the sample app is one.
 */

const SOURCE = "app";
const C = analyticsCatalog.id;

const owners = ["Priya", "Tomás", "Wen", "Amara"];
const industries = ["Retail", "Banking", "Telecom", "Healthcare", "Manufacturing"];
const regions = ["Americas", "EMEA", "APAC"];
const names = ["Northwind Foods", "Harbor Bank", "Skyline Mobile", "Cedar Health", "Ironworks Co", "Lumen Retail", "Atlas Freight", "Blue Mesa Credit", "Verde Pharma", "Kestrel Air", "Orchard Markets", "Pioneer Mutual", "Summit Telecom", "Granite Steel", "Riverbend Clinics", "Juniper Stores"];
const accounts = names.map((name, i) => ({
  account_id: `A${String(i + 1).padStart(3, "0")}`,
  name,
  industry: industries[i % industries.length]!,
  region: regions[i % regions.length]!,
  owner: owners[i % owners.length]!,
  arr: 40000 + ((i * 37) % 11) * 28000,
  health: 52 + ((i * 13) % 45),
  renewal: `2027-${String((i % 12) + 1).padStart(2, "0")}-15`,
}));
const stages = ["Qualify", "Discover", "Propose", "Negotiate", "Won"];
const deals = Array.from({ length: 34 }, (_, i) => {
  const account = accounts[(i * 5) % accounts.length]!;
  return {
    deal_id: `D${String(i + 1).padStart(3, "0")}`,
    account_id: account.account_id,
    account: account.name,
    stage: stages[(i * 3 + (i % 4)) % stages.length]!,
    amount: 12000 + ((i * 29) % 17) * 9000,
    owner: account.owner,
    close_date: `2027-${String((i % 6) + 1).padStart(2, "0")}-${String(((i * 7) % 27) + 1).padStart(2, "0")}`,
  };
});
const kinds = ["Call", "Email", "Workshop", "Health check"];
const activities = Array.from({ length: 40 }, (_, i) => {
  const account = accounts[(i * 3) % accounts.length]!;
  return {
    activity_id: i + 1,
    account_id: account.account_id,
    account: account.name,
    kind: kinds[i % kinds.length]!,
    owner: account.owner,
    happened_on: `2026-${String(11 + (i % 2)).padStart(2, "0")}-${String(((i * 5) % 27) + 1).padStart(2, "0")}`,
    note: ["Renewal terms sent", "Asked about usage report", "Ran onboarding session", "Flagged slow adoption", "Champion changed role"][i % 5]!,
  };
});

const page = (id: string, title: string, components: unknown[]) => ({ id, title, catalogId: C, a2ui: "1.0", components });
const all = (table: string) => `SELECT * FROM ${table}`;

const overview = page("overview", "Account desk", [
  { id: "root", component: "Column", children: ["heading", "numbers", "charts", "recentTitle", "recent"] },
  { id: "heading", component: "Text", text: "Account desk", variant: "h1" },
  { id: "numbers", component: "Grid", columns: 3, children: ["arr", "open", "health"] },
  { id: "arr", component: "Metric", sourceId: SOURCE, sql: all("accounts"), column: "arr", aggregate: "sum", label: "Recurring revenue", format: "currency" },
  { id: "open", component: "Metric", sourceId: SOURCE, sql: all("deals"), column: "amount", aggregate: "sum", label: "Pipeline", format: "currency" },
  { id: "health", component: "Metric", sourceId: SOURCE, sql: all("accounts"), column: "health", aggregate: "avg", label: "Average health" },
  { id: "charts", component: "Grid", columns: 2, children: ["byIndustry", "byRegion"] },
  { id: "byIndustry", component: "Chart", sourceId: SOURCE, sql: all("accounts"), type: "bar", x: "industry", y: [{ column: "arr", aggregate: "sum", label: "Recurring revenue" }], label: "Recurring revenue by industry", height: 260 },
  { id: "byRegion", component: "Chart", sourceId: SOURCE, sql: all("accounts"), type: "bar", x: "region", y: [{ column: "health", aggregate: "avg", label: "Average health" }], label: "Average health by region", height: 260 },
  { id: "recentTitle", component: "Text", text: "Recent activity", variant: "h2" },
  { id: "recent", component: "DataGrid", sourceId: SOURCE, sql: all("activities"), height: 260, label: "Recent activity" },
]);

const accountsPage = page("accounts", "Accounts", [
  { id: "root", component: "Column", children: ["heading", "filters", "list"] },
  { id: "heading", component: "Text", text: "Accounts", variant: "h1" },
  { id: "filters", component: "FilterBar", sourceId: SOURCE, sql: all("accounts"), filters: { "@path": "/app/filters" }, columns: ["industry", "region", "owner"] },
  {
    id: "list",
    component: "DataGrid",
    sourceId: SOURCE,
    sql: all("accounts"),
    height: 420,
    label: "Accounts",
    filters: { "@path": "/app/filters" },
    rowKey: "account_id",
    action: { functionCall: { "@call": "navigate", args: { to: "/accounts/[id]", values: { id: { "@path": "/@event/key" } } } } },
  },
]);

const one = [{ column: "account_id", op: "eq", values: [{ "@path": "/@route/id" }] }];
const accountPage = page("account", "Account", [
  { id: "root", component: "Column", children: ["back", "numbers", "dealsTitle", "deals", "activityTitle", "activity"] },
  { id: "back", component: "Link", text: "All accounts", url: "/accounts" },
  { id: "numbers", component: "Grid", columns: 3, children: ["arr", "health", "pipeline"] },
  { id: "arr", component: "Metric", sourceId: SOURCE, sql: all("accounts"), column: "arr", aggregate: "sum", label: "Recurring revenue", format: "currency", filters: one },
  { id: "health", component: "Metric", sourceId: SOURCE, sql: all("accounts"), column: "health", aggregate: "max", label: "Health", filters: one },
  { id: "pipeline", component: "Metric", sourceId: SOURCE, sql: all("deals"), column: "amount", aggregate: "sum", label: "Pipeline", format: "currency", filters: one },
  { id: "dealsTitle", component: "Text", text: "Deals", variant: "h2" },
  { id: "deals", component: "DataGrid", sourceId: SOURCE, sql: all("deals"), height: 220, label: "Deals", filters: one },
  { id: "activityTitle", component: "Text", text: "Activity", variant: "h2" },
  { id: "activity", component: "DataGrid", sourceId: SOURCE, sql: all("activities"), height: 220, label: "Activity", filters: one },
]);

const pipelinePage = page("pipeline", "Pipeline", [
  { id: "root", component: "Column", children: ["heading", "numbers", "byStage", "list"] },
  { id: "heading", component: "Text", text: "Pipeline", variant: "h1" },
  { id: "numbers", component: "Grid", columns: 3, children: ["total", "count", "largest"] },
  { id: "total", component: "Metric", sourceId: SOURCE, sql: all("deals"), column: "amount", aggregate: "sum", label: "Pipeline", format: "currency" },
  { id: "count", component: "Metric", sourceId: SOURCE, sql: all("deals"), aggregate: "count", label: "Deals" },
  { id: "largest", component: "Metric", sourceId: SOURCE, sql: all("deals"), column: "amount", aggregate: "max", label: "Largest deal", format: "currency" },
  { id: "byStage", component: "Chart", sourceId: SOURCE, sql: all("deals"), type: "bar", x: "stage", y: [{ column: "amount", aggregate: "sum", label: "Amount" }], label: "Amount by stage", height: 280 },
  { id: "list", component: "DataGrid", sourceId: SOURCE, sql: all("deals"), height: 320, label: "Deals" },
]);

const base = {
  id: "account-desk",
  title: "Account desk",
  catalogId: C,
  a2ui: "1.0",
  state: { filters: { type: "array", default: [], keep: "session" } },
};

/** The app as the sample project opens: an overview, the accounts and each account's page. */
export const sampleApp = {
  ...base,
  nav: [
    { label: "Overview", to: "/" },
    { label: "Accounts", to: "/accounts" },
  ],
  pages: [
    { route: "/", page: overview },
    { route: "/accounts", page: accountsPage },
    { route: "/accounts/[id]", page: accountPage },
  ],
} as unknown as AppDocument;

/** What the scripted agent sends when asked for a pipeline page: the same app with one page and one link more. */
export const sampleAppWithPipeline = {
  ...base,
  nav: [
    { label: "Overview", to: "/" },
    { label: "Accounts", to: "/accounts" },
    { label: "Pipeline", to: "/pipeline" },
  ],
  pages: [
    { route: "/", page: overview },
    { route: "/accounts", page: accountsPage },
    { route: "/accounts/[id]", page: accountPage },
    { route: "/pipeline", page: pipelinePage },
  ],
} as unknown as AppDocument;

const changes: Change[] = [
  { number: 1, appliedAt: "2026-12-07T09:12:04Z", summary: "created table accounts", sql: "CREATE TABLE accounts (\n  account_id VARCHAR PRIMARY KEY,\n  name VARCHAR NOT NULL,\n  industry VARCHAR,\n  region VARCHAR,\n  owner VARCHAR,\n  arr DECIMAL(12,2),\n  health INTEGER,\n  renewal DATE\n)" },
  { number: 2, appliedAt: "2026-12-07T09:12:05Z", summary: "loaded 16 rows into accounts from accounts.csv", sql: "INSERT INTO accounts SELECT * FROM read_csv('imports/accounts.csv')" },
  { number: 3, appliedAt: "2026-12-07T09:12:31Z", summary: "created table deals", sql: "CREATE TABLE deals (\n  deal_id VARCHAR PRIMARY KEY,\n  account_id VARCHAR REFERENCES accounts (account_id),\n  account VARCHAR,\n  stage VARCHAR,\n  amount DECIMAL(12,2),\n  owner VARCHAR,\n  close_date DATE\n)" },
  { number: 4, appliedAt: "2026-12-07T09:13:02Z", summary: "created table activities", sql: "CREATE TABLE activities (\n  activity_id INTEGER PRIMARY KEY,\n  account_id VARCHAR REFERENCES accounts (account_id),\n  account VARCHAR,\n  kind VARCHAR,\n  owner VARCHAR,\n  happened_on DATE,\n  note VARCHAR\n)" },
];

const notes = `# Account desk

For the customer success team at the customer. They open it on Monday to see which accounts need a call.

## Words and what they mean

- **Recurring revenue** is \`accounts.arr\`, in US dollars a year.
- **Health** is 0 to 100. Under 60 is at risk.
- **Pipeline** is the sum of \`deals.amount\` for deals not yet Won.
- An account's **owner** is the success manager, not the seller.

## Rules to keep

- Never show contact email addresses on a list page.
- Money is shown without cents.
`;

const services: ServiceState[] = [
  { name: "health-score", language: "go", description: "Works out each account's health from its activity every night and writes it to accounts.health.", running: true, path: "/p/account-desk/services/health-score/", error: "", log: ["09:14:02 listening on 127.0.0.1:41873", "09:14:02 next run at 02:00", "09:14:03 GET /healthz 200"], files: [], env: [], digest: "", approved: true, approvedBy: "", approvedAt: "" },
  { name: "usage-import", language: "python", description: "Reads the weekly usage export (an Excel file) with pandas and loads it into usage_weekly.", running: false, path: "/p/account-desk/services/usage-import/", error: "", log: ["09:20:11 stopped on request"], files: [], env: [], digest: "", approved: true, approvedBy: "", approvedAt: "" },
];

const step = (id: string, title: string, tool: string, status: StepStatus, detail = "", durationMs = 0) => agentEvent.step({ id, title, tool, status, detail, durationMs: BigInt(durationMs) });

/** A person-readable account of the sample conversation so far, drawn above the composer as the opening thread. */
export const sampleStarters = ["Add a pipeline page with deals by stage", "Flag accounts with health under 60", "Add a form to log a call"];

export function sampleBackend(): Backend {
  const listeners = new Set<(state: ProjectState) => void>();
  let state: ProjectState = {
    project: { id: "account-desk", title: "Account desk", description: "Which accounts need a call this week" },
    app: sampleApp,
    version: 2,
    versions: [
      { version: 2, savedAt: "2026-12-07T09:13:40Z", note: "Overview, accounts and a page for each account", author: "agent" },
      { version: 1, savedAt: "2026-12-07T09:11:50Z", note: "The empty app", author: "studio" },
    ],
    changes,
    notes,
    services,
    dataEpoch: 0,
    sample: true,
  };
  const older = new Map<number, AppDocument>([[2, sampleApp]]);
  const set = (next: Partial<ProjectState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  };
  const keep = (app: AppDocument, note: string, author: VersionEntry["author"]) => {
    const version = state.versions[0]!.version + 1;
    older.set(version, app);
    set({ app, version, versions: [{ version, savedAt: new Date().toISOString(), note, author }, ...state.versions] });
  };

  const dataSource: DataSource = memoryDataSource({ sourceId: SOURCE, tables: { accounts, deals, activities } });

  // The scripted agent: a turn that asks for a pipeline page looks at the data, sends an app that is refused once,
  // fixes it and is kept. Any other message gets a plain answer that says the agent is scripted.
  const agent: AgentBackend = scriptedAgent(async function* (request) {
    const said = request.input?.case === "text" ? request.input.value : "";
    if (!/pipeline|stage|deal/i.test(said)) {
      yield agentEvent.text("This is the sample project, and its agent is scripted: it only knows how to add the pipeline page. With Loom connected, this is where your request would be built.");
      yield agentEvent.done("sample", "scripted");
      return;
    }
    yield step("s1", "Read the notes for this app", "read_context", StepStatus.RUNNING);
    yield step("s1", "Read the notes for this app", "read_context", StepStatus.DONE, "", 40);
    yield step("s2", "Look at the deals table", "describe_table", StepStatus.RUNNING);
    yield step("s2", "Look at the deals table", "describe_table", StepStatus.DONE, "deals: deal_id, account_id, account, stage, amount, owner, close_date (34 rows)", 120);
    yield step("s3", "Send the app", "write_app", StepStatus.RUNNING);
    yield step("s3", "Send the app", "write_app", StepStatus.FAILED, "The app was not kept. Fix these and send it again:\n- /pages/3/page/components/5: the query has no column `value`. It has deal_id, account_id, account, stage, amount, owner, close_date.", 380);
    yield step("s4", "Send the app again", "write_app", StepStatus.RUNNING);
    keep(sampleAppWithPipeline, "Add a pipeline page with amount by stage", "agent");
    yield step("s4", "Send the app again", "write_app", StepStatus.DONE, "Kept as version 3. Routes: /, /accounts, /accounts/[id], /pipeline", 410);
    yield agentEvent.text("I added a **Pipeline** page: the total, the number of deals and the largest one, amount by stage as bars, and the deals underneath. It is in the navigation now. My first try named a column the table does not have; the check caught it and I fixed it.");
    yield agentEvent.suggestions(["Only count deals that are not Won", "Open a deal's account from the list"]);
    yield agentEvent.done("sample", "scripted");
  }, 350);

  return {
    dataSource,
    agent,
    conversation: memoryStorage(),
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async restore(version) {
      const app = older.get(version);
      if (app) keep(app, `Restored version ${version}`, "person");
    },
    async saveNotes(text) {
      set({ notes: text });
    },
    async setServiceRunning(name, running) {
      set({ services: state.services.map((s) => (s.name === name ? { ...s, running, log: [...s.log, `${new Date().toTimeString().slice(0, 8)} ${running ? "started" : "stopped on request"}`] } : s)) });
    },
  };
}
