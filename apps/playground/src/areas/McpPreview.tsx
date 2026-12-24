import { useTheme } from "@surfaces-ui/components";
import { hostStyleVariables } from "@surfaces-ui/tokens";
import { Client } from "@modelcontextprotocol/client";
import type { McpUiStyles } from "@modelcontextprotocol/ext-apps";
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { memoryPipelines } from "@surfaces-ui/data";
import { DatasetKind } from "@surfaces-ui/proto";
import { registerSurfacesApps } from "@surfaces-ui/mcp";
import appHtml from "@surfaces-ui/mcp/app.html?raw";
import { A2UI_VERSION, analyticsCatalog } from "@surfaces-ui/spec";
import { useEffect, useMemo, useRef, useState } from "react";
import { type DataFocus, focusFor } from "../focus.js";
import { type ActiveSource, firstTable } from "../source.js";

interface Sample {
  label: string;
  tool: string;
  args: Record<string, unknown>;
}

const v = A2UI_VERSION;
/** What a model might call, written against the picked data. */
function samples(f: DataFocus): Sample[] {
  const { breakdown: b, measure: m } = f;
  return [
    { label: "show_data_grid", tool: "show_data_grid", args: { sql: f.rowsSql, title: f.table } },
    { label: "show_chart", tool: "show_chart", args: { sql: b.sql, type: "bar", x: b.x, y: b.y, title: b.label } },
    { label: "show_query_result", tool: "show_query_result", args: { sql: f.rowsSql } },
    { label: "open_sql_editor", tool: "open_sql_editor", args: { sql: `SELECT ${b.x}, COUNT(*) AS n\nFROM (${b.sql}) AS t\nGROUP BY 1\nORDER BY n DESC` } },
    { label: "show_schema_explorer", tool: "show_schema_explorer", args: {} },
    {
      label: "render_surface (dashboard)",
      tool: "render_surface",
      args: {
        messages: [
          { version: v, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id } },
          {
            version: v,
            updateComponents: {
              surfaceId: "main",
              components: [
                { id: "root", component: "Column", children: ["title", "stats", "tabs", "ask"] },
                { id: "title", component: "Text", text: { "@path": "/title" }, variant: "h2" },
                { id: "stats", component: "Row", children: ["s1", "s2"] },
                { id: "s1", component: "Metric", sourceId: { "@path": "/source" }, sql: m.sql, ...(m.column ? { column: m.column } : {}), aggregate: m.aggregate, label: m.label, ...(m.format ? { format: m.format } : {}) },
                { id: "s2", component: "Sparkline", sourceId: { "@path": "/source" }, sql: f.trend.sql, x: f.trend.x, grain: "month", ...(f.trend.column ? { column: f.trend.column } : {}), aggregate: f.trend.aggregate, label: f.trend.label },
                { id: "tabs", component: "Tabs", tabs: [{ title: "Chart", child: "chart" }, { title: "Rows", child: "grid" }] },
                { id: "chart", component: "Chart", sourceId: { "@path": "/source" }, sql: b.sql, type: "bar", x: b.x, y: b.y },
                { id: "grid", component: "DataGrid", sourceId: { "@path": "/source" }, sql: f.rowsSql, height: 300 },
                { id: "ask", component: "Button", child: "ask-label", variant: "primary", action: { event: { name: "explain", context: { about: b.label } } } },
                { id: "ask-label", component: "Text", text: `Ask about ${b.label.toLowerCase()}` },
              ],
            },
          },
          { version: v, updateDataModel: { surfaceId: "main", value: { title: f.title } } },
        ],
      },
    },
    { label: "render_surface (tiers)", tool: "render_surface", args: { messages: tiersSurface() } },
    { label: "render_surface (wide report)", tool: "render_surface", args: { messages: reportSurface() } },
    { label: "render_surface (codes as words)", tool: "render_surface", args: { messages: wordsSurface() } },
    { label: "render_surface (page defaults)", tool: "render_surface", args: { messages: defaultsSurface() } },
    { label: "render_surface (list and detail)", tool: "render_surface", args: { messages: listSurface() } },
    { label: "render_surface (a table in a card)", tool: "render_surface", args: { messages: cardSurface() } },
    { label: "render_surface (filter bar and a waiting table)", tool: "render_surface", args: { messages: filterSurface() } },
    { label: "render_surface (change from the range before)", tool: "render_surface", args: { messages: changeSurface() } },
    { label: "show_pipeline", tool: "show_pipeline", args: { pipelineId: "demo" } },
    {
      label: "propose_dataset",
      tool: "propose_dataset",
      args: {
        pipelineId: "demo",
        name: "breakdown",
        sql: `SELECT ${b.x}, COUNT(*) AS n FROM ${CLEAN} GROUP BY ${b.x}`,
        depends: [CLEAN],
        grain: `one row per ${b.x}`,
        primaryKey: [b.x],
        description: `Rows of ${f.table} counted by ${b.x}.`,
        columns: [
          { name: b.x, description: `The ${b.x} the rows are counted by.` },
          { name: "n", type: "BIGINT", description: "Number of rows." },
        ],
        checks: [{ kind: "row_count", min: 1, warnOnly: true }],
      },
    },
    { label: "show_data_grid (bad SQL)", tool: "show_data_grid", args: { sql: `DROP TABLE ${f.table}` } },
  ];
}

