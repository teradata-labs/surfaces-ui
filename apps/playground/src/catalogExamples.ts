import { lineageSpec } from "@surfaces-ui/components";
import { SITE_COMPONENT_NAMES, type SurfaceComponent } from "@surfaces-ui/spec";
import { DEMO_LINEAGE } from "./demoLineage.js";
import { cohortExample, treeExample } from "./analysisSamples.js";
import { STATE_SALES } from "./places.js";
import { definitionOf } from "./componentCatalogs.js";
import { type SeedIssue, type SeedPii, joinsOf, seedById, seedSemanticModels } from "@surfaces-ui/seeds";
import { type DataFocus, focusFor } from "./focus.js";
import { type ActiveSource, firstTable } from "./source.js";

/** How the sidebar groups the catalog. A component missing here is listed under "Other", so nothing is hidden. */
export const GROUPS: [string, string[]][] = [
  ["Layout and text", ["Text", "Row", "Column", "Grid", "Card", "Tabs", "Icon", "Divider", "Badge", "KeyValue", "Stat", "Progress", "Link", "Markdown", "Image", "Message", "Conversation", "CodeBlock", "Table"]],
  ["Reports and exploring", ["ReportBuilder", "Explorer", "FilterBar", "FilterSearch", "FilterSelect", "DateRangePicker"]],
  ["Data views", ["DataGrid", "RowList", "Chart", "PivotTable", "QueryResult", "Metric", "Sparkline", "BulletGraph", "SmallMultiples", "GeoMap", "CohortGrid", "MetricTree", "TreeTable", "ExportButton", "QueryPlan", "SqlEditor"]],
  ["Discovery and modelling", ["DataSearch", "ObjectBrowser", "ObjectDetail", "RelationshipGraph", "NodeGraph", "ModelDiagram", "AskData", "ContextBuilder", "SourceList", "FileBrowser", "SemanticModelEditor"]],
  ["Inputs and forms", ["Form", "RecordForm", "TextField", "NumberField", "ChoicePicker", "CheckBox", "DateTimeInput", "Slider", "Button"]],
  ["Decisions and review", ["DecisionCard", "AskCard", "AskPointer", "Chips", "Checklist", "SqlProposal", "PlanReview", "PiiReview", "StepFlow"]],
  ["Alerts", ["AlertList", "AlertEditor"]],
  ["Lineage", ["ColumnLineage", "ColumnLineageView"]],
  ["Pipelines", ["PipelineGraph", "PipelineView", "RunHistory", "QualityScorecard", "PipelineQuality", "ExpectationsPanel", "SchemaDiff", "StreamMetrics", "IngestWizard"]],
  ["Host", ["ThemeSwitch"]],
  ["Site", [...SITE_COMPONENT_NAMES]],
];

