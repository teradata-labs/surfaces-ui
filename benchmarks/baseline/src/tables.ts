import { CHOICE_TABLES } from "./choice-tables.ts";
import { HOLDOUT3_TABLES } from "./tables-holdout3.ts";
/**
 * The tables the evals read: what each is, the one query that pulls it from Teradata, and its columns. Personal
 * contact details are never pulled: no query here names `email_address` or `phone_number` (a test holds it to that).
 */
export type ColumnKind = "int" | "num" | "text" | "date";
export interface TableSpec {
  name: string;
  /** Which source it belongs to: `loyalty` or `telco` (the DuckDB source id the Surfaces side queries). */
  group: "loyalty" | "telco" | "bank" | "parts";
  /** The original six evals (`main`, the default), the holdout set, the second holdout set, or the third. */
  set?: "main" | "holdout" | "holdout2" | "holdout3" | "choice";
  description: string;
  columns: { name: string; kind: ColumnKind }[];
  /** Teradata SQL, a single SELECT. */
  sql: string;
}

const c = (name: string, kind: ColumnKind) => ({ name, kind });

/**
 * The second holdout set's tables: an aerospace engine-parts supply chain (`GEA_PARTS_DEMO` on Teradata: suppliers,
 * parts, purchase-order lines, delay events, part movements, work orders). Suppliers are companies; no person's name,
 * contact detail or account number is ever selected (buyer codes, reporters and free-text notes are left out).
 */
const DB = "GEA_PARTS_DEMO";
/** The part master has a few part numbers twice (a longer description); one row each. */
const PART = `(SELECT part_number, MIN(part_description) AS part_description, MIN(part_family) AS part_family, MIN(engine_program) AS engine_program, MIN(criticality) AS criticality, MIN(std_lead_time_days) AS std_lead_time_days, MIN(supplier_id) AS supplier_id FROM ${DB}.PART_MASTER GROUP BY part_number)`;
const LINE_STATUS = "CASE l.line_status WHEN 'DELAYED' THEN 'Delayed' WHEN 'AT_RISK' THEN 'At risk' WHEN 'OPEN' THEN 'Open' WHEN 'PARTIAL' THEN 'Partly received' WHEN 'COMPLETE' THEN 'Complete' WHEN 'CANCELLED' THEN 'Cancelled' ELSE l.line_status END";
const LINE_CAUSE = "CASE l.delay_reason_code WHEN 'CAPACITY' THEN 'Capacity' WHEN 'QUALITY' THEN 'Quality' WHEN 'CUSTOMS' THEN 'Customs' WHEN 'LOGISTICS' THEN 'Logistics' WHEN 'RAW_MAT' THEN 'Raw material' ELSE 'None recorded' END";
const EVENT_CAUSE = "CASE e.delay_category WHEN 'CAPACITY_CONSTRAINT' THEN 'Capacity constraint' WHEN 'CAPACITY' THEN 'Capacity constraint' WHEN 'SUPPLIER_RISK' THEN 'Supplier risk' WHEN 'QUALITY_REJECT' THEN 'Quality reject' WHEN 'QUALITY' THEN 'Quality reject' WHEN 'LOGISTICS_DELAY' THEN 'Logistics delay' WHEN 'LOGISTICS' THEN 'Logistics delay' WHEN 'CUSTOMS_HOLD' THEN 'Customs hold' WHEN 'CUSTOMS' THEN 'Customs hold' WHEN 'DESIGN_CHANGE' THEN 'Design change' WHEN 'RAW_MATERIAL_SHORTAGE' THEN 'Raw material shortage' ELSE e.delay_category END";
const JOIN_LINE = `FROM ${DB}.PO_LINE_ITEM l JOIN ${PART} p ON l.part_number = p.part_number JOIN ${DB}.SUPPLIER s ON p.supplier_id = s.supplier_id`;