/** Tiers written as codes in the data and as words on the page: one map in the data model, read by a stacked bar, a grid and a filter. */
function tiersSurface() {
  const tiers = "SELECT * FROM (VALUES ('GOLD', 'Gold'), ('SILVER', 'Silver'), ('BRONZE', 'Bronze')) AS t(tier, name)";
  const monthly = "SELECT DATE '2025-01-01' + INTERVAL (m) MONTH AS month, tier, 10 + (m * 7 + k * 13) % 40 AS members FROM range(6) AS a(m), (VALUES (0, 'GOLD'), (1, 'SILVER'), (2, 'BRONZE')) AS b(k, tier)";
  const daily = "SELECT DATE '2025-01-01' + INTERVAL (d) DAY AS day, 20 + (d * 37) % 55 AS signups FROM range(25) AS a(d)";
  return [
    { version: v, createSurface: { surfaceId: "tiers", catalogId: analyticsCatalog.id } },
    {
      version: v,
      updateComponents: {
        surfaceId: "tiers",
        components: [
          { id: "root", component: "Column", children: ["by-tier", "daily", "grid"] },
          { id: "by-tier", component: "Chart", sourceId: { "@path": "/source" }, sql: monthly, type: "bar", stacked: true, x: "month", xGrain: "month", y: [{ column: "members", aggregate: "sum", label: "Members" }], splitBy: "tier", values: { "@path": "/tiers" }, label: "New members by tier" },
          { id: "daily", component: "Chart", sourceId: { "@path": "/source" }, sql: daily, type: "bar", x: "day", y: [{ column: "signups", aggregate: "sum", label: "Signups" }], label: "Signups by day" },
          { id: "grid", component: "DataGrid", sourceId: { "@path": "/source" }, sql: tiers, height: 200, formats: { tier: { format: "badge", values: { "@path": "/tiers" } } } },
        ],
      },
    },
    { version: v, updateDataModel: { surfaceId: "tiers", value: { tiers: { BRONZE: { label: "Bronze", color: "brown" }, SILVER: { label: "Silver", color: "gray" }, GOLD: { label: "Gold", color: "amber" } } } } },
  ];
}

