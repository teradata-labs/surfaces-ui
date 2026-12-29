import type { ColumnKind, TableSpec } from "./tables.ts";

/**
 * The third holdout set's tables (k1 to k3), over the same engine-parts supply chain as the second (`GEA_PARTS_DEMO` on
 * Teradata). They belong to the `parts` source, so the Surfaces side reads them through the same DuckDB source as g1 to g6
 * and the HTML side gets them as data/<table>.json and .csv.
 *
 * Everything is computed by the queries below from real rows: the proposed lead-time changes (k1), the column profile, the
 * rule counts and the derivation of a summary view (k2), and the monthly figures and the short conversation (k3). The
 * conversation's sentences are built in SQL from those figures, so what the assistant says is true of the rows; the claims
 * they make beyond the figures ("the highest of the twelve months", "more lines, not longer delays") are asserted by
 * `holdout3.test.ts` against the fixtures. The lineage edges are written from the definition of PARTS_FLOW_SUMMARY_VW (read
 * from DBC.TablesV.RequestText), one per source column that the view copies, computes from or filters by.
 * No person's name, contact detail, account number, buyer code or free-text note is selected.
 */
const c = (name: string, kind: ColumnKind) => ({ name, kind });
const DB = "GEA_PARTS_DEMO";
/** The part master has a few part numbers twice (a longer description); one row each. */
const PART = `(SELECT part_number, MIN(part_description) AS part_description, MIN(engine_program) AS engine_program, MIN(criticality) AS criticality, MIN(std_lead_time_days) AS std_lead_time_days, MIN(supplier_id) AS supplier_id FROM ${DB}.PART_MASTER GROUP BY part_number)`;
const LINES = `${DB}.PO_LINE_ITEM`;

// ---- k2: the profile of one table, column by column ---------------------------------------------------------------------------------
const PROFILE: [string, string, "num" | "date" | "text" | "money"][] = [
  ["line_id", "INTEGER", "num"],
  ["po_id", "INTEGER", "num"],
  ["part_number", "VARCHAR(40)", "text"],
  ["qty_ordered", "INTEGER", "num"],
  ["qty_confirmed", "INTEGER", "num"],
  ["qty_received", "INTEGER", "num"],
  ["unit_price", "DECIMAL(14,4)", "money"],
  ["promised_date", "DATE", "date"],
  ["revised_date", "DATE", "date"],
  ["line_status", "VARCHAR(30)", "text"],
  ["delay_reason_code", "VARCHAR(20)", "text"],
  ["delay_days", "SMALLINT", "num"],
];
const profileSql = PROFILE.map(([col, type, kind], i) => {
  const money = (fn: string) => `CAST(CAST(${fn}(${col}) AS DECIMAL(10,2)) AS VARCHAR(40))`;
  const lo = kind === "money" ? money("MIN") : kind === "date" ? `TO_CHAR(MIN(${col}), 'YYYY-MM-DD')` : `CAST(MIN(${col}) AS VARCHAR(40))`;
  const hi = kind === "money" ? money("MAX") : kind === "date" ? `TO_CHAR(MAX(${col}), 'YYYY-MM-DD')` : `CAST(MAX(${col}) AS VARCHAR(40))`;
  return `SELECT ${i + 1} AS seq, CAST('${col}' AS VARCHAR(40)) AS column_name, CAST('${type}' AS VARCHAR(40)) AS data_type, COUNT(*) AS total_rows, COUNT(*) - COUNT(${col}) AS empty_values, COUNT(DISTINCT ${col}) AS distinct_values, ${lo} AS min_value, ${hi} AS max_value FROM ${LINES}`;
}).join(" UNION ALL ");

// ---- k2: rules with the records that passed and failed each, counted by the engine ---------------------------------------------------
const rule = (ord: number, name: string, constraint: string, onFailure: string, passed: string, failed: string, from = LINES) =>
  `SELECT ${ord} AS seq, CAST('${name}' AS VARCHAR(120)) AS rule_name, CAST('${constraint}' AS VARCHAR(200)) AS constraint_text, CAST('${onFailure}' AS VARCHAR(10)) AS on_failure, ${passed} AS passed_records, ${failed} AS failed_records FROM ${from}`;
