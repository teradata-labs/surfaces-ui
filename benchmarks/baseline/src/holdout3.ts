import { type CheckContext, type EvalDef, allButtons, allSaid, check, rowsOf } from "./evalkit.ts";
import { compact } from "./holdout.ts";
import type { Probe } from "./probe.ts";

/**
 * The third holdout set: three evals, k1 to k3, over the same engine-parts supply chain as the second (`GEA_PARTS_DEMO` on
 * Teradata). Each asks for a page of a kind that a library with ready-made review, data-quality and chat components answers
 * naturally and that a person can also write by hand in one HTML file: a queue of proposed changes to approve or reject (k1),
 * a data health page for one table with its quality rules and where its columns go (k2), and an analysis page with an
 * assistant's conversation beside the charts (k3). A brief never names a component, a library or the benchmark; it says what
 * a person would ask for. Both sides get the same words and the same rows.
 *
 * Nothing on the page has to run: a decision does not have to be sent anywhere, and nobody has to answer in the chat. The
 * checks are what a reader can see or do: text and figures that are in the rows, counts of charts, tables, tick boxes and
 * buttons, a box to write in, and words. They name no component and need nothing only one side can give. The expected
 * figures are worked out from the fixtures inside each check. Like the other holdouts it is for one use, and no person,
 * contact detail, account number, buyer code or free-text note is ever pulled.
 */