const columnWords = (name: string) => {
  const words = name.replace(/_+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : name;
};

const PII_CATEGORY: Record<SeedPii, string> = {
  name: "name",
  email: "email",
  phone: "phone",
  address: "address",
  birth_date: "date_of_birth",
  government_id: "government_id",
  account_number: "financial",
  health: "health",
  location: "location",
  device_id: "network",
};
const ISSUE_TITLE: Record<SeedIssue["kind"], string> = {
  nulls: "Fill or flag missing values",
  duplicates: "Remove repeated rows",
  orphans: "Drop rows that point at nothing",
  out_of_range: "Correct values out of range",
  inconsistent: "Make spellings consistent",
};

/** A small, fixed number from a name, so made-up counts stay the same on every load. */
const spread = (text: string, max: number) => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % max;

/**
 * Examples built from the picked sample model: its first pipeline, its rules, its personal columns and its planted
 * problems. Undefined when the component is not one of these, or the source is not a sample model.
 */
function seedExample(name: string, props: Record<string, unknown>, sourceId: string): Record<string, unknown> | undefined {
  const seed = seedById(sourceId);
  if (!seed) return undefined;
  const pipeline = seed.pipelines[0];
  const built = new Set(pipeline?.datasets.map((d) => d.name) ?? []);
  switch (name) {
    case "PipelineGraph": {
      if (!pipeline) return undefined;
      const sources = [...new Set(pipeline.datasets.flatMap((d) => d.depends ?? []).filter((t) => !built.has(t)))];
      return {
        nodes: [
          ...sources.map((t) => ({ id: t, name: t, kind: "source" })),
          ...pipeline.datasets.map((d, i) => ({
            id: d.name,
            name: d.name,
            kind: d.kind === "view" ? "view" : "materializedView",
            ...(d.layer ? { layer: d.layer } : {}),
            status: i === pipeline.datasets.length - 1 ? "running" : "completed",
          })),
        ],
        edges: pipeline.datasets.flatMap((d) => (d.depends ?? []).map((from) => ({ from, to: d.name }))),
      };
    }
    case "RunHistory": {
      if (!pipeline) return undefined;
      const day = (n: number, minutes: number) => new Date(Date.UTC(2026, 10, 12 - n, 2, minutes)).toISOString();
      const names = pipeline.datasets.map((d) => d.name);
      return {
        runs: [
          { id: `${pipeline.id}-42`, state: "completed", startTime: day(0, 0), endTime: day(0, 1), trigger: "schedule", datasets: names },
          { id: `${pipeline.id}-41`, state: "failed", startTime: day(1, 0), endTime: day(1, 2), trigger: "schedule", datasets: names, errorMessage: `A check on ${names.at(-1)} failed.` },
          { id: `${pipeline.id}-40`, state: "completed", startTime: day(2, 0), endTime: day(2, 1), trigger: "manual", refreshKind: "fullRefresh", datasets: names },
        ],
      };
    }
    case "QualityScorecard": {
      // The picked model's own checks, with fourteen nights of results made up from each check's name.
      if (!pipeline) return undefined;
      const nights = 14;
      const night = (n: number) => new Date(Date.UTC(2026, 10, 12 - (nights - 1 - n), 2, 0)).toISOString();
      // Most checks pass every night; some began failing, one recovered, one finds a row now and then.
      const history = (name: string): number[] => {
        const kind = spread(name, 9);
        return Array.from({ length: nights }, (_, n) => {
          if (kind === 0) return n >= nights - 3 ? 4 + (n - (nights - 3)) * 5 : 0;
          if (kind === 1) return n === nights - 1 ? 12 : 0;
          if (kind === 2) return n >= nights - 6 && n < nights - 1 ? 3 : 0;
          if (kind === 3) return n % 5 === 2 ? 1 : 0;
          return 0;
        });
      };
      const words = (check: NonNullable<(typeof pipeline.datasets)[number]["checks"]>[number]) => {
        const column = (check.columns ?? []).join(", ");
        if (check.kind === "unique") return `${column} never repeats`;
        if (check.kind === "not_null") return `${column} is never empty`;
        if (check.kind === "relationships") return `every ${column} is found in ${check.to?.table ?? "its table"}`;
        if (check.kind === "accepted_values") return `${column} is one of ${(check.values ?? []).join(", ")}`;
        return "the row count is in range";
      };
      const datasets = pipeline.datasets
        .map((d) => ({
          name: d.name,
          checks: [
            ...(d.primaryKey ?? []).slice(0, 1).map((column) => ({ name: `unique_${column}`, description: `${column} never repeats`, severity: "fail" as const })),
            ...(d.checks ?? []).slice(0, 4).map((check) => ({ name: check.name ?? [check.kind, ...(check.columns ?? [])].join("_"), description: words(check), severity: check.severity ?? ("fail" as const) })),
          ].map((check) => ({ ...check, results: history(`${d.name}.${check.name}`) })),
        }))
        .filter((d) => d.checks.length > 0)
        .slice(0, 6);
      if (datasets.length === 0) return undefined;
      return { label: pipeline.name, runs: Array.from({ length: nights }, (_, n) => ({ id: `${pipeline.id}-${29 + n}`, at: night(n) })), datasets, action: { event: { name: "open_failing" } } };
    }
    case "PipelineQuality":
      return pipeline ? { ...props, pipelineId: pipeline.id } : undefined;
    case "ExpectationsPanel": {
      const rules = (pipeline?.datasets ?? []).flatMap((d) => (d.expectations ?? []).map((e) => ({ ...e, dataset: d.name })));
      if (rules.length === 0) return undefined;
      return {
        expectations: rules.slice(0, 8).map((r) => {
          const failed = spread(r.name, 60);
          return { name: r.name, dataset: r.dataset, constraint: r.constraint, action: r.action ?? "warn", passedRecords: 1000 - failed, failedRecords: failed };
        }),
      };
    }
    case "PiiReview": {
      const table = seed.tables.find((t) => t.columns.some((c) => c.pii));
      if (!table) return undefined;
      return {
        ...props,
        table: table.name,
        columns: table.columns.slice(0, 12).map((c) => ({ name: c.name, type: c.type, ...(c.pii ? { category: PII_CATEGORY[c.pii], basis: "name" } : {}) })),
      };
    }
    case "PlanReview": {
      if (seed.issues.length === 0) return undefined;
      const tables = [...new Set(seed.issues.map((i) => i.table))];
      return {
        ...props,
        title: `Clean the ${seed.title.toLowerCase()} data`,
        summary: `${seed.issues.length} problems found in ${tables.join(", ")} before they feed a dashboard.`,
        steps: seed.issues.slice(0, 5).map((issue, i) => ({
          id: `step-${i + 1}`,
          title: `${ISSUE_TITLE[issue.kind]} in ${issue.table}${issue.column ? `.${issue.column}` : ""}`,
          detail: issue.description,
          kind: "Clean",
          affects: issue.table,
          sql: issue.sql,
          // Removing rows cannot be taken back once the dashboard reads them, so it starts unticked.
          ...(issue.kind === "duplicates" || issue.kind === "orphans" ? { risk: "high" } : {}),
        })),
      };
    }
    case "StepFlow":
      return {
        ...props,
        label: `Connect the ${seed.title.toLowerCase()} data`,
        steps: [
          { id: "find", title: `Find the ${seed.tables.length} tables`, status: "done" },
          { id: "secret", title: "Add the credential on the server", detail: "Set the secret's variables on the server, then tell me.", status: "waiting" },
          { id: "test", title: "Test the connection", status: "pending" },
        ],
      };
    case "PipelineView":
      return pipeline ? { ...props, pipelineId: pipeline.id } : undefined;
    case "DatasetReview": {
      const dataset = pipeline?.datasets.at(-1);
      if (!pipeline || !dataset) return undefined;
      return {
        ...props,
        pipeline: {
          id: pipeline.id,
          name: pipeline.name,
          sourceId,
          datasets: pipeline.datasets.map((d) => ({
            name: d.name,
            sql: d.sql,
            ...(d.depends ? { inputs: d.depends, inputsDeclared: true } : {}),
            ...(d.grain ? { grain: d.grain } : {}),
            ...(d.primaryKey ? { primaryKey: d.primaryKey } : {}),
            ...(d.columns ? { columns: d.columns } : {}),
          })),
        },
        dataset: dataset.name,
      };
    }
    default:
      return undefined;
  }
}

/**
 * The example's props without `id` and `component`, rewritten for the data
 * picked in the sidebar: the catalog's examples are written against the
 * sample orders, so their source, SQL and columns are swapped for the picked
 * dataset's own measures, breakdowns and tables.
 */
/**
 * Examples that hold no query but are worded for the sample orders (a heading, a headline figure, a block of SQL, a
 * proposal to a model, files to bring in), reworded from the picked model's own dashboard, tables and starter model.
 */
function wordedExample(name: string, props: Record<string, unknown>, f: DataFocus, sourceId: string): Record<string, unknown> | undefined {
  const seed = seedById(sourceId);
  if (!seed) return undefined;
  const b = f.breakdown;
  const grouped = `SELECT ${b.x}, COUNT(*) AS n\nFROM (${b.sql}) AS t\nGROUP BY ${b.x}\nORDER BY n DESC`;
  switch (name) {
    case "Text":
      return { ...props, text: f.title };
    case "Stat":
      return { label: f.measure.label, value: { "@path": "/revenue" }, delta: "+5.4% vs last quarter", tone: "positive" };
    case "SqlEditor":
      return { ...props, sql: `SELECT * FROM ${f.table}` };
    case "CodeBlock":
      return { ...props, code: grouped };
    case "IngestWizard":
      return { ...props, location: `s3://acme-lake/landing/${f.table}/*.parquet` };
    // The picked seed's own starter model; a proposal written for the retail model would name fields this one lacks.
    case "SemanticModelEditor": {
      const model = seedSemanticModels(seed)[0];
      return model ? (model.name === props.model ? props : { model: model.name, proposedBy: "the analytics agent" }) : props;
    }
    default:
      return undefined;
  }
}

/**
 * What a `RowList` example draws for each row: a card of the picked table's first columns, each read from the row
 * by a relative path. Undefined where the table's columns are not known here (a source that is not a sample model).
 */
export function rowTemplate(props: Record<string, unknown>): SurfaceComponent[] | undefined {
  const seed = typeof props.sourceId === "string" ? seedById(props.sourceId) : undefined;
  const table = seed?.tables.find((t) => typeof props.sql === "string" && props.sql.trim().endsWith(` ${t.name}`));
  if (!table || typeof props.child !== "string") return undefined;
  const [first, ...rest] = table.columns.slice(0, 5).map((c) => c.name);
  if (!first) return undefined;
  const id = props.child;
  return [
    { id, component: "Card", child: `${id}-body` },
    { id: `${id}-body`, component: "Column", children: [`${id}-title`, ...(rest.length > 0 ? [`${id}-facts`] : [])] },
    { id: `${id}-title`, component: "Text", variant: "h4", text: { "@call": "formatString", args: { value: `${first} \${${first}|–}` } } },
    ...(rest.length > 0 ? [{ id: `${id}-facts`, component: "KeyValue", items: rest.map((column) => ({ label: column, value: { "@call": "formatString", args: { value: `\${${column}|–}` } } })) }] : []),
  ];
}

export function exampleProps(name: string, source: ActiveSource, thirds?: { to: number; label: string }[]): Record<string, unknown> {
  // An app component has no catalog entry; its page starts from its own example.
  const definition = definitionOf(name);
  if (!definition) return {};
  const { id: _id, component: _component, ...props } = definition.example;
  // A record form saves through an operation the server defines. The playground has one of its own (`demoOperations`),
  // for a new record: it draws its fields and checks what is entered, and keeps nothing.
  // Alerts read the picked model's headline number, as the playground's own alerts do (`demoAlerts`).
  if (name === "AlertList") return { sourceId: String(exampleProps("Metric", source).sourceId ?? source.sourceId), subscriber: "you@example.com", action: { event: { name: "edit_alert" } } };
  if (name === "AlertEditor") {
    const metric = exampleProps("Metric", source) as { sourceId?: string; sql?: string; column?: string; aggregate?: string; label?: string };
    const aggregate = ["sum", "avg", "count", "count_distinct", "min", "max", "median"].includes(metric.aggregate ?? "") ? metric.aggregate : "sum";
    return { name: `${metric.label ?? "Headline number"} over plan`, description: "Tell finance: the plan for the quarter is being passed.", sourceId: metric.sourceId ?? source.sourceId, sql: metric.sql ?? "", column: metric.column ?? "", aggregate, comparison: "above", threshold: 1000, every: "1h", subscribers: ["finance@example.com"], proposedBy: "Analyst agent", action: { event: { name: "alert_saved" } } };
  }
  // Lineage is the playground's own made-up one (`demoLineage`), whichever data is picked.
  if (name === "ColumnLineage") return { label: "Sales lineage", ...lineageSpec(DEMO_LINEAGE), selected: { table: "orders_clean", column: "revenue" } };
  if (name === "ColumnLineageView") return { sourceId: source.sourceId, table: "daily_sales", column: "revenue", direction: "upstream" };
  if (name === "RecordForm") return { label: "Ticket", save: { operation: "add-ticket", label: "Add ticket" } };
  // Pipelines, quality rules, personal data and cleaning plans come from the picked model itself, not the catalog's
  // own example, so they change with the data picker as everything else does.
  const seeded = seedExample(name, props, source.sourceId);
  if (seeded) return seeded;
  const f = focusFor(source.sourceId, firstTable(source));
  const worded = wordedExample(name, props, f, source.sourceId);
  if (worded) return worded;
  // Enough rows that only those in view are drawn: scroll under Products.
  if (name === "TreeTable") {
    const given = props as { rows: Record<string, unknown>[] };
    const skus = Array.from({ length: 300 }, (_, i) => ({ id: `sku-${i + 1}`, parent: "products", cells: { name: `SKU ${String(i + 1).padStart(4, "0")}`, actual: `$${(120 + ((i * 37) % 400)).toLocaleString("en-US")}` } }));
    return { ...props, rows: [...given.rows, { id: "products", cells: { name: "Products (300)", actual: "$96,400" } }, ...skus], expanded: ["ops", "products"], height: 420 };
  }
  // Retention and a number's parts need rows no sample table holds (`analysisSamples.ts`): real SQL, on the picked source.
  if (name === "CohortGrid") return { ...cohortExample(source.sourceId) };
  if (name === "MetricTree") return { ...treeExample(source.sourceId) };
  if (name === "DateRangePicker") return { ...props, label: columnWords(f.trend.x), column: f.trend.x };
  if (!JSON.stringify(props).includes('"lake"')) return props;
  const sourceId = source.sourceId;
  const { measure: m, breakdown: b, trend: t, series } = f;
  const measure = { sql: m.sql, ...(m.column ? { column: m.column } : {}), aggregate: m.aggregate, label: m.label, ...(m.format ? { format: m.format } : {}) };
  const grouped = `SELECT ${b.x}, COUNT(*) AS n\nFROM (${b.sql}) AS t\nGROUP BY ${b.x}\nORDER BY n DESC`;
  const seed = seedById(sourceId);
  // A press on a row writes its key (the table's first column) to /chosen, as a detail view would follow.
  const key = seed?.tables.find((t) => t.name === f.table)?.columns[0]?.name;
  const choosable = key ? { rowKey: key, select: { "@path": "/chosen" } } : {};
  switch (name) {
    case "Metric":
      return { sourceId, ...measure };
    case "DataGrid":
      return { ...props, sourceId, sql: f.rowsSql, ...choosable };
    case "QueryResult":
      return { ...props, sourceId, sql: f.rowsSql };
    case "RowList":
      return { sourceId, sql: f.rowsSql, child: "row", label: f.table, pageSize: 6, layout: "grid", ...choosable };
    case "Chart":
      return { sourceId, sql: b.sql, type: "bar", x: b.x, y: b.y, ...(b.yTitle ? { yTitle: b.yTitle } : {}), label: `${b.label}, largest first` };
    case "PivotTable":
      return series.splitBy
        ? { sourceId, sql: series.sql, rows: [series.splitBy], columns: [{ column: series.x, grain: "quarter" }], measures: series.y }
        : { sourceId, sql: b.sql, rows: [b.x], measures: b.y };
    case "Sparkline":
      return { sourceId, sql: t.sql, x: t.x, grain: "month", ...(t.column ? { column: t.column } : {}), aggregate: t.aggregate, label: t.label, ...(t.format ? { format: t.format } : {}) };
    case "SmallMultiples": {
      const by = series.splitBy ?? b.x;
      return series.splitBy
        ? { sourceId, sql: series.sql, by, x: series.x, xGrain: "month", y: series.y[0], yFormat: "compact", label: series.label }
        : { sourceId, sql: t.sql, by, x: t.x, xGrain: "month", y: { ...(t.column ? { column: t.column } : {}), aggregate: t.aggregate, label: t.label }, yFormat: "compact" };
    }
    case "ExportButton":
      return { sourceId, sql: f.rowsSql, name: f.table.replace(/[^\w.-]+/g, "-") };
    // No sample table names a state, so the rows are written out: real SQL over real shapes, on any source.
    case "GeoMap":
      return { ...props, sourceId, sql: STATE_SALES, region: "state", value: { column: "sales", aggregate: "sum", label: "Sales" } };
    case "BulletGraph": {
      const a = f.amount;
      if (!a.column || !thirds) return { ...props, sourceId: source.sampleId };
      return { sourceId, sql: a.sql, column: a.column, aggregate: "avg", label: `${a.label}, average per row`, ...(a.format ? { format: a.format } : {}), ranges: thirds };
    }
    case "SqlProposal":
      return { sourceId, title: b.label, sql: grouped };
    case "QueryPlan":
      return { sourceId, sql: grouped };
    case "ObjectDetail":
    case "RelationshipGraph":
      return { ...props, sourceId, table: f.table };
    case "ContextBuilder":
      return { ...props, name: f.title, tables: [{ sourceId, table: f.table }] };
    case "ModelDiagram": {
      if (!seed) return { ...props, sourceId };
      const names = seed.tables.filter((t) => t.name === f.table || (t.foreignKeys ?? []).some((k) => k.table === f.table) || seed.tables.find((x) => x.name === f.table)?.foreignKeys?.some((k) => k.table === t.name)).map((t) => t.name).slice(0, 4);
      return { ...props, sourceId, tables: names, joins: joinsOf(seed.tables, names) };
    }
    case "KeyValue":
      return { ...props, items: [{ label: "Source", value: sourceId }, { label: "Rows", value: { "@path": "/rows" } }] };
    // Pills are generated from the picked data's own columns, so nothing written for the sample orders is carried over.
    case "ReportBuilder":
      return { sourceId, sql: f.cross.sql, title: `${f.title} report`, tiles: [{ id: "headline", rows: [], values: [f.cross.measure.column, "rows"], span: 3 }, { id: "by-first", rows: [f.cross.dimensions[0]], values: [f.cross.measure.column], span: 3 }], draft: { rows: [f.cross.dimensions[0]], values: [f.cross.measure.column] } };
    case "Explorer":
      return { sourceId, sql: f.cross.sql, rows: [f.cross.dimensions[0]], values: [f.cross.measure.column] };
    case "FilterBar":
      return { sourceId, sql: f.cross.sql, filters: { "@path": "/filters" }, columns: [...f.cross.dimensions, f.cross.time] };
    case "FileBrowser":
      return { sourceId, local: true, height: 360 };
    default:
      return JSON.parse(JSON.stringify(props).replaceAll('"lake"', JSON.stringify(sourceId))) as Record<string, unknown>;
  }
}


const ASK = { asker: { name: "Data agent" }, action: { event: { name: "answer" } } };
const RUN = { step: "Step 1 of 2", run: "PDF to Teradata tables" };
const LONG_SQL = [
  "INSERT INTO sales.revenue_monthly (month, region, product_line, revenue, orders, returns)",
  "SELECT DATE_TRUNC('month', o.ordered_at) AS month,",
  "       c.region,",
  "       p.product_line,",
  "       SUM(l.amount) AS revenue,",
  "       COUNT(DISTINCT o.order_id) AS orders,",
  "       SUM(CASE WHEN l.refunded THEN 1 ELSE 0 END) AS returns",
  "FROM sales.orders o",
  "JOIN sales.order_lines l ON l.order_id = o.order_id",
  "JOIN sales.customers c ON c.customer_id = o.customer_id",
  "JOIN sales.products p ON p.product_id = l.product_id",
  "WHERE o.ordered_at >= DATE '2025-01-01'",
  "  AND o.status <> 'cancelled'",
  "GROUP BY 1, 2, 3;",
  "DELETE FROM sales.revenue_monthly WHERE month < DATE '2023-01-01';",
].join("\n");

const CHART_REGIONS = "SELECT * FROM (VALUES ('North', 120), ('East', 95), ('South', 72), ('West', 40)) AS t(region, orders)";
/** What a chart variant keeps of the catalog's own example: the source it reads. */
const CHART_BASE = (example: Record<string, unknown>) => ({ sourceId: example.sourceId });

/**
 * Named examples a component's page offers beside its catalog example, so every kind and state can be seen without
 * editing the props by hand. Each is the whole set of props.
 */
export const EXAMPLE_VARIANTS: Record<string, { label: string; props: Record<string, unknown> | ((example: Record<string, unknown>) => Record<string, unknown>) }[]> = {
  // Charts that print their values, mark what passes a limit and name themselves, over rows written in the query so every source draws the same.
  Chart: [
    { label: "Values on bars", props: (example) => ({ ...CHART_BASE(example), sql: CHART_REGIONS, type: "bar", x: "region", y: [{ column: "orders", aggregate: "sum", label: "Orders" }], title: "Orders by region" }) },
    { label: "A funnel", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES ('Visited', 1240), ('Signed up', 620), ('Verified', 410), ('Subscribed', 150)) AS t(stage, users)", type: "funnel", x: "stage", y: [{ column: "users", aggregate: "sum", label: "Users" }], values: { Visited: {}, "Signed up": {}, Verified: {}, Subscribed: {} }, title: "Sign-up funnel" }) },
    { label: "A heat map with an empty cell", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES ('Mon', 'North', 120), ('Tue', 'North', 90), ('Wed', 'North', 60), ('Mon', 'South', 40), ('Tue', 'South', 70)) AS t(weekday, region, orders)", type: "heatmap", x: "weekday", splitBy: "region", y: [{ column: "orders", aggregate: "sum", label: "Orders" }], title: "Orders by region and weekday" }) },
    { label: "Marks past a limit", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES ('North', 58), ('East', 51), ('South', 44), ('West', 39)) AS t(region, minutes)", type: "bar", x: "region", y: [{ column: "minutes", aggregate: "max", label: "Slowest response (minutes)" }], references: [{ value: 48, label: "Service limit", emphasize: "above" }], title: "Slowest response by region" }) },
    { label: "A heat map by month", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT d::DATE AS month, p AS program, ((month(d) * 13 + year(d) + length(p) * 7) % 90 + 20) AS days FROM generate_series(DATE '2025-01-01', DATE '2026-09-01', INTERVAL 1 MONTH) AS g(d), (VALUES ('LEAP-1A'), ('CF34'), ('GE9X')) AS t(p)", type: "heatmap", x: "month", splitBy: "program", y: [{ column: "days", aggregate: "sum", label: "Days" }], unit: "days", title: "Days of delay by programme and month" }) },
    { label: "A flow with a long tail", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT 'Source ' || lpad(i::VARCHAR, 2, '0') AS source, 'Cause ' || (i % 3)::VARCHAR AS target, CASE WHEN i = 1 THEN 900 ELSE 12 - i % 3 END AS lines FROM range(1, 15) AS t(i)", type: "sankey", x: "source", splitBy: "target", y: [{ column: "lines", aggregate: "sum", label: "Order lines" }], title: "Order lines from source to cause", height: 420 }) },
    { label: "A tangled flow", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES ('Alpha', 'North', 50), ('Beta', 'East', 40), ('Gamma', 'West', 30), ('Delta', 'West', 40), ('West', 'Paid', 70), ('East', 'Paid', 40), ('North', 'Free', 50)) AS t(source, target, lines)", type: "sankey", x: "source", splitBy: "target", y: [{ column: "lines", aggregate: "sum", label: "Order lines" }], title: "Order lines from source to outcome", height: 360 }) },
    { label: "A month with no value", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES ('Jan', 502), ('Feb', 790), ('Mar', 829), (NULL, 3846)) AS t(month, units)", type: "bar", x: "month", y: [{ column: "units", aggregate: "sum", label: "Units" }], title: "Units by month" }) },
    { label: "A region with no value", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES ('North', 502), ('South', 790), (NULL, 3846)) AS t(region, units)", type: "bar", x: "region", y: [{ column: "units", aggregate: "sum", label: "Units" }], title: "Units by region", summary: true }) },
    { label: "Two years past a target", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES ('Jan', '2025', 610), ('Jan', '2026', 404), ('Feb', '2025', 905), ('Feb', '2026', 528), ('Mar', '2025', 760), ('Mar', '2026', 699), ('Apr', '2025', 1205), ('Apr', '2026', 965)) AS t(month, year, orders)", type: "bar", x: "month", splitBy: "year", sort: "x", y: [{ column: "orders", aggregate: "sum", label: "Orders" }], references: [{ value: 800, label: "Target", emphasize: "above" }], title: "Orders by month" }) },
    { label: "Many months past a limit", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT DATE '2024-01-01' + INTERVAL (m) MONTH AS month, 120 + (m * 37 % 11) * 70 + CASE WHEN m IN (1, 14, 25, 26) THEN 750 ELSE 0 END AS days FROM range(33) AS t(m)", type: "bar", x: "month", xGrain: "month", y: [{ column: "days", aggregate: "sum", label: "Days of delay" }], references: [{ value: 900, label: "Limit: 900 days", emphasize: "above" }], title: "Days of delay per month against the limit" }) },
    { label: "Months split by year, one year short", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES (DATE '2026-01-01', '2025', 610), (DATE '2026-01-01', '2026', 404), (DATE '2026-02-01', '2025', 905), (DATE '2026-02-01', '2026', 528), (DATE '2026-03-01', '2025', 760), (DATE '2026-03-01', '2026', 699), (DATE '2026-04-01', '2025', 1205), (DATE '2026-04-01', '2026', 965), (DATE '2026-05-01', '2025', 700), (DATE '2026-06-01', '2025', 640), (DATE '2026-07-01', '2025', 500), (DATE '2026-08-01', '2025', 450)) AS t(month, year, orders)", type: "bar", x: "month", xGrain: "month", splitBy: "year", y: [{ column: "orders", aggregate: "sum", label: "Orders" }], title: "Orders by month and year" }) },
    { label: "Few bars", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT * FROM (VALUES ('North', 120), ('East', 95), ('South', 72)) AS t(region, orders)", type: "bar", x: "region", y: [{ column: "orders", aggregate: "sum", label: "Orders" }], title: "Orders by region" }) },
    { label: "A caption and a summary", props: (example) => ({ ...CHART_BASE(example), sql: CHART_REGIONS, type: "bar", x: "region", y: [{ column: "orders", aggregate: "sum", label: "Orders" }], title: "Orders by region", caption: "North orders the most; West the least.", summary: true }) },
    { label: "A year start on the axis", props: (example) => ({ ...CHART_BASE(example), sql: "SELECT DATE '2025-11-01' + INTERVAL (m) MONTH AS month, 900 + m * 60 AS orders FROM range(6) AS t(m)", type: "bar", x: "month", xGrain: "month", y: [{ column: "orders", aggregate: "sum", label: "Orders" }], title: "Orders by month" }) },
  ],
  // Picking is opt-in: the catalog's own example has no check marks, and these turn them on over the picked data.
  ObjectBrowser: [{ label: "With check marks", props: (example) => ({ ...example, checkboxes: true }) }],
  FileBrowser: [{ label: "With check marks", props: (example) => ({ ...example, checkboxes: true }) }],
  TreeTable: [{ label: "With check marks", props: (example) => ({ ...example, checkboxes: true }) }],
  AskCard: [
    { label: "Answer, in a chat", props: { kind: "answer", question: "Which time period should the report cover?", placeholder: "For example, the last 12 months", ...ASK } },
    {
      label: "Choice, in a run",
      props: {
        kind: "choice",
        question: "Which database should I load the tables into?",
        ...RUN,
        options: [
          { id: "sales", label: "sales", description: "Where the revenue tables live." },
          { id: "sandbox", label: "sandbox", description: "A scratch area." },
        ],
        allowOther: true,
        ...ASK,
      },
    },
    { label: "File", props: { kind: "file", question: "Upload the PDF with the tables to load.", ...RUN, types: ["PDF"], maxSizeMb: 25, workspaceFiles: true, ...ASK } },
    { label: "Connector", props: { kind: "connector", question: "Connect Teradata so I can create the tables.", ...RUN, connector: { name: "Teradata" }, ...ASK } },
    { label: "Connector, connected", props: { kind: "connector", question: "Connect Teradata so I can create the tables.", ...RUN, connector: { name: "Teradata", connected: true }, ...ASK } },
    {
      label: "Approval",
      props: {
        kind: "approval",
        question: "Create the table and load 1,204 rows?",
        ...RUN,
        sql: "CREATE TABLE sales.invoices (\n  invoice_id INTEGER,\n  customer VARCHAR(200),\n  amount DECIMAL(12,2),\n  issued_on DATE\n);",
        statements: 2,
        engine: "Teradata",
        held: "Held by Safe defaults: writes need a review",
        ...ASK,
      },
    },
    {
      label: "Approval, SQL too long",
      props: { kind: "approval", question: "Rebuild the monthly revenue table?", sql: LONG_SQL, statements: 2, engine: "Teradata", held: "Held by Safe defaults: writes and deletes need a review", truncated: true, ...ASK },
    },
    {
      label: "Review",
      props: {
        kind: "review",
        question: "Check the tables I made from the PDF before I load them.",
        ...RUN,
        summary: ["3 tables, 1,204 rows", "2 columns had no header; named them col_7 and col_8", "14 amounts were text and were converted"],
        ...ASK,
      },
    },
    { label: "Sending", props: { kind: "answer", question: "Which time period should the report cover?", busy: true, ...ASK } },
    { label: "Couldn't send", props: { kind: "answer", question: "Which time period should the report cover?", error: "The answer didn't reach the agent. Try again.", ...ASK } },
    { label: "Settled", props: { kind: "answer", question: "Which time period should the report cover?", settled: { action: "send", value: "Last 12 months" }, ...ASK } },
    { label: "Settled, rejected", props: { kind: "approval", question: "Create the table and load 1,204 rows?", sql: "CREATE TABLE sales.invoices (invoice_id INTEGER);", engine: "Teradata", settled: { action: "reject", note: "Load into sandbox first." }, ...ASK } },
  ],
};