const rulesSql = [
  rule(1, "Each line appears once", "line_id is unique", "fail", "COUNT(DISTINCT line_id)", "COUNT(*) - COUNT(DISTINCT line_id)"),
  rule(2, "The part exists", "part_number is in the part master", "fail", "SUM(CASE WHEN p.pn IS NOT NULL THEN 1 ELSE 0 END)", "SUM(CASE WHEN p.pn IS NULL THEN 1 ELSE 0 END)", `${LINES} l LEFT JOIN (SELECT DISTINCT part_number AS pn FROM ${DB}.PART_MASTER) p ON l.part_number = p.pn`),
  rule(3, "The purchase order exists", "po_id is in the purchase orders", "fail", "SUM(CASE WHEN p.pid IS NOT NULL THEN 1 ELSE 0 END)", "SUM(CASE WHEN p.pid IS NULL THEN 1 ELSE 0 END)", `${LINES} l LEFT JOIN (SELECT DISTINCT po_id AS pid FROM ${DB}.PURCHASE_ORDER) p ON l.po_id = p.pid`),
  rule(4, "The price is positive", "unit_price > 0", "drop", "SUM(CASE WHEN unit_price > 0 THEN 1 ELSE 0 END)", "SUM(CASE WHEN unit_price <= 0 OR unit_price IS NULL THEN 1 ELSE 0 END)"),
  rule(5, "A receipt does not exceed the order", "qty_received <= qty_ordered, where a receipt is recorded", "warn", "SUM(CASE WHEN qty_received <= qty_ordered THEN 1 ELSE 0 END)", "SUM(CASE WHEN qty_received > qty_ordered THEN 1 ELSE 0 END)"),
  rule(6, "The revised date is not before the promised date", "revised_date >= promised_date, where both are filled", "warn", "SUM(CASE WHEN revised_date >= promised_date THEN 1 ELSE 0 END)", "SUM(CASE WHEN revised_date < promised_date THEN 1 ELSE 0 END)"),
  rule(7, "Days of delay match the dates", "delay_days = revised_date - promised_date, where both are filled", "warn", "SUM(CASE WHEN (revised_date - promised_date) = delay_days THEN 1 ELSE 0 END)", "SUM(CASE WHEN (revised_date - promised_date) <> delay_days THEN 1 ELSE 0 END)"),
  rule(8, "The revised date is filled", "revised_date is not empty", "warn", "COUNT(revised_date)", "COUNT(*) - COUNT(revised_date)"),
  rule(9, "A late line has a reason", "delay_days = 0 or delay_reason_code is filled", "warn", "SUM(CASE WHEN delay_days = 0 OR delay_reason_code IS NOT NULL THEN 1 ELSE 0 END)", "SUM(CASE WHEN delay_days > 0 AND delay_reason_code IS NULL THEN 1 ELSE 0 END)"),
].join(" UNION ALL ");

// ---- k2: the derivation of a summary view from the columns of the table (from the view's definition) -------------------------------------
/** Each edge is read from the catalog's list of columns, so an edge whose source column does not exist is dropped (a test counts them). */
const edge = (_unused: string, fromColumn: string, to: string, how: string, expression: string, fromTable = "PO_LINE_ITEM") =>
  `SELECT CAST('${fromTable}' AS VARCHAR(60)) AS from_table, CAST('${fromColumn}' AS VARCHAR(60)) AS from_column, CAST('PARTS_FLOW_SUMMARY_VW' AS VARCHAR(60)) AS to_table, CAST('${to}' AS VARCHAR(60)) AS to_column, CAST('${how}' AS VARCHAR(20)) AS how, CAST('${expression.replace(/'/g, "''")}' AS VARCHAR(200)) AS expression FROM DBC.ColumnsV WHERE DatabaseName = '${DB}' AND TableName = '${fromTable}' AND ColumnName = '${fromColumn}'`;