const HOLDOUT2_TABLES: TableSpec[] = [
  {
    name: "suppliers",
    group: "parts",
    set: "holdout2",
    description: "The 15 suppliers of engine parts: country, average lead time, risk tier (A, B or C), whether they are the only source, and how many parts and order lines they have.",
    columns: [c("supplier_id", "int"), c("supplier_name", "text"), c("country", "text"), c("lead_time_days_avg", "int"), c("risk_tier", "text"), c("single_source", "text"), c("parts", "int"), c("lines", "int"), c("delayed_lines", "int"), c("delay_days", "int")],
    sql: `SELECT s.supplier_id, s.supplier_name, s.country, s.lead_time_days_avg, TRIM(s.risk_tier) AS risk_tier, CASE WHEN TRIM(s.is_single_source) = 'Y' THEN 'Yes' ELSE 'No' END AS single_source, COUNT(DISTINCT p.part_number) AS parts, COUNT(l.line_id) AS lines, SUM(CASE WHEN l.delay_days > 0 THEN 1 ELSE 0 END) AS delayed_lines, SUM(l.delay_days) AS delay_days FROM ${DB}.SUPPLIER s LEFT JOIN ${PART} p ON p.supplier_id = s.supplier_id LEFT JOIN ${DB}.PO_LINE_ITEM l ON l.part_number = p.part_number GROUP BY 1, 2, 3, 4, 5, 6 ORDER BY 1`,
  },
  {
    name: "parts",
    group: "parts",
    set: "holdout2",
    description: "The 57 engine parts: description, family, engine program, how critical, standard lead time and supplier.",
    columns: [c("part_number", "text"), c("part_description", "text"), c("part_family", "text"), c("engine_program", "text"), c("criticality", "text"), c("std_lead_time_days", "int"), c("supplier_name", "text")],
    sql: `SELECT p.part_number, p.part_description, p.part_family, p.engine_program, p.criticality, p.std_lead_time_days, s.supplier_name FROM ${PART} p JOIN ${DB}.SUPPLIER s ON p.supplier_id = s.supplier_id ORDER BY p.engine_program, p.part_family, p.part_number`,
  },
  {
    name: "line_delays_monthly",
    group: "parts",
    set: "holdout2",
    description: "Purchase-order lines by the month they were promised (January 2024 to September 2026) and engine program, leaving out cancelled lines: how many, how many are late, days late in total and order value.",
    columns: [c("month", "text"), c("engine_program", "text"), c("lines", "int"), c("delayed_lines", "int"), c("delay_days", "int"), c("value_usd", "num")],
    sql: `SELECT TO_CHAR(l.promised_date, 'YYYY-MM') AS "month", p.engine_program, COUNT(*) AS lines, SUM(CASE WHEN l.delay_days > 0 THEN 1 ELSE 0 END) AS delayed_lines, SUM(l.delay_days) AS delay_days, CAST(SUM(l.qty_ordered * l.unit_price) AS DECIMAL(14,2)) AS value_usd FROM ${DB}.PO_LINE_ITEM l JOIN ${PART} p ON l.part_number = p.part_number WHERE l.line_status <> 'CANCELLED' GROUP BY 1, 2 ORDER BY 1, 2`,
  },
  {
    name: "delay_events_monthly",
    group: "parts",
    set: "holdout2",
    description: "Logged delay events per month (January 2024 to September 2026) and cause, with the days of delay they added.",
    columns: [c("month", "text"), c("cause", "text"), c("events", "int"), c("days_impact", "int")],
    sql: `SELECT TO_CHAR(e.event_date, 'YYYY-MM') AS "month", ${EVENT_CAUSE} AS cause, COUNT(*) AS events, SUM(e.delay_days_impact) AS days_impact FROM ${DB}.DELAY_EVENT e GROUP BY 1, 2 ORDER BY 1, 2`,
  },
  {
    name: "po_lines",
    group: "parts",
    set: "holdout2",
    description: "The 300 late or at-risk purchase-order lines with the most days of delay.",
    columns: [c("line_id", "int"), c("po_id", "int"), c("part_number", "text"), c("part_description", "text"), c("supplier_name", "text"), c("engine_program", "text"), c("criticality", "text"), c("status", "text"), c("cause", "text"), c("qty_ordered", "int"), c("qty_outstanding", "int"), c("unit_price", "num"), c("promised_date", "date"), c("revised_date", "date"), c("delay_days", "int")],
    sql: `SELECT TOP 300 l.line_id, l.po_id, l.part_number, p.part_description, s.supplier_name, p.engine_program, p.criticality, ${LINE_STATUS} AS status, ${LINE_CAUSE} AS cause, l.qty_ordered, l.qty_ordered - COALESCE(l.qty_received, 0) AS qty_outstanding, l.unit_price, CAST(l.promised_date AS DATE) AS promised_date, CAST(l.revised_date AS DATE) AS revised_date, l.delay_days ${JOIN_LINE} WHERE l.line_status IN ('DELAYED', 'AT_RISK') ORDER BY l.delay_days DESC, l.line_id`,
  },
  {
    name: "line_facts",
    group: "parts",
    set: "holdout2",
    description: "Every purchase-order line, counted by supplier, country, risk tier, engine program, part family, cause and status: lines, days late and order value.",
    columns: [c("supplier_name", "text"), c("country", "text"), c("risk_tier", "text"), c("engine_program", "text"), c("part_family", "text"), c("cause", "text"), c("status", "text"), c("lines", "int"), c("delay_days", "int"), c("value_usd", "num")],
    sql: `SELECT s.supplier_name, s.country, TRIM(s.risk_tier) AS risk_tier, p.engine_program, p.part_family, ${LINE_CAUSE} AS cause, ${LINE_STATUS} AS status, COUNT(*) AS lines, SUM(l.delay_days) AS delay_days, CAST(SUM(l.qty_ordered * l.unit_price) AS DECIMAL(14,2)) AS value_usd ${JOIN_LINE} GROUP BY 1, 2, 3, 4, 5, 6, 7 ORDER BY 1, 4, 5`,
  },
  {
    name: "work_blockers",
    group: "parts",
    set: "holdout2",
    description: "The parts that work orders are waiting for (172 needs across 124 work orders): plant, program, work-order status, the part, the supplier and the state of the order line.",
    columns: [c("wo_id", "text"), c("wo_type", "text"), c("engine_program", "text"), c("plant", "text"), c("wo_status", "text"), c("part_number", "text"), c("part_description", "text"), c("part_family", "text"), c("supplier_name", "text"), c("qty_needed", "int"), c("needed_by_date", "date"), c("blocking", "text"), c("line_status", "text"), c("delay_days", "int")],
    sql: `SELECT w.wo_id, w.wo_type, w.engine_program, OREPLACE(w.plant_code, 'GEA-', '') AS plant, CASE w.wo_status WHEN 'ON_HOLD' THEN 'On hold' WHEN 'IN_PROGRESS' THEN 'In progress' WHEN 'PLANNED' THEN 'Planned' ELSE w.wo_status END AS wo_status, d.part_number, p.part_description, p.part_family, s.supplier_name, d.qty_needed, CAST(d.needed_by_date AS DATE) AS needed_by_date, CASE WHEN TRIM(d.is_blocking) = 'Y' THEN 'Yes' ELSE 'No' END AS blocking, ${LINE_STATUS} AS line_status, l.delay_days FROM ${DB}.WO_DEPENDENCY d JOIN ${DB}.WORK_ORDER w ON d.wo_id = w.wo_id JOIN ${PART} p ON d.part_number = p.part_number JOIN ${DB}.SUPPLIER s ON p.supplier_id = s.supplier_id LEFT JOIN ${DB}.PO_LINE_ITEM l ON d.line_id = l.line_id ORDER BY w.wo_id, d.part_number`,
  },
  {
    name: "stage_delays",
    group: "parts",
    set: "holdout2",
    description: "Part movements through the ten stages from supplier production to installation, by engine program: movements, late movements and days late in total.",
    columns: [c("stage", "text"), c("stage_order", "int"), c("engine_program", "text"), c("movements", "int"), c("late_movements", "int"), c("delay_days", "int")],
    sql: `SELECT CASE m.stage WHEN 'SUPPLIER_PRODUCTION' THEN 'Supplier production' WHEN 'QC_INSPECTION' THEN 'QC inspection' WHEN 'FREIGHT_ORIGIN' THEN 'Freight at origin' WHEN 'CUSTOMS' THEN 'Customs' WHEN 'IN_TRANSIT' THEN 'In transit' WHEN 'FREIGHT_DEST' THEN 'Freight at destination' WHEN 'RECEIVING' THEN 'Receiving' WHEN 'KITTING' THEN 'Kitting' WHEN 'ASSEMBLY_QUEUE' THEN 'Assembly queue' WHEN 'INSTALLED' THEN 'Installed' ELSE m.stage END AS stage, CASE m.stage WHEN 'SUPPLIER_PRODUCTION' THEN 1 WHEN 'QC_INSPECTION' THEN 2 WHEN 'FREIGHT_ORIGIN' THEN 3 WHEN 'CUSTOMS' THEN 4 WHEN 'IN_TRANSIT' THEN 5 WHEN 'FREIGHT_DEST' THEN 6 WHEN 'RECEIVING' THEN 7 WHEN 'KITTING' THEN 8 WHEN 'ASSEMBLY_QUEUE' THEN 9 WHEN 'INSTALLED' THEN 10 ELSE 11 END AS stage_order, p.engine_program, COUNT(*) AS movements, SUM(CASE WHEN m.stage_delay_days > 0 THEN 1 ELSE 0 END) AS late_movements, SUM(m.stage_delay_days) AS delay_days FROM ${DB}.PART_MOVEMENT m JOIN ${PART} p ON m.part_number = p.part_number GROUP BY 1, 2, 3 ORDER BY 2, 3`,
  },
  {
    name: "po_funnel",
    group: "parts",
    set: "holdout2",
    description: "How far purchase orders have got, by supplier country: created, confirmed by the supplier, shipped, received.",
    columns: [c("country", "text"), c("stage", "text"), c("stage_order", "int"), c("purchase_orders", "int")],
    sql: `SELECT s.country, CAST('Created' AS VARCHAR(20)) AS stage, 1 AS stage_order, COUNT(*) AS purchase_orders FROM ${DB}.PURCHASE_ORDER o JOIN ${DB}.SUPPLIER s ON o.supplier_id = s.supplier_id GROUP BY 1 UNION ALL SELECT s.country, 'Confirmed', 2, COUNT(*) FROM ${DB}.PURCHASE_ORDER o JOIN ${DB}.SUPPLIER s ON o.supplier_id = s.supplier_id WHERE o.po_confirmed_date IS NOT NULL GROUP BY 1 UNION ALL SELECT s.country, 'Shipped', 3, COUNT(*) FROM ${DB}.PURCHASE_ORDER o JOIN ${DB}.SUPPLIER s ON o.supplier_id = s.supplier_id WHERE o.actual_ship_date IS NOT NULL GROUP BY 1 UNION ALL SELECT s.country, 'Received', 4, COUNT(*) FROM ${DB}.PURCHASE_ORDER o JOIN ${DB}.SUPPLIER s ON o.supplier_id = s.supplier_id WHERE o.actual_recv_date IS NOT NULL GROUP BY 1 ORDER BY 3, 1`,
  },
  {
    name: "delay_causes",
    group: "parts",
    set: "holdout2",
    description: "The five causes recorded against late order lines: how many lines, and the average days late.",
    columns: [c("cause", "text"), c("lines", "int"), c("avg_delay_days", "num")],
    sql: `SELECT ${LINE_CAUSE} AS cause, COUNT(*) AS lines, CAST(AVG(l.delay_days) AS DECIMAL(6,1)) AS avg_delay_days FROM ${DB}.PO_LINE_ITEM l WHERE l.delay_reason_code IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`,
  },
  {
    name: "parts_facts",
    group: "parts",
    set: "holdout2",
    description: "One row of figures about the whole supply chain.",
    columns: [c("suppliers", "int"), c("countries", "int"), c("parts", "int"), c("engine_programs", "int"), c("po_lines", "int"), c("delayed_lines", "int"), c("at_risk_lines", "int"), c("avg_days_late", "num"), c("work_orders_on_hold", "int"), c("plants", "int"), c("late_value_usd", "num")],
    sql: `SELECT (SELECT COUNT(*) FROM ${DB}.SUPPLIER) AS suppliers, (SELECT COUNT(DISTINCT country) FROM ${DB}.SUPPLIER) AS countries, (SELECT COUNT(*) FROM ${PART} q) AS parts, (SELECT COUNT(DISTINCT engine_program) FROM ${PART} q) AS engine_programs, COUNT(*) AS po_lines, SUM(CASE WHEN l.line_status = 'DELAYED' THEN 1 ELSE 0 END) AS delayed_lines, SUM(CASE WHEN l.line_status = 'AT_RISK' THEN 1 ELSE 0 END) AS at_risk_lines, CAST(AVG(CASE WHEN l.line_status = 'DELAYED' THEN l.delay_days END) AS DECIMAL(6,1)) AS avg_days_late, (SELECT COUNT(*) FROM ${DB}.WORK_ORDER WHERE wo_status = 'ON_HOLD') AS work_orders_on_hold, (SELECT COUNT(DISTINCT plant_code) FROM ${DB}.WORK_ORDER) AS plants, CAST(SUM(CASE WHEN l.line_status = 'DELAYED' THEN (l.qty_ordered - COALESCE(l.qty_received, 0)) * l.unit_price ELSE 0 END) AS DECIMAL(14,2)) AS late_value_usd FROM ${DB}.PO_LINE_ITEM l`,
  },
];