const num = (v: unknown) => Number(v ?? 0);
const sum = (rows: { [k: string]: unknown }[], key: string) => rows.reduce((n, r) => n + num(r[key]), 0);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A whole number as a page might write it: 1234 or 1,234. */
const whole = (n: number) => new RegExp(`(?<![\\d.,])(${Math.round(n)}|${Math.round(n).toLocaleString("en-US")})(?![\\d])`);
/** A figure with up to two decimals, plain or with a dollar sign and thousands separators. */
const dollars = (n: number) => {
  const two = n.toFixed(2);
  const forms = new Set([two, String(Number(two)), Number(two).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }), Number(two).toLocaleString("en-US", { minimumFractionDigits: 2 })]);
  return new RegExp(`(?<![\\d.,])(${[...forms].map(escape).join("|")})(?![\\d])`);
};
/** A figure however a page may write it: 1,234 / 1234 / $1,234.00 / 1.2K. */
const anyForm = (n: number, text: string) => whole(n).test(text) || dollars(n).test(text) || compact(n).test(text);
/** A one-decimal average, or rounded to the whole: 38.1 or 38. */
const average = (n: number) => new RegExp(`(?<![\\d.,])(${n.toFixed(1)}|${Math.round(n)})(?![\\d])`);
const count = (items: string[], text: string) => items.filter((i) => new RegExp(escape(i), "i").test(text)).length;
/** A column or part name as a page may write it: line_id, line id or Line ID. */
const named = (name: string) => new RegExp(`(?<![A-Za-z0-9])${escape(name).replace(/_/g, "[_ ]?")}(?![A-Za-z0-9])`, "i");
/** Text with the Markdown marks and the thousands separators out, for comparing a sentence that a page may have drawn with them. */
const plain = (s: string) => s.replace(/[*_`]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
/** What stands within a stretch of the page around each place that `name` is written. */
const around = (text: string, name: string, before = 250, after = 600): string[] => {
  const out: string[] = [];
  const re = new RegExp(escape(name), "gi");
  for (let m = re.exec(text); m; m = re.exec(text)) out.push(text.slice(Math.max(0, m.index - before), m.index + name.length + after));
  return out;
};
const nearAll = (text: string, name: string, tests: RegExp[]) => around(text, name).some((w) => tests.every((t) => t.test(w)));

const MONTH_ABBR = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"];
const CAUSE_WORDS = ["capacity", "quality", "customs", "logistics", "raw material", "none recorded"];

// ---- k1: proposed lead-time changes ----------------------------------------------------------------------------------------------------
const changes = (c: CheckContext) => rowsOf(c, "k1_changes");
const flightCritical = (c: CheckContext) => changes(c).filter((r) => /flight/i.test(String(r.criticality)));
const approvals = (p: Probe) => allButtons(p).filter((t) => /\b(approve|accept)\b/i.test(t));
const rejections = (p: Probe) => allButtons(p).filter((t) => /\b(reject|decline)\b/i.test(t));
const DECISION_WORDS = ["rejected", "declined", "approved", "accepted", "decision recorded", "decided"];
const occurrences = (t: string, word: string) => (t.toLowerCase().match(new RegExp(word, "g")) ?? []).length;
/** A decision word that is new on the page, or written more often, after the press than before it. */
const decisionShown = (before: string, after: string) => DECISION_WORDS.some((w) => occurrences(after, w) > occurrences(before, w));
const forParts = (c: CheckContext, p: Probe, tests: (r: { [k: string]: unknown }) => RegExp[], min: number) => changes(c).filter((r) => nearAll(allSaid(p), String(r.part_number), tests(r))).length >= min;

// ---- k2: a data health page --------------------------------------------------------------------------------------------------------------
const profile = (c: CheckContext) => rowsOf(c, "k2_profile");
const rules = (c: CheckContext) => rowsOf(c, "k2_rules");
const failing = (c: CheckContext) => rules(c).filter((r) => num(r.failed_records) > 0).sort((a, b) => num(b.failed_records) - num(a.failed_records));
const firstAt = (text: string, name: string) => {
  const i = text.toLowerCase().indexOf(name.toLowerCase());
  return i < 0 ? Number.POSITIVE_INFINITY : i;
};

// ---- k3: an analysis page with an assistant --------------------------------------------------------------------------------------------
const monthly = (c: CheckContext) => rowsOf(c, "k3_monthly");
const turns = (c: CheckContext) => rowsOf(c, "k3_conversation");
const SUGGESTIONS = ["Which cause grew most?", "Compare the two half-years", "What should I watch next month?"];
const suggestionButtons = (p: Probe) => SUGGESTIONS.filter((s) => allButtons(p).some((b) => plain(b).replace(/\?$/, "") === plain(s).replace(/\?$/, "")));

export const HOLDOUT3_EVALS: EvalDef[] = [
  {
    id: "k1",
    set: "holdout3",
    title: "Review queue: proposed lead-time changes to approve or reject",
    source: "parts",
    tables: ["k1_changes"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build this week's lead-time review for our planning team. Ten changes to planned lead times have been proposed, and a planner has to go through them and decide which ones go ahead. For each change the planner needs the part number and description, the supplier, the engine program, how critical the part is, the lead time today and the proposed one in days, how many days the change adds, and the evidence for it: how many order lines the part has had, how many ran late, how many days late they ran on average and the longest delay. Each change would be made by a SQL statement, which is in the data; the planner wants to be able to read the exact statement for a change before agreeing to it. This page only records the planner's decision; the statements are run later by someone else. Most weeks the planner clears the routine changes together and rejects the odd one. Changes to flight-critical parts are different: a wrong lead time on one of those can hold up an engine build, so it must be plain which changes they are, and the planner must have to agree to each of them deliberately rather than have them go through with the routine ones. Decisions are audited, so the planner writes a reason when approving or rejecting. Once they have decided, the page shows what was decided for each change. The planner should be able to see how many changes are still waiting for a decision and how many of those are on flight-critical parts.",
    edit: () => "Add the supplier's risk tier to every change, and at the top the total number of days the ten changes would add to planned lead times and how many of those days are on flight-critical parts.",
    buildChecks: [
      check("all-parts", "All ten proposed parts are shown by part number", (p, c) => count(changes(c).map((r) => String(r.part_number)), allSaid(p)) >= changes(c).length),
      check("descriptions", "At least eight of the part descriptions are shown", (p, c) => changes(c).filter((r) => new RegExp(escape(String(r.part_description)), "i").test(allSaid(p))).length >= 8),
      check("lead-times", "For at least eight parts, both the lead time today and the proposed one stand by the part", (p, c) => forParts(c, p, (r) => [whole(num(r.current_lead_days)), whole(num(r.proposed_lead_days))], 8)),
      check("days-added", "For at least eight parts, the days the change adds stand by the part", (p, c) => forParts(c, p, (r) => [whole(num(r.change_days))], 8)),
      check("why", "For at least eight parts, the late lines and the average days late stand by the part", (p, c) => forParts(c, p, (r) => [whole(num(r.late_lines)), average(num(r.avg_days_late))], 8)),
      check("suppliers", "At least four of the suppliers are named", (p, c) => count([...new Set(changes(c).map((r) => String(r.supplier_name)))], allSaid(p)) >= 4),
      check("sql", "At least three of the update statements are shown", (p, c) => changes(c).filter((r) => new RegExp(`UPDATE\\s+\\S+\\s+SET\\s+std_lead_time_days\\s*=\\s*${num(r.proposed_lead_days)}\\s+WHERE\\s+part_number\\s*=\\s*'${escape(String(r.part_number))}'`, "i").test(allSaid(p))).length >= 3),
      check("flight-critical", "Flight-critical changes are told apart in words", (p, c) => (allSaid(p).match(/flight[\s-]critical/gi) ?? []).length >= flightCritical(c).length),
      check("choose", "A way to choose each change: ten tick boxes, switches or other pickable controls, or buttons for each", (p) => (p.pickables ?? 0) >= 10 || p.checkboxes + p.radios >= 10 || p.buttons >= 12),
      check("decide", "An Approve button and a Reject button", (p) => approvals(p).length >= 1 && rejections(p).length >= 1),
      check("decided", "After Reject, the page shows the decision", (p) => !!p.decision?.clicked && p.decision.after !== p.decision.before && decisionShown(p.decision.before, p.decision.after)),
      check("note", "A box to write the reason in", (p) => p.textareas >= 1 || p.textInputs >= 1),
      check("waiting", "Says that ten changes are waiting and how many are on flight-critical parts", (p, c) => {
        const t = allSaid(p);
        return new RegExp(`(?<![\\d.,])${changes(c).length}(?![\\d])[^\\n]{0,50}(change|proposal|update|waiting|pending|review)|(change|proposal|update|waiting|pending|review)[^\\n]{0,50}(?<![\\d.,])${changes(c).length}(?![\\d])`, "i").test(t) && new RegExp(`(?<![\\d.,])${flightCritical(c).length}(?![\\d])[^\\n]{0,60}flight|flight[^\\n]{0,60}(?<![\\d.,])${flightCritical(c).length}(?![\\d])`, "i").test(t);
      }),
    ],
    editChecks: [
      check("tier", "The supplier's risk tier is said in words", (p) => /risk tier/i.test(allSaid(p))),
      check("tiers-shown", "At least three of the supplier tiers are written by their parts (A, B or C)", (p, c) => forParts(c, p, (r) => [new RegExp(`(?:tier|risk)[^\\n]{0,12}\\b${r.risk_tier}\\b|\\b${r.risk_tier}\\b[^\\n]{0,12}(?:tier|risk)`, "i")], 3)),
      check("total-added", "The total days added by the ten changes (324) is shown", (p, c) => whole(sum(changes(c), "change_days")).test(allSaid(p))),
      check("critical-added", "The days added on flight-critical parts (257) is shown", (p, c) => whole(sum(flightCritical(c), "change_days")).test(allSaid(p))),
      check("kept", "Still has Approve, Reject and a box for the reason", (p) => approvals(p).length >= 1 && rejections(p).length >= 1 && (p.textareas >= 1 || p.textInputs >= 1)),
    ],
    notes: "Nothing on this page has to run: an approval does not have to be sent anywhere and the SQL is not executed. What matters is that a planner can see each change with its reasons, choose which to accept, and decide.",
  },
  {
    id: "k2",
    set: "holdout3",
    title: "Data health: one table's profile, rules and where its columns go",
    source: "parts",
    tables: ["k2_profile", "k2_rules", "k2_lineage"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build a data health page for our purchase-order lines table, for the data steward who has to say whether the table can be trusted this week. They need the table's name, how many rows it has and how many columns. For every column, enough to spot something off: its name and type, how many values are empty, how many different values it has, and its lowest and highest value. Then the data quality rules we run on the table. For each rule the steward needs to know what it checks, whether a record that breaks it was still loaded with a warning, left out, or stopped the load (that decides whether bad rows are sitting in the table now), and how many records passed and how many failed. The steward comes here to find trouble, so put the rules with the most failed records first, but they also need to see that the clean rules ran. They should be able to read off, without counting, which rules have failures and the total number of failed records. Last, the 'parts flow summary' view is built from this table, and when a column looks wrong the steward needs to answer quickly what it touches downstream: which columns of the view depend on it, and whether the value is passed straight through, worked into a calculation (show the calculation), or only decides which rows get in. Starting from one column, they should get that answer without reading the whole mapping.",
    edit: () => "Add a column to the rules with the share of records that failed each rule, as a percentage of the records the rule looked at, and above them a line saying how many rules are clean and how many have failures.",
    buildChecks: [
      check("table-facts", "Names the table and says it has 888 rows and 12 columns", (p, c) => {
        const t = allSaid(p);
        const first = profile(c)[0];
        return /po_line_item|purchase[- ]order lines/i.test(t) && whole(num(first?.total_rows)).test(t) && new RegExp(`\\b${profile(c).length}\\s+columns?\\b|\\bcolumns?\\b[^\\n]{0,20}\\b${profile(c).length}\\b`, "i").test(t);
      }),
      check("columns", "All twelve columns are named", (p, c) => profile(c).filter((r) => named(String(r.column_name)).test(allSaid(p))).length >= profile(c).length),
      check("types", "At least three of the column types are shown (integer, varchar, date, decimal, smallint)", (p) => count(["integer", "varchar", "date", "decimal", "smallint"], allSaid(p)) >= 3),
      check("empties", "The empty values of the columns that have some (395, 114, 222, 101) are shown", (p, c) => profile(c).filter((r) => num(r.empty_values) > 0).every((r) => whole(num(r.empty_values)).test(allSaid(p)))),
      check("distinct", "The number of different values of at least eight columns is shown", (p, c) => profile(c).filter((r) => whole(num(r.distinct_values)).test(allSaid(p))).length >= 8),
      check("ranges", "The highest line number (5873) and the highest price (26,988.58) are shown", (p, c) => {
        const top = (name: string) => String(profile(c).find((r) => r.column_name === name)?.max_value ?? "");
        return whole(num(top("line_id"))).test(allSaid(p)) && anyForm(num(top("unit_price")), allSaid(p));
      }),
      check("rules", "At least eight of the nine rules are shown, by name or by what they check", (p, c) => rules(c).filter((r) => plain(allSaid(p)).includes(plain(String(r.rule_name))) || plain(allSaid(p)).includes(plain(String(r.constraint_text)))).length >= 8),
      check("passed-failed", "The records that failed the three failing rules (186, 114, 3) and the records that passed the rest are shown", (p, c) => failing(c).every((r) => whole(num(r.failed_records)).test(allSaid(p))) && rules(c).filter((r) => whole(num(r.passed_records)).test(allSaid(p))).length >= 7),
      check("worst-first", "The rule with the most failures comes before the other two failing rules", (p, c) => {
        const [a, b, d] = failing(c).map((r) => String(r.rule_name));
        const t = allSaid(p);
        return firstAt(t, a!) < firstAt(t, b!) && firstAt(t, b!) < firstAt(t, d!);
      }),
      check("on-failure", "What the load does with a failing record is said, three ways (warned, left out, stopped)", (p) => /\bwarn/i.test(allSaid(p)) && /\bdrop|left out|excluded|removed|skipped|discard/i.test(allSaid(p)) && /\bfail\b|fail(s|ed)? the load|stop(s|ped)? the load|halt|abort/i.test(allSaid(p))),
      check("total-failures", "The total number of failures across the rules (303) is said", (p, c) => whole(sum(rules(c), "failed_records")).test(allSaid(p))),
      check("lineage-names", "The summary view and its calculated columns are named (line_delay_days, parts_risk_level, qty_outstanding)", (p) => /parts[_ ]flow[_ ]summary/i.test(allSaid(p)) && ["line_delay_days", "parts_risk_level", "qty_outstanding"].every((n) => named(n).test(allSaid(p)))),
      check("lineage-how", "Each link is said to be copied, calculated or a condition on the rows", (p) => /copied|carried over|as it is|as is|direct|straight through|passed through|pass-through|unchanged/i.test(allSaid(p)) && /computed|calculated|calculation/i.test(allSaid(p)) && /condition|decides which rows|which rows|filter|included|decides|get in/i.test(allSaid(p))),
      check("lineage-links", "At least ten of the sixteen links are written out with both columns", (p, c) => {
        const t = allSaid(p);
        return rowsOf(c, "k2_lineage").filter((r) => named(String(r.from_column)).test(t) && named(String(r.to_column)).test(t)).length >= 10;
      }),
    ],
    editChecks: [
      check("share", "The share of records that failed is shown for at least two rules (about 20.9% and 12.8%)", (p, c) => {
        const t = allSaid(p);
        const shares = failing(c).slice(0, 2).map((r) => (100 * num(r.failed_records)) / (num(r.failed_records) + num(r.passed_records)));
        return shares.filter((s) => new RegExp(`(?<![\\d.])(${s.toFixed(1)}|${Math.round(s)})(?:\\.0)?\\s?%`).test(t)).length >= 2;
      }),
      check("clean-count", "Says how many rules are clean (6) and how many have failures (3)", (p, c) => {
        const t = allSaid(p);
        const bad = failing(c).length;
        const clean = rules(c).length - bad;
        return /clean|no failures|passing|passed all|without failures/i.test(t) && new RegExp(`(?<![\\d.,])${clean}(?![\\d])`).test(t) && new RegExp(`(?<![\\d.,])${bad}(?![\\d])`).test(t);
      }),
      check("kept", "Still has the profile of the columns and the rules", (p, c) => p.tables >= 1 && profile(c).filter((r) => named(String(r.column_name)).test(allSaid(p))).length >= 10 && rules(c).filter((r) => whole(num(r.passed_records)).test(allSaid(p))).length >= 7),
    ],
    notes: "The steward needs to read the page, not change anything. The counts of empty, distinct, passed and failed records are given in the data and are to be shown as given, not worked out again.",
  },
  {
    id: "k3",
    set: "holdout3",
    title: "Analysis page with an assistant: a year of late deliveries",
    source: "parts",
    tables: ["k3_monthly", "k3_causes", "k3_conversation"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build an analysis page for our head of procurement on how late deliveries went from July 2025 to June 2026. She has been asking our analytics assistant about it and wants that conversation on the same page as the charts, so she can read an answer and look at the chart together. Headline figures for the twelve months: order lines due, lines running late and total days of delay. A chart of the days of delay per month, and a second chart of the same days split by cause (capacity, quality, customs, logistics, raw material and none recorded) for each month; she must be able to tell which cause is which. The conversation so far is in the data: show it in the order it happened, and make it obvious at a glance which lines she wrote and which the assistant wrote. She usually asks one of three things next: 'Which cause grew most?', 'Compare the two half-years' and 'What should I watch next month?'. She should be able to ask any of them in one step, without typing. She can also type any other question and send it. The assistant is not connected to this page yet, so no answer will come. In a meeting she wants to show only the charts, and get the conversation back afterwards.",
    edit: () => "Add a table under the charts with a row for each of the twelve months: the lines due, the lines running late and the days of delay. And put a 'Clear conversation' button above the box to type in.",
    buildChecks: [
      check("figures", "At least three headline figures", (p) => p.bigNumbers >= 3),
      check("totals", "The lines due, the lines running late and the days of delay over the twelve months are shown (374, 365 and 9,204)", (p, c) => anyForm(sum(monthly(c), "lines"), p.text) && anyForm(sum(monthly(c), "late_lines"), p.text) && anyForm(sum(monthly(c), "delay_days"), p.text)),
      check("charts", "At least two charts", (p) => p.charts >= 2),
      check("months", "At least six of the twelve months are named", (p) => count(MONTH_ABBR, `${allSaid(p)} ${p.chartText ?? ""}`) >= 6),
      check("peak", "The month with the most days of delay (March 2026, 1,205 days) is shown", (p, c) => {
        const top = [...monthly(c)].sort((a, b) => num(b.delay_days) - num(a.delay_days))[0];
        return anyForm(num(top?.delay_days), allSaid(p));
      }),
      check("causes", "All six causes are named", (p) => count(CAUSE_WORDS, `${allSaid(p)} ${p.chartText ?? ""}`) >= 6),
      check("conversation", "The conversation is shown: at least five of its six turns, as written", (p, c) => {
        const t = plain(allSaid(p));
        return turns(c).filter((r) => t.includes(plain(String(r.text)).slice(0, 24))).length >= turns(c).length - 1;
      }),
      check("speakers", "Both speakers are named in words (the assistant, and her: You, Me, User or Head of procurement)", (p) => /\bassistant\b/i.test(allSaid(p)) && /\b(you|me|user|head of procurement|procurement)\b/i.test(allSaid(p))),
      check("suggestions", "The three follow-up questions are offered as buttons", (p) => suggestionButtons(p).length >= 3),
      check("box", "A box to type a question", (p) => p.textInputs + p.textareas >= 1),
      check("send", "A Send button", (p) => allButtons(p).some((t) => /^\s*(send|ask|submit)\b/i.test(t))),
    ],
    editChecks: [
      check("table", "A table with a row for each month", (p) => p.tables >= 1 && p.tableRows >= 13),
      check("months", "The days of delay of at least ten months are shown", (p, c) => monthly(c).filter((r) => whole(num(r.delay_days)).test(p.text)).length >= 10),
      check("clear", "A 'Clear conversation' button", (p) => allButtons(p).some((t) => /clear/i.test(t))),
      check("kept", "Still has the charts and the box to type in", (p) => p.charts >= 2 && p.textInputs + p.textareas >= 1),
    ],
    notes: "The conversation is given in the data and nothing has to answer a new question: the page shows the thread, the follow-up questions and the box to write in.",
  },
];