const lineageSql = [
  edge("", "line_id", "line_id", "copied", "line_id"),
  edge("", "po_id", "po_id", "copied", "po_id"),
  edge("", "part_number", "part_number", "condition", "part_master.part_number = line.part_number"),
  edge("", "line_status", "line_status", "copied", "line_status"),
  edge("", "line_status", "line_id", "condition", "the worst line of each part: DELAYED, then PARTIAL, then OPEN"),
  edge("", "promised_date", "promised_date", "copied", "promised_date"),
  edge("", "revised_date", "revised_date", "copied", "revised_date"),
  edge("", "delay_reason_code", "delay_reason_code", "copied", "delay_reason_code"),
  edge("", "delay_days", "line_delay_days", "copied", "delay_days"),
  edge("", "qty_ordered", "qty_ordered", "copied", "qty_ordered"),
  edge("", "qty_received", "qty_received", "copied", "qty_received"),
  edge("", "qty_ordered", "qty_outstanding", "computed", "qty_ordered - COALESCE(qty_received, 0)"),
  edge("", "qty_received", "qty_outstanding", "computed", "qty_ordered - COALESCE(qty_received, 0)"),
  edge("", "delay_days", "parts_risk_level", "computed", "HIGH above 14 days, MEDIUM from 1 to 14, otherwise ON_TRACK"),
  edge("", "is_blocking", "is_blocking", "copied", "is_blocking", "WO_DEPENDENCY"),
  edge("", "is_blocking", "parts_risk_level", "computed", "CRITICAL when is_blocking = 'Y'", "WO_DEPENDENCY"),
].join(" UNION ALL ");

// ---- k3: twelve months of late deliveries, by cause, and a short conversation about them ----------------------------------------------
const MONTHS = `l.promised_date >= DATE '2025-07-01' AND l.promised_date < DATE '2026-07-01' AND l.line_status <> 'CANCELLED'`;
const CAUSE = "CASE l.delay_reason_code WHEN 'CAPACITY' THEN 'Capacity' WHEN 'QUALITY' THEN 'Quality' WHEN 'CUSTOMS' THEN 'Customs' WHEN 'LOGISTICS' THEN 'Logistics' WHEN 'RAW_MAT' THEN 'Raw material' ELSE 'None recorded' END";
const v = (expr: string) => `CAST(${expr} AS VARCHAR(12))`;
const say = (turn: number, speaker: string, at: string, text: string) => `SELECT ${turn} AS turn, CAST('${speaker}' AS VARCHAR(20)) AS speaker, CAST('${at}' AS VARCHAR(10)) AS said_at, CAST(${text} AS VARCHAR(400)) AS text`;
const conversationSql = `WITH m AS (SELECT TO_CHAR(l.promised_date, 'YYYY-MM') AS mo, COUNT(*) AS lines, SUM(CASE WHEN l.delay_days > 0 THEN 1 ELSE 0 END) AS late, SUM(l.delay_days) AS days FROM ${LINES} l WHERE ${MONTHS} GROUP BY 1), cap AS (SELECT SUM(l.delay_days) AS days FROM ${LINES} l WHERE ${MONTHS} AND l.delay_reason_code = 'CAPACITY' AND TO_CHAR(l.promised_date, 'YYYY-MM') = '2026-03'), f AS (SELECT days AS feb_days, late AS feb_late, CAST(days AS DECIMAL(10,2)) / late AS feb_avg FROM m WHERE mo = '2026-02'), r AS (SELECT days AS mar_days, late AS mar_late, CAST(days AS DECIMAL(10,2)) / late AS mar_avg FROM m WHERE mo = '2026-03'), q AS (SELECT (SELECT days FROM m WHERE mo = '2026-04') AS apr, (SELECT days FROM m WHERE mo = '2026-05') AS may, (SELECT days FROM m WHERE mo = '2026-06') AS jun) ` +
  [
    `SELECT 1 AS turn, CAST('You' AS VARCHAR(20)) AS speaker, CAST('09:12' AS VARCHAR(10)) AS said_at, CAST('Why did the days of delay jump in March?' AS VARCHAR(400)) AS text FROM r`,
    say(2, "Assistant", "09:12", `'Days of delay went from ' || ${v("f.feb_days")} || ' in February to ' || ${v("r.mar_days")} || ' in March 2026, the highest of the twelve months. Capacity constraints account for ' || ${v("cap.days")} || ' of the ' || ${v("r.mar_days")} || ' days.'`) + " FROM f, r, cap",
    `SELECT 3 AS turn, CAST('You' AS VARCHAR(20)) AS speaker, CAST('09:13' AS VARCHAR(10)) AS said_at, CAST('Was that more late lines or longer delays?' AS VARCHAR(400)) AS text FROM r`,
    say(4, "Assistant", "09:13", `'More lines, not longer delays. ' || ${v("r.mar_late")} || ' lines ran late in March against ' || ${v("f.feb_late")} || ' in February, while a late line ran ' || ${v("CAST(r.mar_avg AS DECIMAL(6,1))")} || ' days late on average against ' || ${v("CAST(f.feb_avg AS DECIMAL(6,1))")} || ' in February.'`) + " FROM f, r",
    `SELECT 5 AS turn, CAST('You' AS VARCHAR(20)) AS speaker, CAST('09:14' AS VARCHAR(10)) AS said_at, CAST('And since March?' AS VARCHAR(400)) AS text FROM r`,
    say(6, "Assistant", "09:14", `'April, May and June had ' || ${v("q.apr")} || ', ' || ${v("q.may")} || ' and ' || ${v("q.jun")} || ' days of delay, all below the ' || ${v("r.mar_days")} || ' of March.'`) + " FROM q, r",
  ].join(" UNION ALL ") +
  " ORDER BY 1";

