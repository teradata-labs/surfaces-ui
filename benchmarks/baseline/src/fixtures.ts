import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type ColumnKind, type TableSpec, TABLES, tableSpec } from "./tables.ts";

export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export interface Fixture {
  name: string;
  rows: Row[];
}
export type Fixtures = Record<string, Fixture>;

/** One value as the driver gave it, written as the kind its column says. */
export function coerce(value: unknown, kind: ColumnKind): Cell {
  if (value === null || value === undefined || value === "") return null;
  if (kind === "int") return Math.round(Number(value));
  if (kind === "num") return Number(value);
  if (kind === "date") {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
  }
  return String(value).trim();
}

/** Rows as arrays (what a driver returns) to rows as objects typed by a table's spec. */
export function rowsFrom(spec: TableSpec, names: string[], data: unknown[][]): Row[] {
  const index = new Map(names.map((n, i) => [n.toLowerCase(), i]));
  return data.map((values) => Object.fromEntries(spec.columns.map((col) => [col.name, coerce(values[index.get(col.name.toLowerCase()) ?? -1], col.kind)])));
}

export function saveFixture(dir: string, fixture: Fixture) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${fixture.name}.json`), `${JSON.stringify(fixture.rows)}\n`);
}

export function loadFixtures(dir: string, names: string[] = TABLES.map((t) => t.name)): Fixtures {
  const out: Fixtures = {};
  for (const name of names) {
    const file = path.join(dir, `${name}.json`);
    if (!existsSync(file)) throw new Error(`No fixture for ${name} in ${dir}. Run \`pnpm bench:pull\` (Teradata) or \`pnpm bench pull --synthetic\` (invented rows) first.`);
    out[name] = { name, rows: JSON.parse(readFileSync(file, "utf8")) as Row[] };
  }
  return out;
}

const csvCell = (v: Cell) => (v === null ? "" : typeof v === "number" ? String(v) : /[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

/** A table as CSV text: the same bytes go to the model's prompt and to the DuckDB file the Surfaces side queries. */
export function toCsv(spec: TableSpec, rows: Row[]): string {
  const names = spec.columns.map((col) => col.name);
  return `${[names.join(","), ...rows.map((row) => names.map((n) => csvCell(row[n] ?? null)).join(","))].join("\n")}\n`;
}

const SQL_TYPE: Record<ColumnKind, string> = { int: "INTEGER", num: "DOUBLE", text: "VARCHAR", date: "DATE" };

/** What the model is told about a table: its name, columns and types, row count, and every row as CSV. */
export function tableForPrompt(spec: TableSpec, rows: Row[]): string {
  const cols = spec.columns.map((col) => `${col.name} ${SQL_TYPE[col.kind]}`).join(", ");
  return `Table ${spec.name} (${cols}) — ${spec.description} ${rows.length} rows:\n${toCsv(spec, rows)}`;
}

/** The same table without rows: names, types and a count. For the live-query track. */
export function tableSchema(spec: TableSpec, count: number): string {
  return `${spec.name}(${spec.columns.map((col) => `${col.name} ${SQL_TYPE[col.kind]}`).join(", ")}) — ${count} rows`;
}

// ---- Invented rows, for the dry run and the tests: the same columns, nothing from Teradata ---------------------------------------

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const pick = <T,>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length)]!;
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const MONTHS = Array.from({ length: 27 }, (_, i) => `${2024 + Math.floor((1 + i) / 12)}-${String(((1 + i) % 12) + 1).padStart(2, "0")}`);
const TIERS = ["BRONZE", "SILVER", "GOLD"];
const CATEGORIES = ["Coffee", "Tea", "Bakery", "Sandwiches", "Refreshers", "Blended", "Snacks"];
const FIRST = ["Ada", "Ben", "Cora", "Dev", "Eli", "Fay", "Gus", "Hana", "Ivo", "Jun"];
const LAST = ["Stone", "Reyes", "Okafor", "Lindqvist", "Tanaka", "Moreau", "Bell", "Novak"];
const CELLS = Array.from({ length: 20 }, (_, i) => `CELL_R${i < 10 ? 1 : 2}_${String((i % 10) + 1).padStart(3, "0")}`);
const date = (offsetDays: number, base = Date.UTC(2025, 0, 1)) => new Date(base + offsetDays * 86_400_000).toISOString().slice(0, 10);