/** A wide report: a dozen columns that cannot all fit a phone (the first column stays in view), and a rule with a label that marks a few rows, explained under the grid. */
function reportSurface() {
  const rows = "SELECT 'CELL_' || lpad(CAST(i AS VARCHAR), 3, '0') AS cell, 'CLUSTER_' || CAST(i % 4 AS VARCHAR) AS cluster, CASE WHEN i % 2 = 0 THEN 'URBAN_METRO' ELSE 'SUBURBAN' END AS area, CASE WHEN i % 3 = 0 THEN '5G' ELSE '4G' END AS tech, i * 50 AS capacity, 97 + (i % 7) / 10.0 AS cssr, 0.4 + (i * 37 % 60) / 100.0 AS drop_rate, 80 + i % 9 AS downlink, 30 + i % 11 AS latency, 3.5 + (i % 5) / 10.0 AS mos, 4000 + i * 13 AS events, 200 + i * 3 AS critical, 60 + i % 8 AS utilisation FROM range(1, 21) AS t(i)";
  return [
    { version: v, createSurface: { surfaceId: "report", catalogId: analyticsCatalog.id } },
    {
      version: v,
      updateComponents: {
        surfaceId: "report",
        components: [
          { id: "root", component: "Column", children: ["grid"] },
          {
            id: "grid",
            component: "DataGrid",
            sourceId: { "@path": "/source" },
            sql: rows,
            height: 360,
            footer: false,
            label: "Cell report",
            sorts: [{ column: "drop_rate", desc: true }],
            columns: { labels: { cell: "Cell", cluster: "Cluster", area: "Area type", tech: "Tech", capacity: "Capacity (Mbps)", cssr: "CSSR (%)", drop_rate: "Call drop (%)", downlink: "DL (Mbps)", latency: "Latency (ms)", mos: "MOS", events: "Events", critical: "Critical", utilisation: "Utilisation (%)" } },
            formats: { area: "words", capacity: "number", events: "number" },
            rules: [{ column: "drop_rate", op: "gt", value: 0.8, tone: "danger", label: "Above the 0.8% limit" }],
          },
        ],
      },
    },
    // The host puts the picked source into the data model of an update (`withSource`), so there is one.
    { version: v, updateDataModel: { surfaceId: "report", value: {} } },
  ];
}

/** Codes in the data (`URBAN_METRO`) read as words in a filter, a chart and a grid, with one switch each; ids with digits stay as they are. */
function wordsSurface() {
  const rows = "SELECT 'CELL_R1_' || lpad(CAST(i AS VARCHAR), 3, '0') AS cell, CASE i % 3 WHEN 0 THEN 'URBAN_METRO' WHEN 1 THEN 'SUBURBAN' ELSE 'RURAL_REMOTE' END AS area, CASE WHEN i % 4 = 0 THEN 'HIGHWAY' ELSE 'URBAN' END AS zone, 10 + i * 3 % 17 AS events FROM range(1, 19) AS t(i)";
  return [
    { version: v, createSurface: { surfaceId: "words", catalogId: analyticsCatalog.id } },
    {
      version: v,
      updateComponents: {
        surfaceId: "words",
        components: [
          { id: "root", component: "Column", children: ["area", "chart", "grid"] },
          { id: "area", component: "FilterSelect", label: "Area type", column: "area", words: true, filters: { "@path": "/filters" }, sourceId: { "@path": "/source" }, sql: rows },
          { id: "chart", component: "Chart", sourceId: { "@path": "/source" }, sql: rows, filters: { "@path": "/filters" }, type: "bar", stacked: true, x: "area", splitBy: "zone", words: true, y: [{ column: "events", aggregate: "sum", label: "Events" }], height: 260, label: "Events by area type and zone" },
          { id: "grid", component: "DataGrid", sourceId: { "@path": "/source" }, sql: rows, filters: { "@path": "/filters" }, height: 260, footer: false, label: "Cells", formats: { area: "words", zone: { format: "text", words: true } }, columns: { labels: { cell: "Cell", area: "Area type", zone: "Zone", events: "Events" } } },
        ],
      },
    },
    { version: v, updateDataModel: { surfaceId: "words", value: { filters: [] } } },
  ];
}

/** Two charts with no title that draw the same categories, and a form whose second field waits for the first: what a page does with no more than it was asked for. */
function defaultsSurface() {
  const rows = "SELECT CASE i % 3 WHEN 0 THEN 'North' WHEN 1 THEN 'South' ELSE 'West' END AS region, CASE i % 2 WHEN 0 THEN 'Online' ELSE 'Store' END AS channel, 10 + i * 3 % 17 AS orders FROM range(1, 19) AS t(i)";
  return [
    { version: v, createSurface: { surfaceId: "defaults", catalogId: analyticsCatalog.id } },
    {
      version: v,
      updateComponents: {
        surfaceId: "defaults",
        components: [
          { id: "root", component: "Column", children: ["by-region", "by-channel", "region", "note"] },
          { id: "by-region", component: "Chart", sourceId: { "@path": "/source" }, sql: rows, type: "bar", x: "channel", splitBy: "region", stacked: true, y: [{ column: "orders", aggregate: "sum", label: "Orders" }], height: 220 },
          { id: "by-channel", component: "Chart", sourceId: { "@path": "/source" }, sql: rows, type: "bar", x: "region", y: [{ column: "orders", aggregate: "sum", label: "Orders" }], height: 220 },
          { id: "region", component: "FilterSelect", label: "Region", column: "region", sourceId: { "@path": "/source" }, sql: rows, value: { "@path": "/region" } },
          { id: "note", component: "TextField", label: "Note", value: { "@path": "/note" }, visibleWhen: { path: "/region", empty: false } },
        ],
      },
    },
    { version: v, updateDataModel: { surfaceId: "defaults", value: { region: "" } } },
  ];
}