export const TABLES: TableSpec[] = [
  {
    name: "members",
    group: "loyalty",
    description: "Every loyalty member (names only; no contact details).",
    columns: [c("member_id", "int"), c("first_name", "text"), c("last_name", "text"), c("enrolled_date", "date"), c("tier_code", "text"), c("earning_multiplier", "num"), c("points_balance", "int"), c("lifetime_earned", "int"), c("last_activity_date", "date")],
    sql: "SELECT member_id, first_name, last_name, CAST(enrolled_dts AS DATE) AS enrolled_date, tier_code, earning_multiplier, points_balance, lifetime_earned, CAST(last_activity_dts AS DATE) AS last_activity_date FROM loyalty.D_Member_Enriched ORDER BY member_id",
  },
  {
    name: "tiers",
    group: "loyalty",
    description: "The loyalty tiers, lowest first.",
    columns: [c("tier_code", "text"), c("name", "text"), c("description", "text"), c("points_threshold", "int"), c("earning_multiplier", "num")],
    sql: "SELECT tier_code, short_description AS name, long_description AS description, points_threshold, earning_multiplier FROM loyalty.D_Tier_Current ORDER BY sort_order",
  },
  {
    name: "rewards",
    group: "loyalty",
    description: "Rewards a member can redeem points for.",
    columns: [c("reward_code", "text"), c("name", "text"), c("points_cost", "int"), c("menu_item", "text")],
    sql: "SELECT r.reward_code, r.short_description AS name, r.points_cost, m.item_name AS menu_item FROM loyalty.D_Reward_Current r LEFT JOIN loyalty.D_Menu_Item_Enriched m ON r.menu_item_id = m.menu_item_id ORDER BY r.points_cost, r.reward_code",
  },
  {
    name: "menu_items",
    group: "loyalty",
    description: "The menu.",
    columns: [c("menu_item_id", "int"), c("item_name", "text"), c("category", "text"), c("unit_price", "num"), c("is_redeemable", "int")],
    sql: "SELECT menu_item_id, item_name, category_description AS category, unit_price, is_redeemable FROM loyalty.D_Menu_Item_Enriched ORDER BY category_description, item_name",
  },
  {
    name: "purchases_monthly",
    group: "loyalty",
    description: "Purchases per month and member tier.",
    columns: [c("month", "text"), c("tier_code", "text"), c("purchases", "int"), c("active_members", "int"), c("revenue", "num"), c("points_earned", "int")],
    sql: "SELECT TO_CHAR(CAST(purchase_dts AS DATE), 'YYYY-MM') AS \"month\", tier_code, COUNT(*) AS purchases, COUNT(DISTINCT member_id) AS active_members, CAST(SUM(total_amount) AS DECIMAL(12,2)) AS revenue, SUM(total_points_earned) AS points_earned FROM loyalty.D_Purchase_Enriched GROUP BY 1, 2 ORDER BY 1, 2",
  },
  {
    name: "top_items",
    group: "loyalty",
    description: "The ten menu items with the most revenue over the whole program.",
    columns: [c("item_name", "text"), c("category", "text"), c("units", "int"), c("revenue", "num")],
    sql: "SELECT TOP 10 m.item_name, m.category_description AS category, SUM(i.quantity) AS units, CAST(SUM(i.line_amount) AS DECIMAL(12,2)) AS revenue FROM loyalty.D_Purchase_Item_Current i JOIN loyalty.D_Menu_Item_Enriched m ON i.menu_item_id = m.menu_item_id GROUP BY 1, 2 ORDER BY 4 DESC",
  },
  {
    name: "program_stats",
    group: "loyalty",
    description: "One row of program-wide figures.",
    columns: [c("members", "int"), c("purchases", "int"), c("revenue", "num"), c("points_issued", "int"), c("avg_purchase", "num"), c("first_purchase", "date"), c("last_purchase", "date"), c("menu_items", "int")],
    sql: "SELECT (SELECT COUNT(*) FROM loyalty.D_Member_Enriched) AS members, p.purchases, p.revenue, p.points_issued, p.avg_purchase, p.first_purchase, p.last_purchase, (SELECT COUNT(*) FROM loyalty.D_Menu_Item_Enriched) AS menu_items FROM (SELECT COUNT(*) AS purchases, CAST(SUM(total_amount) AS DECIMAL(12,2)) AS revenue, SUM(total_points_earned) AS points_issued, CAST(AVG(total_amount) AS DECIMAL(8,2)) AS avg_purchase, CAST(MIN(purchase_dts) AS DATE) AS first_purchase, CAST(MAX(purchase_dts) AS DATE) AS last_purchase FROM loyalty.D_Purchase_Enriched) p",
  },
  {
    name: "sales_monthly",
    group: "loyalty",
    description: "Sales per month, member tier and menu category. `purchases` counts a purchase once in each category it touches.",
    columns: [c("month", "text"), c("tier_code", "text"), c("category", "text"), c("purchases", "int"), c("items", "int"), c("revenue", "num"), c("points_earned", "int")],
    sql: "SELECT TO_CHAR(CAST(p.purchase_dts AS DATE), 'YYYY-MM') AS \"month\", p.tier_code, m.category_description AS category, COUNT(DISTINCT p.purchase_id) AS purchases, SUM(i.quantity) AS items, CAST(SUM(i.line_amount) AS DECIMAL(12,2)) AS revenue, SUM(i.points_earned) AS points_earned FROM loyalty.D_Purchase_Item_Current i JOIN loyalty.D_Purchase_Enriched p ON i.purchase_id = p.purchase_id JOIN loyalty.D_Menu_Item_Enriched m ON i.menu_item_id = m.menu_item_id GROUP BY 1, 2, 3 ORDER BY 1, 2, 3",
  },
  {
    name: "signups_monthly",
    group: "loyalty",
    description: "New members per month and tier.",
    columns: [c("month", "text"), c("tier_code", "text"), c("new_members", "int")],
    sql: "SELECT TO_CHAR(CAST(enrolled_dts AS DATE), 'YYYY-MM') AS \"month\", tier_code, COUNT(*) AS new_members FROM loyalty.D_Member_Enriched GROUP BY 1, 2 ORDER BY 1, 2",
  },
  {
    name: "cells",
    group: "telco",
    description: "The 20 cells: where each is and what it runs.",
    columns: [c("cell_id", "text"), c("cluster_id", "text"), c("region", "text"), c("technology", "text"), c("zone_type", "text"), c("max_capacity_mbps", "int")],
    sql: "SELECT cell_id, cluster_id, region, technology, zone_type, max_capacity_mbps FROM showcase_demos.telco_cell_topology ORDER BY cell_id",
  },
  {
    name: "kpi_daily",
    group: "telco",
    description: "Daily average of each network KPI per cell, 1 January to 31 March 2025.",
    columns: [c("day", "date"), c("cell_id", "text"), c("cssr", "num"), c("call_drop_rate", "num"), c("throughput_dl_mbps", "num"), c("latency_ms", "num"), c("packet_loss_pct", "num"), c("cell_utilization_pct", "num"), c("active_users", "num"), c("mos_score", "num"), c("handover_success_rate", "num")],
    sql: "SELECT CAST(kpi_date AS DATE) AS \"day\", cell_id, CAST(AVG(cssr) AS DECIMAL(8,2)) AS cssr, CAST(AVG(call_drop_rate) AS DECIMAL(8,2)) AS call_drop_rate, CAST(AVG(throughput_dl_mbps) AS DECIMAL(8,1)) AS throughput_dl_mbps, CAST(AVG(latency_ms) AS DECIMAL(8,1)) AS latency_ms, CAST(AVG(packet_loss_pct) AS DECIMAL(8,2)) AS packet_loss_pct, CAST(AVG(cell_utilization_pct) AS DECIMAL(8,1)) AS cell_utilization_pct, CAST(AVG(active_users) AS DECIMAL(8,0)) AS active_users, CAST(AVG(mos_score) AS DECIMAL(8,2)) AS mos_score, CAST(AVG(handover_success_rate) AS DECIMAL(8,2)) AS handover_success_rate FROM showcase_demos.telco_network_kpi GROUP BY 1, 2 ORDER BY 1, 2",
  },
  {
    name: "events_summary",
    group: "telco",
    description: "Network events per cell, event type and severity over the quarter.",
    columns: [c("cell_id", "text"), c("event_type", "text"), c("severity", "text"), c("events", "int"), c("affected_users", "int"), c("avg_resolution_min", "num")],
    sql: "SELECT affected_element AS cell_id, event_type, severity, COUNT(*) AS events, SUM(affected_users) AS affected_users, CAST(AVG(resolution_time_min) AS DECIMAL(8,1)) AS avg_resolution_min FROM showcase_demos.telco_network_events GROUP BY 1, 2, 3 ORDER BY 1, 2, 3",
  },
  {
    name: "top_events",
    group: "telco",
    description: "The 100 critical events that affected the most users.",
    columns: [c("event_id", "text"), c("event_date", "date"), c("cell_id", "text"), c("event_type", "text"), c("affected_users", "int"), c("root_cause", "text"), c("resolution_time_min", "int")],
    sql: "SELECT TOP 100 event_id, CAST(event_date AS DATE) AS event_date, affected_element AS cell_id, event_type, affected_users, root_cause, resolution_time_min FROM showcase_demos.telco_network_events WHERE severity = 'CRITICAL' ORDER BY affected_users DESC, event_id",
  },
  {
    name: "complaints_monthly",
    group: "bank",
    set: "holdout",
    description: "Complaints per month and topic, May 2026 to April 2028, with how many were resolved.",
    columns: [c("month", "text"), c("topic", "text"), c("complaints", "int"), c("resolved", "int")],
    sql: "SELECT TO_CHAR(CAST(event_date AS DATE), 'YYYY-MM') AS \"month\", topic, COUNT(*) AS complaints, SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved FROM customer_intelligence.customer_service WHERE kind = 'Complaint' GROUP BY 1, 2 ORDER BY 1, 2",
  },
  {
    name: "contacts_monthly",
    group: "bank",
    set: "holdout",
    description: "Customer contacts per month and channel, May 2027 to April 2028, by how each ended.",
    columns: [c("month", "text"), c("channel", "text"), c("contacts", "int"), c("resolved", "int"), c("not_resolved", "int"), c("not_answered", "int")],
    sql: "SELECT TO_CHAR(CAST(event_date AS DATE), 'YYYY-MM') AS \"month\", COALESCE(channel, 'unknown') AS channel, COUNT(*) AS contacts, SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved, SUM(CASE WHEN status = 'not resolved' THEN 1 ELSE 0 END) AS not_resolved, SUM(CASE WHEN status = 'not answered' THEN 1 ELSE 0 END) AS not_answered FROM customer_intelligence.customer_service WHERE kind = 'Contact' GROUP BY 1, 2 ORDER BY 1, 2",
  },
  {
    name: "products",
    group: "bank",
    set: "holdout",
    description: "The bank's products: accounts held, average rate and monthly fee.",
    columns: [c("product", "text"), c("accounts", "int"), c("avg_rate_pct", "num"), c("avg_monthly_fee_usd", "num"), c("avg_balance_usd", "num")],
    sql: "SELECT product, COUNT(*) AS accounts, CAST(AVG(rate_pct) AS DECIMAL(6,2)) AS avg_rate_pct, CAST(AVG(monthly_fee_usd) AS DECIMAL(6,2)) AS avg_monthly_fee_usd, CAST(AVG(balance_usd) AS DECIMAL(12,0)) AS avg_balance_usd FROM customer_intelligence.customer_account_detail GROUP BY 1 ORDER BY 2 DESC",
  },
  {
    name: "issue_types",
    group: "bank",
    set: "holdout",
    description: "The kinds of problem a customer raises, and how many cases of each the bank has handled.",
    columns: [c("issue", "text"), c("area", "text"), c("cases", "int")],
    sql: "SELECT topic AS issue, 'Complaint' AS area, COUNT(*) AS cases FROM customer_intelligence.customer_service WHERE kind = 'Complaint' GROUP BY 1 UNION ALL SELECT kind, 'Card or fraud', COUNT(*) FROM customer_intelligence.dp_fraud_cases GROUP BY 1",
  },
  {
    name: "contact_channels",
    group: "bank",
    set: "holdout",
    description: "The channels customers contact the bank through, and the share of contacts resolved.",
    columns: [c("channel", "text"), c("contacts", "int"), c("resolved_pct", "num")],
    sql: "SELECT channel, COUNT(*) AS contacts, CAST(100.0 * SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) / COUNT(*) AS DECIMAL(5,1)) AS resolved_pct FROM customer_intelligence.customer_service WHERE kind = 'Contact' AND channel IS NOT NULL GROUP BY 1 ORDER BY 2 DESC",
  },
  {
    name: "account_terms",
    group: "bank",
    set: "holdout",
    description: "The accounts on offer: how many are held, the average rate and the average monthly fee.",
    columns: [c("product", "text"), c("accounts", "int"), c("avg_rate_pct", "num"), c("avg_monthly_fee_usd", "num"), c("avg_balance_usd", "num")],
    sql: "SELECT product, COUNT(*) AS accounts, CAST(AVG(rate_pct) AS DECIMAL(6,2)) AS avg_rate_pct, CAST(AVG(monthly_fee_usd) AS DECIMAL(6,2)) AS avg_monthly_fee_usd, CAST(AVG(balance_usd) AS DECIMAL(12,0)) AS avg_balance_usd FROM customer_intelligence.customer_account_detail GROUP BY 1 ORDER BY 2 DESC",
  },
  {
    name: "bank_facts",
    group: "bank",
    set: "holdout",
    description: "One row of figures about the bank's customers.",
    columns: [c("customers", "int"), c("avg_tenure_months", "num"), c("total_deposits_usd", "num"), c("avg_digital_sessions_3m", "num"), c("payroll_pct", "num")],
    sql: "SELECT (SELECT COUNT(*) FROM customer_intelligence.dp_relationship) AS customers, (SELECT CAST(AVG(tenure_months) AS DECIMAL(6,1)) FROM customer_intelligence.dp_relationship) AS avg_tenure_months, (SELECT CAST(SUM(deposits_usd) AS DECIMAL(14,0)) FROM customer_intelligence.dp_relationship) AS total_deposits_usd, (SELECT CAST(AVG(digital_sessions_3m) AS DECIMAL(6,1)) FROM customer_intelligence.dp_journey) AS avg_digital_sessions_3m, (SELECT CAST(100.0 * SUM(CASE WHEN payroll_credits_6m > 0 THEN 1 ELSE 0 END) / COUNT(*) AS DECIMAL(5,1)) FROM customer_intelligence.dp_relationship) AS payroll_pct",
  },
  {
    name: "customer_review",
    group: "bank",
    set: "holdout",
    description: "The 280 customers with the largest arrears, plus every customer with an open complaint. Customers are identified by an internal number only.",
    columns: [c("customer_id", "int"), c("customer_since", "date"), c("tenure_months", "int"), c("products", "text"), c("accounts_count", "int"), c("deposits_usd", "num"), c("owed_usd", "num"), c("complaints_12m", "int"), c("open_complaints", "int"), c("past_due", "text"), c("worst_days_past_due", "int"), c("arrears_usd", "num")],
    sql: "WITH base AS (SELECT p.customer_id, CAST(p.customer_since AS DATE) AS customer_since, p.tenure_months, p.products, p.accounts_count, p.deposits_usd, p.owed_usd, k.complaints_12m, k.open_complaints, CASE WHEN c.worst_days_past_due > 0 THEN 'Yes' ELSE 'No' END AS past_due, c.worst_days_past_due, c.arrears_usd FROM customer_intelligence.customer_profile p JOIN customer_intelligence.dp_credit c ON p.customer_id = c.customer_id JOIN customer_intelligence.dp_complaints k ON p.customer_id = k.customer_id) SELECT customer_id, customer_since, tenure_months, products, accounts_count, deposits_usd, owed_usd, complaints_12m, open_complaints, past_due, worst_days_past_due, arrears_usd FROM base WHERE open_complaints > 0 UNION SELECT customer_id, customer_since, tenure_months, products, accounts_count, deposits_usd, owed_usd, complaints_12m, open_complaints, past_due, worst_days_past_due, arrears_usd FROM base QUALIFY ROW_NUMBER() OVER (ORDER BY arrears_usd DESC, complaints_12m DESC, customer_id) <= 280 ORDER BY 12 DESC, 8 DESC, 1",
  },
  {
    name: "card_activity_daily",
    group: "bank",
    set: "holdout",
    description: "Card and account activity per day and event type, 1 to 30 April 2028.",
    columns: [c("day", "date"), c("event_type", "text"), c("events", "int"), c("amount_usd", "num")],
    sql: "SELECT CAST(event_date AS DATE) AS \"day\", event_type, COUNT(*) AS events, CAST(SUM(amount_usd) AS DECIMAL(12,2)) AS amount_usd FROM customer_intelligence.customer_activity WHERE event_date >= DATE '2028-04-01' GROUP BY 1, 2 ORDER BY 1, 2",
  },
  {
    name: "offer_funnel",
    group: "bank",
    set: "holdout",
    description: "How many customers reach each stage of an offer, per product.",
    columns: [c("product", "text"), c("stage", "text"), c("stage_order", "int"), c("customers", "int")],
    sql: "SELECT product, stage, stage_order, customers FROM (SELECT TRIM(OREPLACE(OREPLACE(product, 'a ', ''), ' account', '')) AS product, CAST('Customers' AS VARCHAR(40)) AS stage, 1 AS stage_order, COUNT(*) AS customers FROM customer_intelligence.dp_offers GROUP BY 1 UNION ALL SELECT TRIM(OREPLACE(OREPLACE(product, 'a ', ''), ' account', '')) AS product, 'Eligible' AS stage, 2 AS stage_order, SUM(CASE WHEN eligible = 'Y' THEN 1 ELSE 0 END) AS customers FROM customer_intelligence.dp_offers GROUP BY 1 UNION ALL SELECT TRIM(OREPLACE(OREPLACE(product, 'a ', ''), ' account', '')) AS product, 'Received an offer' AS stage, 3 AS stage_order, SUM(CASE WHEN offers_received_3m > 0 THEN 1 ELSE 0 END) AS customers FROM customer_intelligence.dp_offers GROUP BY 1 UNION ALL SELECT TRIM(OREPLACE(OREPLACE(product, 'a ', ''), ' account', '')) AS product, 'Researched it' AS stage, 4 AS stage_order, SUM(CASE WHEN research_steps_3m > 0 THEN 1 ELSE 0 END) AS customers FROM customer_intelligence.dp_offers GROUP BY 1 UNION ALL SELECT TRIM(OREPLACE(OREPLACE(product, 'a ', ''), ' account', '')) AS product, 'Worth suggesting' AS stage, 5 AS stage_order, SUM(CASE WHEN decision = 'suggest' THEN 1 ELSE 0 END) AS customers FROM customer_intelligence.dp_offers GROUP BY 1) t ORDER BY 1, 3",
  },
  {
    name: "spend_by_tenure",
    group: "bank",
    set: "holdout",
    description: "Average 3-month spend, decline rate and fees by how long customers have banked here.",
    columns: [c("tenure_band", "text"), c("customers", "int"), c("avg_spend_3m_usd", "num"), c("avg_decline_rate", "num"), c("avg_fees_3m_usd", "num"), c("overdraft_customers", "int")],
    sql: "SELECT CASE WHEN r.tenure_months < 24 THEN '0-2 years' WHEN r.tenure_months < 60 THEN '2-5 years' WHEN r.tenure_months < 120 THEN '5-10 years' ELSE '10+ years' END AS tenure_band, COUNT(*) AS customers, CAST(AVG(p.spend_3m_usd) AS DECIMAL(10,0)) AS avg_spend_3m_usd, CAST(AVG(p.decline_rate_3m) AS DECIMAL(6,3)) AS avg_decline_rate, CAST(AVG(p.fees_3m_usd) AS DECIMAL(8,1)) AS avg_fees_3m_usd, SUM(CASE WHEN p.overdraft_fees_6m > 0 THEN 1 ELSE 0 END) AS overdraft_customers FROM customer_intelligence.dp_payments p JOIN customer_intelligence.dp_relationship r ON p.customer_id = r.customer_id GROUP BY 1 ORDER BY 1",
  },
  {
    name: "fraud_monthly",
    group: "bank",
    set: "holdout",
    description: "Fraud reports and card disputes per month, merchant category, case type and outcome, May 2027 to April 2028.",
    columns: [c("month", "text"), c("category", "text"), c("kind", "text"), c("investigation", "text"), c("cases", "int"), c("amount_usd", "num")],
    sql: "SELECT TO_CHAR(CAST(reported AS DATE), 'YYYY-MM') AS \"month\", CASE WHEN transaction_desc LIKE 'card purchase at %' THEN TRIM(OREPLACE(OREPLACE(transaction_desc, 'card purchase at ', ''), ' (online)', '')) WHEN transaction_desc = 'payment to a person' THEN 'person-to-person payment' ELSE 'transfer to another bank' END AS category, kind, COALESCE(investigation, 'dispute only') AS investigation, COUNT(*) AS cases, CAST(SUM(amount_usd) AS DECIMAL(12,2)) AS amount_usd FROM customer_intelligence.dp_fraud_cases GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4",
  },
  {
    name: "fraud_cases_top",
    group: "bank",
    set: "holdout",
    description: "The 120 largest fraud and dispute cases by amount.",
    columns: [c("reported", "date"), c("transaction_date", "date"), c("kind", "text"), c("category", "text"), c("channel", "text"), c("amount_usd", "num"), c("investigation", "text"), c("dispute", "text"), c("reimbursement", "text"), c("days_open", "int"), c("customer_id", "int")],
    sql: "SELECT TOP 120 CAST(reported AS DATE) AS reported, CAST(transaction_date AS DATE) AS transaction_date, kind, CASE WHEN transaction_desc LIKE 'card purchase at %' THEN TRIM(OREPLACE(OREPLACE(transaction_desc, 'card purchase at ', ''), ' (online)', '')) WHEN transaction_desc = 'payment to a person' THEN 'person-to-person payment' ELSE 'transfer to another bank' END AS category, CASE WHEN transaction_desc LIKE '% (online)' THEN 'online' WHEN transaction_desc LIKE 'card purchase at %' THEN 'in person' ELSE 'transfer' END AS channel, amount_usd, COALESCE(investigation, 'dispute only') AS investigation, COALESCE(dispute, 'none') AS dispute, COALESCE(reimbursement, 'none') AS reimbursement, days_open, customer_id FROM customer_intelligence.dp_fraud_cases ORDER BY amount_usd DESC, reported DESC, customer_id",
  },
  ...HOLDOUT2_TABLES,
  ...HOLDOUT3_TABLES,
];

export const tableSpec = (name: string): TableSpec => {
  const found = TABLES.find((t) => t.name === name);
  if (!found) throw new Error(`No table named ${name}.`);
  return found;
};

/** Columns that must never be fetched, in any query, by this benchmark. */
export const FORBIDDEN_COLUMNS = /\b(email_address|phone_number)\b/i;

/** The tables the evals of a set read. */
export const tablesOfSet = (set: "main" | "holdout" | "holdout2" | "holdout3" | "choice"): TableSpec[] => (set === "choice" ? TABLES.filter((t) => (CHOICE_TABLES as readonly string[]).includes(t.name)) : TABLES.filter((t) => (t.set ?? "main") === set));