/** Small, deterministic, invented rows with the real tables' columns. */
export function syntheticFixtures(seed = 7): Fixtures {
  const r = rng(seed);
  const members: Row[] = Array.from({ length: 200 }, (_, i) => {
    const tier = pick(r, TIERS);
    const earned = Math.floor(r() * 1500);
    return { member_id: 100 + i, first_name: pick(r, FIRST), last_name: pick(r, LAST), enrolled_date: date(-Math.floor(r() * 700), Date.UTC(2026, 3, 1)), tier_code: tier, earning_multiplier: tier === "GOLD" ? 2 : tier === "SILVER" ? 1.5 : 1, points_balance: Math.floor(earned * r()), lifetime_earned: earned, last_activity_date: date(-Math.floor(r() * 200), Date.UTC(2026, 3, 30)) };
  });
  const tiers: Row[] = [
    { tier_code: "BRONZE", name: "Bronze", description: "Entry tier with standard earning rate", points_threshold: 100, earning_multiplier: 1 },
    { tier_code: "SILVER", name: "Silver", description: "Mid tier with 50 percent bonus points", points_threshold: 200, earning_multiplier: 1.5 },
    { tier_code: "GOLD", name: "Gold", description: "Top tier with double points on every purchase", points_threshold: 1000, earning_multiplier: 2 },
  ];
  const rewards: Row[] = [
    { reward_code: "FREE_TEA", name: "Free brewed tea", points_cost: 75, menu_item: "Black Tea" },
    { reward_code: "FREE_COFFEE", name: "Free brewed coffee", points_cost: 75, menu_item: "House Coffee" },
    { reward_code: "FREE_PASTRY", name: "Free bakery item", points_cost: 100, menu_item: "Butter Croissant" },
    { reward_code: "FREE_LATTE", name: "Free latte any size", points_cost: 150, menu_item: "Latte" },
  ];
  const menu: Row[] = Array.from({ length: 60 }, (_, i) => ({ menu_item_id: i + 1, item_name: `${pick(r, ["Oat", "Mocha", "Honey", "Berry", "Spiced"])} ${pick(r, ["Latte", "Scone", "Wrap", "Cold Brew", "Chai"])} ${i + 1}`, category: CATEGORIES[i % CATEGORIES.length]!, unit_price: round(3 + r() * 6), is_redeemable: r() < 0.3 ? 1 : 0 }));
  const purchases: Row[] = MONTHS.flatMap((month) => TIERS.map((tier) => ({ month, tier_code: tier, purchases: 30 + Math.floor(r() * 60), active_members: 10 + Math.floor(r() * 40), revenue: round(200 + r() * 400), points_earned: 200 + Math.floor(r() * 400) })));
  const top: Row[] = menu.slice(0, 10).map((m) => ({ item_name: m.item_name!, category: m.category!, units: 50 + Math.floor(r() * 200), revenue: round(300 + r() * 900) }));
  const stats: Row[] = [{ members: 200, purchases: 2367, revenue: 12850.4, points_issued: 14120, avg_purchase: 5.43, first_purchase: "2024-02-01", last_purchase: "2026-04-28", menu_items: 60 }];
  const sales: Row[] = MONTHS.flatMap((month) => TIERS.flatMap((tier) => CATEGORIES.map((category) => ({ month, tier_code: tier, category, purchases: 2 + Math.floor(r() * 12), items: 3 + Math.floor(r() * 20), revenue: round(10 + r() * 90), points_earned: 5 + Math.floor(r() * 60) }))));
  const signups: Row[] = MONTHS.flatMap((month) => TIERS.map((tier) => ({ month, tier_code: tier, new_members: Math.floor(r() * 5) })));
  const cells: Row[] = CELLS.map((cell, i) => ({ cell_id: cell, cluster_id: `CLUSTER_R${i < 10 ? 1 : 2}_${(i % 2) + 1}`, region: i < 10 ? "URBAN_METRO" : "SUBURBAN", technology: i % 3 === 0 ? "4G" : "5G", zone_type: i < 10 ? "URBAN" : "SUBURBAN", max_capacity_mbps: i % 3 === 0 ? 300 : 1000 }));
  const kpi: Row[] = Array.from({ length: 90 }, (_, d) => CELLS.map((cell) => ({ day: date(d), cell_id: cell, cssr: round(97 + r() * 3), call_drop_rate: round(r() * 4), throughput_dl_mbps: round(40 + r() * 60, 1), latency_ms: round(15 + r() * 30, 1), packet_loss_pct: round(r() * 1), cell_utilization_pct: round(40 + r() * 50, 1), active_users: Math.round(50 + r() * 200), mos_score: round(3.6 + r() * 0.8), handover_success_rate: round(90 + r() * 10) }))).flat();
  const types = ["CELL_OUTAGE", "CONGESTION", "HARDWARE_FAULT", "INTERFERENCE", "LINK_FAILURE"];
  const events: Row[] = CELLS.flatMap((cell) => types.flatMap((type) => ["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((severity) => ({ cell_id: cell, event_type: type, severity, events: 1 + Math.floor(r() * 90), affected_users: Math.floor(r() * 9000), avg_resolution_min: round(5 + r() * 50, 1) }))));
  const top100: Row[] = Array.from({ length: 100 }, (_, i) => ({ event_id: `EVT_${String(i).padStart(6, "0")}`, event_date: date(Math.floor(r() * 90)), cell_id: pick(r, CELLS), event_type: pick(r, types), affected_users: 5000 - i * 20, root_cause: pick(r, ["POWER_FAILURE", "SOFTWARE_BUG", "CONGESTION"]), resolution_time_min: 5 + Math.floor(r() * 120) }));
  // The holdout set's tables: invented rows with the same columns.
  const BANK_MONTHS = Array.from({ length: 12 }, (_, i) => `${2027 + Math.floor((4 + i) / 12)}-${String(((4 + i) % 12) + 1).padStart(2, "0")}`);
  const COMPLAINT_MONTHS = Array.from({ length: 24 }, (_, i) => `${2026 + Math.floor((4 + i) / 12)}-${String(((4 + i) % 12) + 1).padStart(2, "0")}`);
  const TOPICS = ["a payment problem", "an unexpected fee", "the interest charged or paid"];
  const CHANNELS = ["mobile app", "online banking", "phone", "back office", "branch"];
  const PRODUCTS = ["Checking", "Credit card", "Money market", "Savings", "Vehicle loan", "Mortgage"];
  const complaints_monthly: Row[] = COMPLAINT_MONTHS.flatMap((month) => TOPICS.map((topic) => { const n = 5 + Math.floor(r() * 40); return { month, topic, complaints: n, resolved: n - Math.floor(r() * 3) }; }));
  const contacts_monthly: Row[] = BANK_MONTHS.flatMap((month) => CHANNELS.map((channel) => { const n = 20 + Math.floor(r() * 900); const nr = Math.floor(n * 0.2); const na = Math.floor(n * 0.15); return { month, channel, contacts: n, resolved: n - nr - na, not_resolved: nr, not_answered: na }; }));
  const products: Row[] = PRODUCTS.map((product, i) => ({ product, accounts: 7134 - i * 900, avg_rate_pct: [0.05, 18.99, 0.25, 0.4, 6.25, 4][i]!, avg_monthly_fee_usd: [12, 0, 12, 5, 0, 0][i]!, avg_balance_usd: 1000 * (i + 1) }));
  const issue_types: Row[] = [...TOPICS.map((issue, i) => ({ issue, area: "Complaint", cases: 300 + i * 100 })), ...["Card dispute", "Fraud report", "Fraud report and dispute"].map((issue, i) => ({ issue, area: "Card or fraud", cases: 600 + i * 5000 }))];
  const contact_channels: Row[] = CHANNELS.map((channel, i) => ({ channel, contacts: 30000 - i * 6000, resolved_pct: round(70 + r() * 5, 1) }));
  const bank_facts: Row[] = [{ customers: 7134, avg_tenure_months: 99.7, total_deposits_usd: 149530680, avg_digital_sessions_3m: 30.4, payroll_pct: 24.3 }];
  const customer_review: Row[] = Array.from({ length: 300 }, (_, i) => ({ customer_id: 9000 + i * 7, customer_since: date(-Math.floor(r() * 3000), Date.UTC(2028, 3, 30)), tenure_months: 12 + Math.floor(r() * 150), products: pick(r, ["Checking", "Checking, Credit card", "Savings, Checking, Mortgage"]), accounts_count: 1 + Math.floor(r() * 4), deposits_usd: Math.floor(r() * 90000), owed_usd: Math.floor(r() * 60000), complaints_12m: Math.floor(r() * 4), open_complaints: r() < 0.1 ? 1 : 0, past_due: r() < 0.8 ? "Yes" : "No", worst_days_past_due: Math.floor(r() * 180), arrears_usd: round(5000 - i * 14 + r() * 5) }));
  const EVENT_TYPES = ["Card purchase", "Card declined", "Fee charged", "Salary deposit", "Transfer out"];
  const card_activity_daily: Row[] = Array.from({ length: 30 }, (_, d) => EVENT_TYPES.map((event_type) => ({ day: date(d, Date.UTC(2028, 3, 1)), event_type, events: 20 + Math.floor(r() * 500), amount_usd: round(-(r() * 30000)) }))).flat();
  const STAGES = ["Customers", "Eligible", "Received an offer", "Researched it", "Worth suggesting"];
  const offer_funnel: Row[] = ["credit card", "money market", "savings"].flatMap((product) => STAGES.map((stage, i) => ({ product, stage, stage_order: i + 1, customers: Math.floor(7134 / (1 + i * 1.8)) })));
  const spend_by_tenure: Row[] = ["0-2 years", "2-5 years", "5-10 years", "10+ years"].map((tenure_band) => ({ tenure_band, customers: 1000 + Math.floor(r() * 1500), avg_spend_3m_usd: 800 + Math.floor(r() * 200), avg_decline_rate: round(0.08 + r() * 0.03, 3), avg_fees_3m_usd: round(45 + r() * 10, 1), overdraft_customers: 300 + Math.floor(r() * 400) }));
  const MERCHANTS = ["grocery stores", "fast food", "restaurants", "fuel", "pharmacies", "clothing", "person-to-person payment", "transfer to another bank"];
  const KINDS: [string, string][] = [["Fraud report", "confirmed as fraud"], ["Fraud report", "investigated: not fraud"], ["Card dispute", "dispute only"], ["Fraud report and dispute", "confirmed as fraud"]];
  const fraud_monthly: Row[] = BANK_MONTHS.flatMap((month) => MERCHANTS.flatMap((category) => KINDS.map(([kind, investigation]) => ({ month, category, kind, investigation, cases: 1 + Math.floor(r() * 40), amount_usd: round(50 + r() * 3000) }))));
  const fraud_cases_top: Row[] = Array.from({ length: 120 }, (_, i) => { const [kind, investigation] = pick(r, KINDS); return { reported: date(Math.floor(r() * 360), Date.UTC(2027, 4, 1)), transaction_date: date(Math.floor(r() * 360), Date.UTC(2027, 4, 1)), kind, category: pick(r, MERCHANTS), channel: pick(r, ["online", "in person", "transfer"]), amount_usd: round(3300 - i * 20), investigation, dispute: pick(r, ["refunded", "none"]), reimbursement: pick(r, ["reimbursed", "not reimbursed", "none"]), days_open: Math.floor(r() * 7), customer_id: 9000 + i * 11 }; });
  // The second holdout set's tables (an engine-parts supply chain): invented rows with the same columns, from their own stream so the older sets' rows do not move.
  const q = rng(seed + 101);
  const SUPPLIERS: [string, string, number, string, string][] = [
    ["Safran Aircraft Engines", "France", 45, "A", "No"], ["MTU Aero Engines", "Germany", 52, "A", "No"], ["Heico Aerospace Components", "USA", 18, "B", "No"], ["TransDigm Precision Parts", "USA", 21, "B", "Yes"],
    ["Arconic Fastening Systems", "USA", 30, "B", "No"], ["Chromalloy Gas Turbine", "USA", 60, "C", "Yes"], ["IHI Corporation", "Japan", 55, "A", "No"], ["Avio Aero", "Italy", 48, "A", "No"],
    ["Albany International", "USA", 35, "B", "No"], ["Precision Castparts Corp", "USA", 40, "B", "No"], ["Howmet Aerospace", "USA", 38, "B", "No"], ["StandardAero Components", "Canada", 28, "B", "No"],
    ["NORDAM Group", "USA", 22, "C", "Yes"], ["Aeroquip-Vickers", "USA", 20, "B", "No"], ["Senior Aerospace", "UK", 42, "B", "No"],
  ];
  const PROGRAMS = ["CF34", "GEnx", "CFM56", "GE9X", "LEAP-1A", "LEAP-1B"];
  const FAMILIES = ["Fan Module", "HPT Module", "Combustor", "Controls", "Oil System", "Fasteners"];
  const CRIT = ["flight-critical", "flight-critical", "mission-essential", "standard"];
  const supplied = SUPPLIERS.slice(0, 12).map((s) => s[0]);
  const parts: Row[] = Array.from({ length: 57 }, (_, i) => ({ part_number: `${PROGRAMS[i % 6]!.replace("-", "")}-${FAMILIES[i % 6]!.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(3, "0")}`, part_description: `${pick(q, ["Blade", "Shroud", "Liner", "Pump", "Bearing", "Controller"])} ${pick(q, ["Assembly", "Stage 1", "Stage 2", "Forward", "Aft"])}`, part_family: FAMILIES[i % 6]!, engine_program: PROGRAMS[i % 6]!, criticality: CRIT[i % 4]!, std_lead_time_days: 15 + Math.floor(q() * 100), supplier_name: supplied[i % 12]! }));
  const LINE_STATUSES = ["Delayed", "At risk", "Open", "Partly received"];
  const LINE_CAUSES = ["Capacity", "Quality", "Customs", "Logistics", "Raw material", "None recorded"];
  const suppliers: Row[] = SUPPLIERS.map(([supplier_name, country, lead, tier, single], i) => { const mine = i < 12; const lines = mine ? 30 + Math.floor(q() * 150) : 0; return { supplier_id: i + 1, supplier_name, country, lead_time_days_avg: lead, risk_tier: tier, single_source: single, parts: mine ? 2 + Math.floor(q() * 8) : 0, lines, delayed_lines: Math.floor(lines * 0.95), delay_days: mine ? lines * (20 + Math.floor(q() * 10)) : null }; });
  const H2_MONTHS = Array.from({ length: 33 }, (_, i) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  const line_delays_monthly: Row[] = H2_MONTHS.flatMap((month) => PROGRAMS.map((engine_program) => { const lines = 1 + Math.floor(q() * 12); return { month, engine_program, lines, delayed_lines: lines - (q() < 0.1 ? 1 : 0), delay_days: lines * (10 + Math.floor(q() * 30)), value_usd: round(lines * (100000 + q() * 400000)) }; }));
  const EVENT_CAUSES = ["Capacity constraint", "Supplier risk", "Quality reject", "Logistics delay", "Customs hold", "Design change", "Raw material shortage"];
  const delay_events_monthly: Row[] = H2_MONTHS.flatMap((month) => EVENT_CAUSES.map((cause) => { const events = Math.floor(q() * 8); return { month, cause, events, days_impact: events * (8 + Math.floor(q() * 40)) }; }));
  const po_lines: Row[] = Array.from({ length: 300 }, (_, i) => { const p = parts[i % parts.length]!; const ordered = 4 + Math.floor(q() * 40); return { line_id: 5000 + i * 3, po_id: 2000 + i, part_number: p.part_number!, part_description: p.part_description!, supplier_name: p.supplier_name!, engine_program: p.engine_program!, criticality: p.criticality!, status: q() < 0.55 ? "Delayed" : "At risk", cause: pick(q, LINE_CAUSES), qty_ordered: ordered, qty_outstanding: ordered - (q() < 0.2 ? 2 : 0), unit_price: round(2000 + q() * 25000), promised_date: date(Math.floor(q() * 700), Date.UTC(2024, 0, 1)), revised_date: date(Math.floor(q() * 700) + 30, Date.UTC(2024, 0, 1)), delay_days: 75 - Math.floor(i / 12) }; });
  const COUNTRIES = ["USA", "France", "Germany", "Italy", "Canada"];
  const line_facts: Row[] = Array.from({ length: 320 }, (_, i) => { const s = SUPPLIERS[i % 12]!; const lines = 1 + Math.floor(q() * 8); return { supplier_name: s[0], country: s[1], risk_tier: s[3], engine_program: PROGRAMS[i % 6]!, part_family: FAMILIES[(i + Math.floor(i / 6)) % 6]!, cause: LINE_CAUSES[i % 6]!, status: LINE_STATUSES[i % 4]!, lines, delay_days: lines * (5 + Math.floor(q() * 40)), value_usd: round(lines * (80000 + q() * 300000)) }; });
  const PLANTS = ["Cincinnati-OH", "Durham-NC", "Evendale-OH", "Lafayette-IN", "Peebles-OH", "Strother-KS"];
  const work_blockers: Row[] = Array.from({ length: 172 }, (_, i) => { const p = parts[i % parts.length]!; return { wo_id: `WO-${PROGRAMS[i % 6]!}-2026-${String(200 + (i % 124)).padStart(4, "0")}`, wo_type: pick(q, ["TEST", "MRO", "OVERHAUL", "ASSEMBLY"]), engine_program: p.engine_program!, plant: PLANTS[(i * 7) % 6]!, wo_status: i % 40 === 0 ? "In progress" : "On hold", part_number: p.part_number!, part_description: p.part_description!, part_family: p.part_family!, supplier_name: p.supplier_name!, qty_needed: 4 + Math.floor(q() * 30), needed_by_date: date(Math.floor(q() * 120), Date.UTC(2026, 6, 1)), blocking: i % 4 === 0 ? "No" : "Yes", line_status: pick(q, LINE_STATUSES), delay_days: Math.floor(q() * 70) }; });
  const STAGE_NAMES = ["Supplier production", "QC inspection", "Freight at origin", "Customs", "In transit", "Freight at destination", "Receiving", "Kitting", "Assembly queue", "Installed"];
  const stage_delays: Row[] = STAGE_NAMES.flatMap((stage, s) => PROGRAMS.map((engine_program) => { const movements = 10 + Math.floor(q() * 150); return { stage, stage_order: s + 1, engine_program, movements, late_movements: Math.floor(movements * q()), delay_days: Math.floor(movements * q() * 12) }; }));
  const po_funnel: Row[] = ["Created", "Confirmed", "Shipped", "Received"].flatMap((stage, s) => COUNTRIES.map((country, k) => ({ country, stage, stage_order: s + 1, purchase_orders: Math.floor((k === 0 ? 400 : 30) / (1 + s * 0.8)) })));
  const delay_causes: Row[] = [["Capacity", 353, 25.1], ["Quality", 109, 48.6], ["Customs", 84, 31], ["Logistics", 82, 11.6], ["Raw material", 38, 45.4]].map(([cause, lines, avg_delay_days]) => ({ cause: cause as string, lines: lines as number, avg_delay_days: avg_delay_days as number }));
  const parts_facts: Row[] = [{ suppliers: 15, countries: 7, parts: 57, engine_programs: 6, po_lines: 888, delayed_lines: 453, at_risk_lines: 351, avg_days_late: 38, work_orders_on_hold: 121, plants: 6, late_value_usd: 115312531.32 }];
  // The third holdout set's tables (k1 to k3): invented rows with the same columns, from their own stream so the older sets' rows do not move.
  const z = rng(seed + 303);
  const k1_changes: Row[] = parts.slice(0, 10).map((p, i) => {
    const current = Number(p.std_lead_time_days);
    const late = 15 + Math.floor(z() * 8);
    const avg = round(18 + z() * 20, 1);
    const change = Math.round(avg);
    return { part_number: p.part_number!, part_description: p.part_description!, supplier_name: p.supplier_name!, risk_tier: pick(z, ["A", "B", "C"]), engine_program: p.engine_program!, criticality: i % 4 === 3 ? "standard" : "flight-critical", current_lead_days: current, proposed_lead_days: current + change, change_days: change, order_lines: late + 2, late_lines: late, avg_days_late: avg, longest_delay_days: 40 + Math.floor(z() * 35), apply_sql: `UPDATE GEA_PARTS_DEMO.PART_MASTER SET std_lead_time_days = ${current + change} WHERE part_number = '${p.part_number}';` };
  });
  const PROFILE: [string, string][] = [["line_id", "INTEGER"], ["po_id", "INTEGER"], ["part_number", "VARCHAR(40)"], ["qty_ordered", "INTEGER"], ["qty_confirmed", "INTEGER"], ["qty_received", "INTEGER"], ["unit_price", "DECIMAL"], ["promised_date", "DATE"], ["revised_date", "DATE"], ["line_status", "VARCHAR(30)"], ["delay_reason_code", "VARCHAR(20)"], ["delay_days", "SMALLINT"]];
  const k2_profile: Row[] = PROFILE.map(([column_name, data_type], i) => ({ seq: i + 1, column_name, data_type, total_rows: 888, empty_values: i % 3 === 0 ? 0 : 100 + i * 20, distinct_values: 6 + i * 40, min_value: i === 7 || i === 8 ? "2024-01-25" : "1", max_value: i === 7 || i === 8 ? "2026-10-31" : String(5000 + i) }));
  const k2_rules: Row[] = [["Each line appears once", "line_id is unique", "fail", 888, 0], ["The part exists", "part_number is in the part master", "fail", 888, 0], ["The purchase order exists", "po_id is in the purchase orders", "fail", 888, 0], ["The price is positive", "unit_price > 0", "drop", 888, 0], ["A receipt does not exceed the order", "qty_received <= qty_ordered, where a receipt is recorded", "warn", 493, 0], ["The revised date is not before the promised date", "revised_date >= promised_date, where both are filled", "warn", 774, 0], ["Days of delay match the dates", "delay_days = revised_date - promised_date, where both are filled", "warn", 771, 3], ["The revised date is filled", "revised_date is not empty", "warn", 774, 114], ["A late line has a reason", "delay_days = 0 or delay_reason_code is filled", "warn", 702, 186]].map(([rule_name, constraint_text, on_failure, passed_records, failed_records], i) => ({ seq: i + 1, rule_name: rule_name as string, constraint_text: constraint_text as string, on_failure: on_failure as string, passed_records: passed_records as number, failed_records: failed_records as number }));
  const LINKS: [string, string, string, string, string?][] = [["line_id", "line_id", "copied", "line_id"], ["po_id", "po_id", "copied", "po_id"], ["part_number", "part_number", "condition", "part_master.part_number = line.part_number"], ["line_status", "line_status", "copied", "line_status"], ["line_status", "line_id", "condition", "the worst line of each part"], ["promised_date", "promised_date", "copied", "promised_date"], ["revised_date", "revised_date", "copied", "revised_date"], ["delay_reason_code", "delay_reason_code", "copied", "delay_reason_code"], ["delay_days", "line_delay_days", "copied", "delay_days"], ["qty_ordered", "qty_ordered", "copied", "qty_ordered"], ["qty_received", "qty_received", "copied", "qty_received"], ["qty_ordered", "qty_outstanding", "computed", "qty_ordered - COALESCE(qty_received, 0)"], ["qty_received", "qty_outstanding", "computed", "qty_ordered - COALESCE(qty_received, 0)"], ["delay_days", "parts_risk_level", "computed", "HIGH above 14 days, MEDIUM from 1 to 14, otherwise ON_TRACK"], ["is_blocking", "is_blocking", "copied", "is_blocking", "WO_DEPENDENCY"], ["is_blocking", "parts_risk_level", "computed", "CRITICAL when is_blocking = 'Y'", "WO_DEPENDENCY"]];
  const k2_lineage: Row[] = LINKS.map(([from_column, to_column, how, expression, from_table]) => ({ from_table: from_table ?? "PO_LINE_ITEM", from_column, to_table: "PARTS_FLOW_SUMMARY_VW", to_column, how, expression }));
  const K3_MONTHS = ["2025-07", "2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];
  const k3_monthly: Row[] = K3_MONTHS.map((month) => { const lines = 15 + Math.floor(z() * 30); const late = lines - (z() < 0.3 ? 1 : 0); return { month, lines, late_lines: late, delay_days: late * (15 + Math.floor(z() * 15)) }; });
  const k3_causes: Row[] = K3_MONTHS.flatMap((month) => ["Capacity", "Quality", "Customs", "Logistics", "Raw material", "None recorded"].map((cause) => ({ month, cause, delay_days: 20 + Math.floor(z() * 300) })));
  const k3_conversation: Row[] = [["You", "09:12", "Why did the days of delay jump in March?"], ["Assistant", "09:12", "Days of delay went from 1091 in February to 1205 in March 2026, the highest of the twelve months. Capacity constraints account for 766 of the 1205 days."], ["You", "09:13", "Was that more late lines or longer delays?"], ["Assistant", "09:13", "More lines, not longer delays. 46 lines ran late in March against 33 in February, while a late line ran 26.2 days late on average against 33.1 in February."], ["You", "09:14", "And since March?"], ["Assistant", "09:14", "April, May and June had 727, 785 and 824 days of delay, all below the 1205 of March."]].map(([speaker, said_at, text], i) => ({ turn: i + 1, speaker: speaker!, said_at: said_at!, text: text! }));
  const all: Record<string, Row[]> = { members, tiers, rewards, menu_items: menu, purchases_monthly: purchases, top_items: top, program_stats: stats, sales_monthly: sales, signups_monthly: signups, cells, kpi_daily: kpi, events_summary: events, top_events: top100, complaints_monthly, contacts_monthly, products, issue_types, contact_channels, account_terms: products, bank_facts, customer_review, card_activity_daily, offer_funnel, spend_by_tenure, fraud_monthly, fraud_cases_top, suppliers, parts, line_delays_monthly, delay_events_monthly, po_lines, line_facts, work_blockers, stage_delays, po_funnel, delay_causes, parts_facts, k1_changes, k2_profile, k2_rules, k2_lineage, k3_monthly, k3_causes, k3_conversation };
  return Object.fromEntries(TABLES.map((t) => [t.name, { name: t.name, rows: all[t.name]! }]));
}

export { tableSpec };