/** A long list of order lines with a detail panel that is empty until a line is chosen: the table has the width until then, and the line above it says what it holds. */
function listSurface() {
  const rows =
    "SELECT i AS line_id, 'PN-' || lpad(CAST(i % 97 AS VARCHAR), 4, '0') || '-' || CASE i % 3 WHEN 0 THEN 'FAN' WHEN 1 THEN 'HPT' ELSE 'CMB' END AS part_number, CASE i % 4 WHEN 0 THEN 'Fan blade, titanium alloy, forward stage' WHEN 1 THEN 'Accessory gearbox assembly' WHEN 2 THEN 'Fuel nozzle pilot assembly' ELSE 'Combustor dome assembly' END AS part_description, CASE i % 5 WHEN 0 THEN 'Heico Aerospace Components' WHEN 1 THEN 'Chromalloy Gas Turbine' WHEN 2 THEN 'Safran Aircraft Engines' WHEN 3 THEN 'Albany International' ELSE 'TransDigm Precision Parts' END AS supplier_name, CASE i % 3 WHEN 0 THEN 'LEAP-1A' WHEN 1 THEN 'GE9X' ELSE 'CF34' END AS program, CASE WHEN i % 4 = 0 THEN 'At risk' ELSE 'Delayed' END AS status, CASE WHEN i % 6 = 0 THEN 'Standard' ELSE 'Flight-critical' END AS criticality, 20 + i % 55 AS days_late, 12 + i % 5 * 8 AS qty_outstanding, 4000 + i * 311.37 AS unit_price, (12 + i % 5 * 8) * (4000 + i * 311.37) AS value_at_stake, DATE '2025-01-02' + CAST(i AS INTEGER) AS promised_date, DATE '2025-03-02' + CAST(i AS INTEGER) AS revised_date, TIME '08:00:00' + INTERVAL (i * 7) MINUTE AS dock_time FROM range(1, 61) AS t(i)";
  return [
    { version: v, createSurface: { surfaceId: "list", catalogId: analyticsCatalog.id } },
    {
      version: v,
      updateComponents: {
        surfaceId: "list",
        components: [
          { id: "root", component: "Column", children: ["main"] },
          { id: "main", component: "Row", sizes: ["fill", { fixed: 360 }], align: "start", children: ["lines", "panel"] },
          {
            id: "lines",
            component: "DataGrid",
            sourceId: { "@path": "/source" },
            sql: rows,
            label: "Late order lines",
            height: 420,
            rowKey: "line_id",
            select: { "@path": "/chosen" },
            sorts: [{ column: "value_at_stake", desc: true }],
            columns: { order: ["status", "part_number", "part_description", "supplier_name", "program", "criticality", "days_late", "qty_outstanding", "unit_price", "value_at_stake", "dock_time", "promised_date", "revised_date"], hidden: ["line_id"], labels: { days_late: "Days late", qty_outstanding: "Qty outstanding" } },
            formats: { status: { format: "badge", tones: { Delayed: "danger", "At risk": "warning" } }, criticality: "words", unit_price: "currency", value_at_stake: "currency", promised_date: "date", revised_date: "date" },
          },
          { id: "panel", component: "Card", child: "panel-body" },
          { id: "panel-body", component: "Column", gap: 3, children: ["panel-title", "panel-hint", "panel-line"] },
          { id: "panel-title", component: "Text", variant: "h4", text: "Line detail" },
          { id: "panel-hint", component: "Text", variant: "caption", text: "Select a line in the table to see its dates and quantities.", visibleWhen: { path: "/chosen", empty: true } },
          { id: "panel-line", component: "RowList", label: "Chosen line", sourceId: { "@path": "/source" }, sql: rows, rowKey: "line_id", pageSize: 1, child: "panel-title", filters: [{ column: "line_id", op: "eq", values: [{ "@path": "/chosen" }] }], visibleWhen: { path: "/chosen", empty: false } },
        ],
      },
    },
    { version: v, updateDataModel: { surfaceId: "list", value: { chosen: "" } } },
  ];
}