export const HOLDOUT3_TABLES: TableSpec[] = [
  {
    name: "k1_changes",
    group: "parts",
    set: "holdout3",
    description: "Ten proposed changes to a part's planned lead time, for review. The rule behind them: the new lead time is the current one plus the average days late of the part's late order lines (rounded to a day), proposed for parts with at least 15 late lines. Each has the part, its supplier and risk tier, the current and proposed lead time, the change in days, the order lines behind it and the SQL statement that would apply it.",
    columns: [c("part_number", "text"), c("part_description", "text"), c("supplier_name", "text"), c("risk_tier", "text"), c("engine_program", "text"), c("criticality", "text"), c("current_lead_days", "int"), c("proposed_lead_days", "int"), c("change_days", "int"), c("order_lines", "int"), c("late_lines", "int"), c("avg_days_late", "num"), c("longest_delay_days", "int"), c("apply_sql", "text")],
    sql: `WITH agg AS (SELECT p.part_number, p.part_description, s.supplier_name, TRIM(s.risk_tier) AS risk_tier, p.engine_program, p.criticality, p.std_lead_time_days AS current_lead_days, COUNT(*) AS order_lines, SUM(CASE WHEN l.delay_days > 0 THEN 1 ELSE 0 END) AS late_lines, CAST(AVG(CASE WHEN l.delay_days > 0 THEN l.delay_days END) AS DECIMAL(6,1)) AS avg_days_late, MAX(l.delay_days) AS longest_delay_days FROM ${PART} p JOIN ${DB}.SUPPLIER s ON p.supplier_id = s.supplier_id JOIN ${LINES} l ON l.part_number = p.part_number WHERE l.line_status <> 'CANCELLED' GROUP BY 1, 2, 3, 4, 5, 6, 7) SELECT TOP 10 part_number, part_description, supplier_name, risk_tier, engine_program, criticality, current_lead_days, current_lead_days + CAST(ROUND(avg_days_late, 0) AS INTEGER) AS proposed_lead_days, CAST(ROUND(avg_days_late, 0) AS INTEGER) AS change_days, order_lines, late_lines, avg_days_late, longest_delay_days, 'UPDATE ${DB}.PART_MASTER SET std_lead_time_days = ' || CAST(current_lead_days + CAST(ROUND(avg_days_late, 0) AS INTEGER) AS VARCHAR(6)) || ' WHERE part_number = ''' || part_number || ''';' AS apply_sql FROM agg WHERE late_lines >= 15 ORDER BY avg_days_late DESC, part_number`,
  },
  {
    name: "k2_profile",
    group: "parts",
    set: "holdout3",
    description: "A profile of the purchase-order lines table (PO_LINE_ITEM), one row per column: its type, how many rows are empty, how many distinct values it has and its lowest and highest value. Every row repeats the table's row count.",
    columns: [c("seq", "int"), c("column_name", "text"), c("data_type", "text"), c("total_rows", "int"), c("empty_values", "int"), c("distinct_values", "int"), c("min_value", "text"), c("max_value", "text")],
    sql: `${profileSql} ORDER BY 1`,
  },
  {
    name: "k2_rules",
    group: "parts",
    set: "holdout3",
    description: "Nine data quality rules for the purchase-order lines table, each with what the rule says, what is done to a record that fails it (warn, drop or fail the load) and how many records passed and failed it.",
    columns: [c("seq", "int"), c("rule_name", "text"), c("constraint_text", "text"), c("on_failure", "text"), c("passed_records", "int"), c("failed_records", "int")],
    sql: `${rulesSql} ORDER BY 1`,
  },
  {
    name: "k2_lineage",
    group: "parts",
    set: "holdout3",
    description: "Column lineage from the purchase-order lines table (and the work-order dependencies table) into a summary view of each part's worst line: one row per link from a source column to a column of the view, saying whether it is copied, computed, or only a condition on which rows are used, with the expression.",
    columns: [c("from_table", "text"), c("from_column", "text"), c("to_table", "text"), c("to_column", "text"), c("how", "text"), c("expression", "text")],
    sql: `${lineageSql} ORDER BY 1, 2, 4`,
  },
  {
    name: "k3_monthly",
    group: "parts",
    set: "holdout3",
    description: "Purchase-order lines by the month they were promised, July 2025 to June 2026, leaving out cancelled lines: how many were due, how many ran late and the days of delay in total.",
    columns: [c("month", "text"), c("lines", "int"), c("late_lines", "int"), c("delay_days", "int")],
    sql: `SELECT TO_CHAR(l.promised_date, 'YYYY-MM') AS "month", COUNT(*) AS lines, SUM(CASE WHEN l.delay_days > 0 THEN 1 ELSE 0 END) AS late_lines, SUM(l.delay_days) AS delay_days FROM ${LINES} l WHERE ${MONTHS} GROUP BY 1 ORDER BY 1`,
  },
  {
    name: "k3_causes",
    group: "parts",
    set: "holdout3",
    description: "Days of delay by month (July 2025 to June 2026) and the cause recorded on the line: Capacity, Quality, Customs, Logistics, Raw material or None recorded. A month with no days for a cause has no row.",
    columns: [c("month", "text"), c("cause", "text"), c("delay_days", "int")],
    sql: `SELECT TO_CHAR(l.promised_date, 'YYYY-MM') AS "month", ${CAUSE} AS cause, SUM(l.delay_days) AS delay_days FROM ${LINES} l WHERE ${MONTHS} GROUP BY 1, 2 HAVING SUM(l.delay_days) > 0 ORDER BY 1, 2`,
  },
  {
    name: "k3_conversation",
    group: "parts",
    set: "holdout3",
    description: "The conversation so far between the planner ('You') and an assistant about those months: six turns, oldest first, each with who spoke, the time and what they said. The assistant's figures are those of the monthly and cause tables.",
    columns: [c("turn", "int"), c("speaker", "text"), c("said_at", "text"), c("text", "text")],
    sql: conversationSql,
  },
];