/** A table in a card beside a detail card that is hidden until a line is chosen: the table has the whole width, shows whole rows, and says its headings and every column. */
function cardSurface() {
  const rows =
    "SELECT i AS line_id, 'PN-' || lpad(CAST(i % 97 AS VARCHAR), 4, '0') AS part_number, CASE i % 3 WHEN 0 THEN 'Fan blade, titanium alloy, forward stage' ELSE 'Accessory gearbox assembly' END AS part_description, CASE WHEN i % 4 = 0 THEN 'At risk' ELSE 'Delayed' END AS status, 20 + i % 55 AS days_late, DATE '2025-01-02' + CAST(i AS INTEGER) AS needed_by FROM range(1, 41) AS t(i)";
  return [
    { version: v, createSurface: { surfaceId: "card", catalogId: analyticsCatalog.id } },
    {
      version: v,
      updateComponents: {
        surfaceId: "card",
        components: [
          { id: "root", component: "Grid", columns: 2, widths: [3, 1], align: "start", children: ["table-card", "side"] },
          { id: "table-card", component: "Card", child: "table-body" },
          { id: "table-body", component: "Column", gap: 3, children: ["table-title", "lines"] },
          { id: "table-title", component: "Text", variant: "h3", text: "Order lines blocking a work order" },
          {
            id: "lines",
            component: "DataGrid",
            sourceId: { "@path": "/source" },
            sql: rows,
            label: "Order lines",
            height: 240,
            rowKey: "line_id",
            select: { "@path": "/chosen" },
            sorts: [{ column: "days_late", desc: true }],
            columns: { order: ["part_number", "part_description", "status", "days_late", "needed_by"], hidden: ["line_id"], labels: { days_late: "Days late", needed_by: "Needed by" }, wrap: ["part_description"] },
            formats: { status: { format: "badge", tones: { Delayed: "danger", "At risk": "warning" } }, needed_by: "date" },
          },
          { id: "side", component: "Column", gap: 3, children: ["hint", "detail"] },
          { id: "hint", component: "Text", variant: "caption", text: "Open a line to see its detail.", visibleWhen: { path: "/chosen", empty: true } },
          { id: "detail", component: "Card", child: "detail-line", visibleWhen: { path: "/chosen", empty: false } },
          { id: "detail-line", component: "RowList", label: "Chosen line", sourceId: { "@path": "/source" }, sql: rows, rowKey: "line_id", pageSize: 1, child: "table-title", filters: [{ column: "line_id", op: "eq", values: [{ "@path": "/chosen" }] }] },
        ],
      },
    },
    { version: v, updateDataModel: { surfaceId: "card", value: { chosen: "" } } },
  ];
}

/** A FilterBar over a table, and a table that waits for a supplier to be chosen: one quiet "Filter" button until a filter is set, and a line that names what is waited on. */
function filterSurface() {
  const rows = "SELECT i AS id, CASE i % 3 WHEN 0 THEN 'USA' WHEN 1 THEN 'Canada' ELSE 'Mexico' END AS country, CASE i % 2 WHEN 0 THEN 'Gold' ELSE 'Silver' END AS plan, i * 120 AS spend FROM range(1, 31) AS t(i)";
  return [
    { version: v, createSurface: { surfaceId: "filtered", catalogId: analyticsCatalog.id } },
    {
      version: v,
      updateComponents: {
        surfaceId: "filtered",
        components: [
          { id: "root", component: "Column", children: ["bar", "table", "supplier", "parts"] },
          { id: "bar", component: "FilterBar", sourceId: { "@path": "/source" }, sql: rows, filters: { "@path": "/filters" } },
          { id: "table", component: "DataGrid", sourceId: { "@path": "/source" }, sql: rows, filters: { "@path": "/filters" }, height: 220, label: "Customers" },
          { id: "supplier", component: "FilterSelect", label: "Supplier", column: "country", sourceId: { "@path": "/source" }, sql: rows, value: { "@path": "/chosen" }, filters: { "@path": "/picked" } },
          { id: "parts", component: "DataGrid", sourceId: { "@path": "/source" }, sql: rows, filters: [{ column: "country", op: "eq", values: [{ "@path": "/chosen" }] }], height: 160, label: "Parts" },
        ],
      },
    },
    { version: v, updateDataModel: { surfaceId: "filtered", value: { filters: [], picked: [] } } },
  ];
}

/** Headline Metrics that show their change from the range before the one the page's date filter picks. */
function changeSurface() {
  const days = "SELECT DATE '2026-01-01' + INTERVAL (d) DAY AS day, 100 + d % 7 * 3 AS revenue FROM range(120) AS t(d)";
  const metric = (id: string, label: string) => ({ id, component: "Metric", sourceId: { "@path": "/source" }, sql: days, filters: { "@path": "/filters" }, column: "revenue", aggregate: "sum", label, format: "number", compare: { previous: "period", column: "day", better: "up" } });
  return [
    { version: v, createSurface: { surfaceId: "change", catalogId: analyticsCatalog.id } },
    {
      version: v,
      updateComponents: {
        surfaceId: "change",
        components: [
          { id: "root", component: "Column", children: ["dates", "kpis"] },
          { id: "dates", component: "DateRangePicker", label: "Day", column: "day", filters: { "@path": "/filters" } },
          { id: "kpis", component: "Grid", columns: 2, children: ["revenue", "average"] },
          metric("revenue", "Revenue"),
          { ...metric("average", "Average per day"), aggregate: "avg" },
        ],
      },
    },
    { version: v, updateDataModel: { surfaceId: "change", value: { filters: [] } } },
  ];
}

const CLEAN = "rows_clean";
/** A pipeline kept in this page, over the picked table, so proposals and saves need no server. Its runs complete at once and query nothing. */
const demoPipelines = (f: DataFocus, sourceId: string) =>
  memoryPipelines([
    {
      summary: { id: "demo", name: "Demo pipeline", sourceId },
      version: 1,
      datasets: [
        { name: f.table, kind: DatasetKind.SOURCE },
        { name: CLEAN, sql: f.rowsSql, inputs: [f.table], inputsDeclared: true, grain: `one row per row of ${f.table}` },
      ],
    },
  ]);

/**
 * Runs the real MCP App page inside a sandboxed frame, with this page acting
 * as the host: an MCP server and client connected in memory, and the Apps
 * bridge between the client and the frame. It exercises the same path a
 * desktop host uses, without needing one.
 */
export function McpPreview({ source }: { source: ActiveSource }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const session = useRef<{ client: Client; bridge: AppBridge } | undefined>(undefined);
  const { resolvedMode, theme } = useTheme();
  // The frame is told the host's colours as well as its mode, so the page inside it is drawn in the same theme.
  const styles = useMemo(() => ({ variables: hostStyleVariables(theme, resolvedMode) as McpUiStyles }), [theme, resolvedMode]);
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(200);
  const [log, setLog] = useState<string[]>([]);
  const note = (line: string) => setLog((previous) => [...previous.slice(-40), line]);

  useEffect(() => {
    const iframe = frame.current;
    if (!iframe?.contentWindow) return;
    let closed = false;
    const server = new McpServer({ name: "surfaces", version: "0.0.0" });
    // The dashboard sample binds its source ID, so both the server and the memory fallback work.
    const pipelines = demoPipelines(focusFor(source.sourceId, firstTable(source)), source.sourceId);
    registerSurfacesApps(server, { dataSource: source.dataSource, discovery: source.discovery, pipelines, appHtml, defaultSourceId: source.sourceId });
    const client = new Client({ name: "docs-host", version: "0.0.0" });
    const bridge = new AppBridge(
      client,
      { name: "Surfaces docs host", version: "0.0.0" },
      { serverTools: {}, openLinks: {}, logging: {}, updateModelContext: { text: {} } },
      { hostContext: { theme: resolvedMode, styles } },
    );
    bridge.onupdatemodelcontext = async ({ content }) => {
      const last = (content ?? []).map((block) => (block.type === "text" ? block.text.split("\n").at(-1) : `[${block.type}]`)).join(" ");
      note(`app → model context: ${last}`);
      return {};
    };
    bridge.oninitialized = () => {
      if (!closed) setReady(true);
    };
    bridge.onsizechange = ({ height: next }) => {
      if (typeof next === "number" && next > 0) setHeight(Math.min(Math.ceil(next) + 2, 1400));
    };
    bridge.onmessage = async ({ content }) => {
      note(`app → chat: ${content.map((block) => (block.type === "text" ? block.text : `[${block.type}]`)).join(" ")}`);
      return {};
    };
    bridge.onopenlink = async ({ url }) => {
      note(`app asked to open: ${url}`);
      return {};
    };
    const [a, b] = InMemoryTransport.createLinkedPair();
    void (async () => {
      await Promise.all([server.connect(a), client.connect(b)]);
      if (closed) return;
      await bridge.connect(new PostMessageTransport(iframe.contentWindow!, iframe.contentWindow!));
      if (closed) return;
      session.current = { client, bridge };
      // Load the app only once this bridge is listening, so its handshake reaches a live host.
      iframe.srcdoc = appHtml;
    })().catch((error: unknown) => {
      if (!closed) note(`host error: ${error instanceof Error ? error.message : String(error)}`);
    });
    return () => {
      closed = true;
      session.current = undefined;
      setReady(false);
      void bridge.close().catch(() => {});
      void client.close().catch(() => {});
    };
    // The session is built once per data source; theme changes are sent separately.
  }, [source]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (ready) void session.current?.bridge.sendHostContextChange({ theme: resolvedMode, styles });
  }, [resolvedMode, styles, ready]);

  const run = async (sample: Sample) => {
    const current = session.current;
    if (!current) return;
    const args = sample.tool === "render_surface" ? withSource(sample.args, source.sourceId) : sample.args;
    note(`model → ${sample.tool}(${JSON.stringify(args).slice(0, 140)}${JSON.stringify(args).length > 140 ? "…" : ""})`);
    await current.bridge.sendToolInput({ arguments: args });
    const result = await current.client.callTool({ name: sample.tool, arguments: args });
    const first = (result.content as { text?: string }[] | undefined)?.[0]?.text ?? "";
    note(`${result.isError ? "error" : "result"} → model: ${first}`);
    await current.bridge.sendToolResult(result as never);
  };

  return (
    <div className="mcp">
      <aside className="card" aria-label="Tool calls">
        <div className="card-head">
          <h2>Call a tool</h2>
          <span className={ready ? "badge" : "badge warn"}>{ready ? "App connected" : "Connecting"}</span>
        </div>
        <p className="hint">Each button calls the MCP server the way a model would, then hands the result to the app page.</p>
        <div className="mcp-calls">
          {samples(focusFor(source.sourceId, firstTable(source))).map((sample) => (
            <button key={sample.label} type="button" className="btn" disabled={!ready} onClick={() => void run(sample)}>
              {sample.label}
            </button>
          ))}
        </div>
      </aside>
      <div className="stage">
        <section className="card">
          <div className="card-head">
            <h2>App page (sandboxed frame)</h2>
            <span className="hint">{Math.round(appHtml.length / 1024)} KB, one file</span>
          </div>
          <iframe ref={frame} className="mcp-frame" title="Surfaces MCP app" sandbox="allow-scripts" style={{ height }} />
        </section>
        <section className="card">
          <div className="card-head">
            <h2>What the model and chat see</h2>
          </div>
          <pre className="mcp-log" tabIndex={0}>
            {log.length > 0 ? log.join("\n") : "Nothing yet."}
          </pre>
        </section>
      </div>
    </div>
  );
}

/** Puts the active source ID into a surface's data model. */
function withSource(args: Record<string, unknown>, sourceId: string): Record<string, unknown> {
  const messages = (args.messages as Record<string, unknown>[]).map((message) => {
    const update = message.updateDataModel as { value?: Record<string, unknown> } | undefined;
    return update?.value ? { ...message, updateDataModel: { ...update, value: { ...update.value, source: sourceId } } } : message;
  });
  return { ...args, messages };
}
