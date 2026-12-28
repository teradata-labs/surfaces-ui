import { type CheckContext, type EvalDef, allButtons, fieldsShown, figureWithUnit, allSaid, check, hasCommentary, mentions, more, rowsOf } from "./evalkit.ts";
import { compact, threeSteps } from "./holdout.ts";
import type { Probe } from "./probe.ts";

/**
 * The second holdout set: six more evals written fresh, with new data and new asks, over an aerospace engine-parts
 * supply chain (`GEA_PARTS_DEMO` on Teradata: suppliers, parts, purchase-order lines, delay events, part movements and
 * the work orders waiting for parts). Like the first holdout it is for one use, to test whether improvements generalise;
 * it was written without looking at how either side had done on anything. Each eval is a build and one edit, and the
 * checks come from the briefs alone: text, counts of charts, tables and controls, and the interaction probes the harness
 * already has (stepping through a form, clicking and searching a list, opening each tab). Suppliers are companies; no
 * person, contact detail or account number is ever pulled (buyer codes, reporters and free-text notes are left out).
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
/** A figure however a page may write it: 1,234 / 1234 / $1,234.00 / 1.2K / $1.2M. */
const anyForm = (n: number, text: string) => whole(n).test(text) || whole(Math.floor(n)).test(text) || dollars(n).test(text) || compact(n).test(text);
/** An average of days to one decimal, or rounded to the day: 25.1 or 25. */
const average = (n: number) => new RegExp(`(?<![\\d.,])(${n.toFixed(1)}|${Math.round(n)})(?![\\d])`);
const count = (items: string[], text: string) => items.filter((i) => new RegExp(escape(i), "i").test(text)).length;
const textAcrossTabs = (p: Probe) => `${allSaid(p)}\n${p.textAcrossTabs ?? ""}`;
/** The part of a plant's code before the state: "Lafayette-IN" is "Lafayette". */
const town = (plant: string) => plant.split("-")[0]!;
const between = (rows: { [k: string]: unknown }[], from: string, to: string) => rows.filter((r) => String(r.month) >= from && String(r.month) <= to);

const halfYear = (c: CheckContext, year: number) => {
  const rows = between(rowsOf(c, "line_delays_monthly"), `${year}-01`, `${year}-06`);
  return { lines: sum(rows, "lines"), late: sum(rows, "delayed_lines"), days: sum(rows, "delay_days"), value: sum(rows, "value_usd") };
};
const eventsHalf = (c: CheckContext, year: number) => {
  const rows = between(rowsOf(c, "delay_events_monthly"), `${year}-01`, `${year}-06`);
  return { events: sum(rows, "events"), days: sum(rows, "days_impact"), rows };
};
const PROGRAM_WORDS = ["CF34", "GEnx", "CFM56", "GE9X", "LEAP-1A", "LEAP-1B"];
const CAUSE_WORDS = ["capacity", "quality", "customs", "logistics", "raw material"];
const STAGE_WORDS = ["supplier production", "QC", "freight", "customs", "in transit", "receiving", "kitting", "assembly", "installed"];
const suppliersWithLines = (c: CheckContext) => rowsOf(c, "suppliers").filter((r) => num(r.lines) > 0).map((r) => String(r.supplier_name));
const holdPlants = (c: CheckContext) => {
  const byPlant = new Map<string, Set<string>>();
  for (const r of rowsOf(c, "work_blockers").filter((x) => String(x.wo_status) === "On hold")) byPlant.set(String(r.plant), (byPlant.get(String(r.plant)) ?? new Set()).add(String(r.wo_id)));
  return [...byPlant].map(([plant, ids]) => ({ plant, onHold: ids.size })).sort((a, b) => b.onHold - a.onHold);
};
const blockers = (c: CheckContext) => rowsOf(c, "work_blockers").filter((r) => String(r.blocking) === "Yes");
const valueAtStake = (r: { [k: string]: unknown }) => num(r.qty_outstanding) * num(r.unit_price);

export const HOLDOUT2_EVALS: EvalDef[] = [
  {
    id: "g1",
    set: "holdout2",
    title: "Simple report: first-half delivery report against last year",
    source: "parts",
    tables: ["line_delays_monthly", "delay_events_monthly"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Write the first-half delivery report for our head of procurement: January to June 2026 set against the same six months of 2025. At the top, headline figures for both periods side by side: order lines due, lines running late, total days of delay, and the value of the lines due. Under them, a chart of days of delay per month for 2026 with the same month of 2025 beside it, and a line at our target of 800 days of delay a month so it is clear which months went over. Then a table by engine program with the lines due and the days of delay for each half-year, where each program is marked 'Over target' or 'Within target' in words (our target is 900 days of delay in the six months). Finish with a short written read-out of what got worse and what to watch.",
    edit: () => "Add a section on causes: for each half-year, the logged delay events by cause with the number of events and the days they added, a total row, and a word beside each cause saying whether it is Rising, Falling or Flat compared with the same half of last year.",
    buildChecks: [
      check("figures", "At least four headline figures", (p) => p.bigNumbers >= 4),
      check("period", "Both periods are named (January to June, 2026 and 2025)", (p) => /(Jan(uary)?\.?|H1|first half)/i.test(allSaid(p)) && /2026/.test(allSaid(p)) && /2025/.test(allSaid(p))),
      check("lines", "Lines due in both halves (212 and 153)", (p, c) => whole(halfYear(c, 2026).lines).test(allSaid(p)) && whole(halfYear(c, 2025).lines).test(allSaid(p))),
      check("late", "Lines running late in both halves", (p, c) => whole(halfYear(c, 2026).late).test(allSaid(p)) && whole(halfYear(c, 2025).late).test(allSaid(p))),
      check("days", "Total days of delay in both halves", (p, c) => anyForm(halfYear(c, 2026).days, allSaid(p)) && anyForm(halfYear(c, 2025).days, allSaid(p))),
      check("value", "The value of the lines due in both halves", (p, c) => anyForm(halfYear(c, 2026).value, allSaid(p)) && anyForm(halfYear(c, 2025).value, allSaid(p))),
      check("chart", "A chart of days of delay over the months", (p) => p.charts >= 1),
      check("months", "At least four of the six months are named", (p) => count(["Jan", "Feb", "Mar", "Apr", "May", "Jun"], allSaid(p)) >= 4),
      check("target", "The monthly target of 800 is shown as a target", (p) => /target/i.test(allSaid(p)) && /(?<![\d.,])800(?![\d])/.test(allSaid(p))),
      check("programs", "A table naming at least four engine programs", (p) => p.tables >= 1 && count(PROGRAM_WORDS, p.text) >= 4),
      check("status-words", "Programs are marked in words (at least four 'over target' or 'within target')", (p) => (p.text.match(/\b(over|within|above|below|under|on)\s+(the\s+)?target\b/gi) ?? []).length >= 4),
      check("readout", "A written read-out", (p) => hasCommentary(p.text)),
    ],
    editChecks: [
      check("causes", "At least five of the delay causes are named", (p) => count(["capacity", "supplier risk", "quality", "logistics", "customs", "design change", "raw material"], allSaid(p)) >= 5),
      check("totals", "The total number of events in both halves (93 and 77)", (p, c) => whole(eventsHalf(c, 2026).events).test(allSaid(p)) && whole(eventsHalf(c, 2025).events).test(allSaid(p))),
      check("main-cause", "The number of capacity-constraint events in the latest half (42) is shown", (p, c) => whole(sum(eventsHalf(c, 2026).rows.filter((r) => String(r.cause) === "Capacity constraint"), "events")).test(allSaid(p))),
      check("trend-words", "At least four causes carry a trend word", (p) => (p.text.match(/\b(rising|falling|flat|increasing|decreasing|stable|steady|growing|declining|unchanged)\b/gi) ?? []).length >= 4),
      check("kept", "Still has the chart and the program table", (p) => p.charts >= 1 && p.tables >= 1),
    ],
  },
  {
    id: "g2",
    set: "holdout2",
    title: "Form: expedite request for a late part in three steps",
    source: "parts",
    tables: ["suppliers", "parts", "delay_causes"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build an expedite-request form for a buyer to fill in when a part is running late. Three steps. Step 1: the purchase order number (digits only), the supplier (choose from our suppliers) and the part (choose from that supplier's parts). As soon as a supplier is chosen, show its risk tier and its average lead time in days. Step 2: why the part is late: capacity, quality, customs, logistics or raw material, with the number of order lines that have already been delayed for each reason shown beside it. If the reason is quality, ask how many units were rejected and whether a replacement batch is needed; if it is customs, ask what kind of hold it is (documents, inspection or duty); for the other reasons ask for the supplier's new promised date. Then ask whether a work order is waiting for this part and, only if one is, which engine program and which plant. Step 3: a review of everything entered, and a submit button that stays disabled until the buyer ticks that the supplier has been contacted. Mark which fields are required.",
    edit: () => "Add an air-freight question that appears only when the chosen part is flight-critical: whether to ship by air, and if yes the approved extra cost in dollars. Show both answers on the review step.",
    buildChecks: [
      check("fields", "At least three fields on the first step", (p) => fieldsShown(p) >= 3),
      check("suppliers", "At least four of the suppliers are offered", (p, c) => suppliersWithLines(c).filter((name) => mentions(p, new RegExp(escape(name), "i"))).length >= 4),
      check("supplier-facts", "Shows a supplier's risk tier and its lead time in days", (p, c) => /risk tier/i.test(allSaid(p)) && rowsOf(c, "suppliers").some((r) => figureWithUnit(escape(String(num(r.lead_time_days_avg))), "days?|d").test(allSaid(p)))),
      check("reasons", "At least four of the five reasons are offered", (p) => count(CAUSE_WORDS, allSaid(p)) >= 4),
      check("reason-counts", "The number of delayed lines is shown beside at least three reasons", (p, c) => rowsOf(c, "delay_causes").filter((r) => whole(num(r.lines)).test(allSaid(p))).length >= 3),
      check("quality", "Asks about rejected units and a replacement batch", (p) => /reject/i.test(allSaid(p)) && /replacement/i.test(allSaid(p))),
      check("customs", "Asks what kind of customs hold (at least two of documents, inspection, duty)", (p) => count(["documents", "inspection", "duty"], allSaid(p)) >= 2),
      check("work-order", "Asks about a waiting work order, with the engine program and the plant", (p) => /work order/i.test(allSaid(p)) && /plant/i.test(allSaid(p)) && /program/i.test(allSaid(p))),
      check("steps", "The form moves on to a further step", (p) => (p.steps?.length ?? 0) >= 1),
      check("review", "Has a review step", (p) => /review/i.test(`${allSaid(p)} ${p.tabTexts.join(" ")}`)),
      check("required", "Required fields are marked", (p) => p.requiredInputs >= 2 || /\*|required/i.test(allSaid(p))),
      check("contacted", "Asks to confirm that the supplier has been contacted", (p) => /contacted/i.test(allSaid(p))),
      check("submit", "Has a submit or send button, on any step", (p) => allButtons(p).some((t) => /submit|send|request|expedite/i.test(t))),
    ],
    editChecks: [
      check("air", "An air-freight question is asked", (p) => /air[\s-]?(freight|shipment)|by air|ship(ping)? by air/i.test(allSaid(p))),
      check("cost", "Asks for an extra cost in dollars", (p) => /cost/i.test(allSaid(p)) && /\$|dollar|usd/i.test(allSaid(p))),
      check("flight-critical", "Ties the question to flight-critical parts", (p) => /flight[\s-]critical/i.test(allSaid(p))),
      check("kept", "Still has the form fields", (p) => fieldsShown(p) >= 3),
    ],
  },
  {
    id: "g3",
    set: "holdout2",
    title: "Landing page: a parts-delay early-warning service",
    source: "parts",
    tables: ["parts_facts", "delay_causes"],
    catalog: "site",
    live: false,
    later: [],
    build:
      "Write a landing page for Partwatch, our early-warning service for late engine parts, aimed at supply chain managers at engine plants and repair shops who buy from many suppliers. Open with a hero and a call to book a demo. Then show the problem in our own numbers: how many suppliers and how many order lines we watch, how many of those lines are late and how many more are at risk, and how many days late a late line runs on average. Add a section on what causes the delays: the five causes, each with the average days it costs. Add a three-step 'how it works' (connect your orders, we follow every part from supplier to the assembly line, your buyers are warned before a date slips). Add a short FAQ with three questions, and close with another call to book a demo.",
    edit: () => "Add a strip called 'What a late part holds up': how many work orders are on hold and the value in dollars of the parts still owed on the late lines, each with a one-sentence note on what it means.",
    buildChecks: [
      check("headline", "A headline", (p) => p.headings.h1 >= 1 || p.headings.h2 >= 1),
      check("scale", "The number of suppliers and of order lines watched (15 and 888)", (p, c) => whole(num(rowsOf(c, "parts_facts")[0]?.suppliers)).test(p.text) && whole(num(rowsOf(c, "parts_facts")[0]?.po_lines)).test(p.text)),
      check("late", "The number of late lines and of at-risk lines (453 and 351)", (p, c) => whole(num(rowsOf(c, "parts_facts")[0]?.delayed_lines)).test(p.text) && whole(num(rowsOf(c, "parts_facts")[0]?.at_risk_lines)).test(p.text)),
      check("average", "The average days a late line runs late (38)", (p, c) => average(num(rowsOf(c, "parts_facts")[0]?.avg_days_late)).test(p.text)),
      check("causes", "At least four of the five causes are named", (p) => count(CAUSE_WORDS, p.text) >= 4),
      check("cause-days", "At least three of the causes show their real average days", (p, c) => rowsOf(c, "delay_causes").filter((r) => average(num(r.avg_delay_days)).test(p.text)).length >= 3),
      check("steps", "Three steps in the how-it-works", (p) => threeSteps(p)),
      check("faq", "A FAQ with at least three questions", (p) => (p.text.match(/\?/g) ?? []).length >= 3),
      check("demo", "At least two calls to action, and a demo is on offer", (p) => p.buttons + p.links >= 2 && /demo/i.test(`${p.text} ${p.buttonTexts.join(" ")}`)),
    ],
    editChecks: [
      check("on-hold", "The number of work orders on hold (121) is shown with the words on hold", (p, c) => /on hold/i.test(p.text) && whole(num(rowsOf(c, "parts_facts")[0]?.work_orders_on_hold)).test(p.text)),
      check("owed", "The value of the parts still owed on late lines ($115.3 million) is shown", (p, c) => anyForm(num(rowsOf(c, "parts_facts")[0]?.late_value_usd), p.text)),
      check("kept", "Still names the causes and has a call to action", (p) => count(CAUSE_WORDS, p.text) >= 4 && p.buttons + p.links >= 2),
    ],
  },
  {
    id: "g4",
    set: "holdout2",
    title: "List page: late order lines to chase",
    source: "parts",
    tables: ["po_lines"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build a page for our expediters to work through the late and at-risk order lines: one list, opening with the biggest value at stake first (the quantity still outstanding times the unit price). One search box that looks in the part number, the part description and the supplier's name. Filters for engine program, for criticality and for status (delayed or at risk). Every row must say its status in words, not only in a colour. They need to rank the list by days late or by value at stake, page through it, and open a line to see its promised and revised dates, its cause and its quantities.",
    edit: () => "Add a figure above the list, 'Value at stake in this view', that follows the search and the filters, and a one-click button 'Flight-critical only' that filters the list.",
    buildChecks: [
      check("search", "A search box", (p) => p.searchBoxes >= 1),
      check("search-works", "Typing in the search box changes the rows", (p) => p.searchFilters === true),
      check("filters", "Filters for program, criticality and status", (p) => /program/i.test(allSaid(p)) && /critical/i.test(allSaid(p)) && /status|delayed/i.test(allSaid(p)) && p.selects + p.checkboxes + p.radios + p.buttons >= 3),
      check("rank", "A way to rank by days late or by value at stake", (p) => p.sortable >= 1 || (p.selects >= 1 && /sort|rank|order/i.test(allSaid(p)))),
      check("table", "A list of at least ten rows", (p) => p.tables >= 1 && p.tableRows >= 11),
      check("paging", "Paging", (p) => p.paging),
      check("detail", "Choosing a line opens its details", (p) => p.rowOpens === true),
      check("status-words", "Both statuses are written in words (Delayed and At risk)", (p) => /\bdelayed\b/i.test(p.text) && /\bat risk\b/i.test(p.text)),
      check("biggest-first", "The line with the largest value at stake is first (about $1.21 million)", (p, c) => {
        const top = Math.max(...rowsOf(c, "po_lines").map(valueAtStake));
        return anyForm(top, p.text);
      }),
    ],
    editChecks: [
      check("total", "A value-at-stake figure for the view (about $77.3 million over all 300 lines)", (p, c) => /value at stake/i.test(p.text) && anyForm(rowsOf(c, "po_lines").reduce((n, r) => n + valueAtStake(r), 0), p.text)),
      check("flight-critical", "A 'Flight-critical only' button", (p) => allButtons(p).some((t) => /flight[\s-]critical/i.test(t))),
    ],
  },
  {
    id: "g5",
    set: "holdout2",
    title: "Medium dashboard: parts and work orders at the engine plants",
    source: "parts",
    tables: ["work_blockers", "po_funnel", "stage_delays", "line_delays_monthly"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build a dashboard for the parts planners at our engine plants, with two controls: an engine program choice (all programs, or one) that drives the delay charts, and a plant choice that drives the work-order figures. Headline figures: work orders on hold, parts that are blocking a work order, order lines running late, and total days of delay. Then four charts: a funnel of purchase orders from created to received; the average days late at each stage from supplier production to installed, in the order the parts travel; a heat view of days of delay by month (2025 and 2026) and engine program; and days of delay per month with a line at our limit of 900 days. Anything that shows a status must say it in words, such as 'On hold', and not only in a colour.",
    edit: () => "Add a table of the plants, worst first: for each plant the work orders on hold and the number of parts blocking them.",
    buildChecks: [
      check("figures", "At least four headline figures", (p) => p.bigNumbers >= 4),
      check("program-control", "A program choice offering at least four engine programs", (p) => count(PROGRAM_WORDS, allSaid(p)) >= 4 && p.selects + p.radios + p.buttons >= 1),
      check("plant-control", "A plant choice offering at least three plants", (p, c) => {
        const plants = [...new Set(rowsOf(c, "work_blockers").map((r) => town(String(r.plant))))];
        return count(plants, allSaid(p)) >= 3 && p.selects + p.radios + p.buttons >= 2;
      }),
      check("charts", "At least three charts (funnel, stages, heat view, monthly)", (p) => p.charts >= 3),
      check("funnel", "The funnel stages are named (created, confirmed, shipped, received)", (p) => count(["created", "confirmed", "shipped", "received"], allSaid(p)) >= 4),
      check("stages", "At least five of the part stages are named", (p) => count(STAGE_WORDS, allSaid(p)) >= 5),
      check("on-hold", "The number of work orders on hold (121) is shown", (p, c) => whole(new Set(rowsOf(c, "work_blockers").filter((r) => String(r.wo_status) === "On hold").map((r) => String(r.wo_id))).size).test(p.text)),
      // "Parts that are blocking a work order" reads two ways: each blocking need (124) or each distinct part (43). Either is right.
      check("blocking", "The number of blocking parts is shown (124 needs, or 43 distinct parts)", (p, c) => whole(blockers(c).length).test(p.text) || whole(new Set(blockers(c).map((r) => String(r.part_number))).size).test(p.text)),
      check("late-lines", "The number of lines running late (852) is shown", (p, c) => whole(sum(rowsOf(c, "line_delays_monthly"), "delayed_lines")).test(p.text)),
      check("days", "The total days of delay (21,400) is shown", (p, c) => anyForm(sum(rowsOf(c, "line_delays_monthly"), "delay_days"), allSaid(p))),
      check("limit", "The monthly limit of 900 is shown as a limit", (p) => /limit/i.test(allSaid(p)) && /(?<![\d.,])900(?![\d])/.test(allSaid(p))),
      check("status-words", "A status is written in words ('On hold')", (p) => /on hold/i.test(p.text)),
    ],
    editChecks: [
      more("table", "One more table than before", (p) => p.tables),
      check("plants", "At least five of the six plants are named", (p, c) => count([...new Set(rowsOf(c, "work_blockers").map((r) => town(String(r.plant))))], p.text) >= 5),
      check("counts", "At least four plants show their count of work orders on hold", (p, c) => holdPlants(c).filter((x) => whole(x.onHold).test(p.text)).length >= 4),
      check("worst", "The worst plant (Lafayette, with 36 on hold) is named with its count", (p, c) => {
        const worst = holdPlants(c)[0]!;
        return new RegExp(escape(town(worst.plant)), "i").test(p.text) && whole(worst.onHold).test(p.text);
      }),
    ],
  },
  {
    id: "g6",
    set: "holdout2",
    title: "Very complex dashboard: supplier risk control room",
    source: "parts",
    tables: ["line_facts", "work_blockers", "suppliers", "parts"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build a supplier risk control room for our head of procurement, with four tabs: Overview, Suppliers, Parts and Work orders. Overview: headline figures (order lines, lines running late, days of delay, order value), a flow diagram from the supplier's country through the cause of delay to the line's status, and days of delay by engine program stacked by cause. Suppliers: a ranking of suppliers by days of delay, showing each one's risk tier and whether it is a single source, in words; any supplier that averages more than 25 days late per line is marked 'Over the 25-day limit'; plus a pivot of suppliers by cause with totals. Parts: drill down from engine program to part family to the individual parts and their suppliers. Work orders: the work orders waiting for parts, with the part, the plant, the needed-by date and a status in words. Clicking a country, a risk tier, a cause or a program anywhere should filter every tab, with the active filters shown and a way to clear them.",
    edit: () => "Add a fifth tab called Lead times: for each supplier, its average lead time in days against the average standard lead time of the parts it supplies, ranked by how much longer it runs, with 'Slower than standard' or 'Within standard' in words, and let a click on a supplier filter the other tabs.",
    buildChecks: [
      check("tabs", "Four tabs named Overview, Suppliers, Parts and Work orders", (p) => p.tabs >= 4 && /overview/i.test(p.tabTexts.join(" ")) && /supplier/i.test(p.tabTexts.join(" ")) && /parts/i.test(p.tabTexts.join(" ")) && /work order/i.test(p.tabTexts.join(" "))),
      check("figures", "Headline figures", (p) => p.bigNumbers >= 4),
      check("lines", "The total number of order lines (888) is shown", (p, c) => whole(sum(rowsOf(c, "line_facts"), "lines")).test(textAcrossTabs(p))),
      check("days", "The total days of delay (21,400) is shown", (p, c) => anyForm(sum(rowsOf(c, "line_facts"), "delay_days"), textAcrossTabs(p))),
      check("charts", "At least two charts over all tabs (the brief names two: the flow diagram from country through cause to status, and the stacked bars by cause), the flow showing a country and a status", (p, c) => {
        const said = `${textAcrossTabs(p)}\n${p.chartText ?? ""}`;
        const countries = [...new Set(rowsOf(c, "line_facts").map((r) => String(r.country)))];
        return Math.max(p.charts, p.chartsAcrossTabs ?? 0) >= 2 && count(countries, said) >= 1 && /\b(delayed|at risk)\b/i.test(said);
      }),
      check("table", "A table with several rows on some tab (the ranking, the pivot or the work orders)", (p) => Math.max(p.tableRows, p.tableRowsAcrossTabs ?? 0) >= 5),
      check("causes", "At least four causes are named", (p) => count(CAUSE_WORDS, textAcrossTabs(p)) >= 4),
      check("suppliers", "At least five suppliers are named", (p, c) => count(suppliersWithLines(c), textAcrossTabs(p)) >= 5),
      check("tier-words", "Risk tier and single source are said in words", (p) => /risk tier/i.test(textAcrossTabs(p)) && /single[\s-]source/i.test(textAcrossTabs(p))),
      check("limit", "The 25-day limit is applied in words ('Over the 25-day limit')", (p) => /\bover\b[^\n]{0,20}25[\s-]day/i.test(textAcrossTabs(p)) && /limit/i.test(textAcrossTabs(p))),
      check("pivot", "A pivot with totals", (p) => /total/i.test(textAcrossTabs(p))),
      check("drill", "The drill levels (engine program, part family, part) are named", (p) => /program/i.test(textAcrossTabs(p)) && /famil/i.test(textAcrossTabs(p)) && /part/i.test(textAcrossTabs(p))),
      check("work-orders", "Work orders are shown with a needed-by date and the words on hold", (p) => /work order/i.test(textAcrossTabs(p)) && /needed/i.test(textAcrossTabs(p)) && /on hold/i.test(textAcrossTabs(p))),
      check("controls", "Controls to filter by country, risk tier, cause or program, and a way to clear them", (p) => p.selects + p.checkboxes + p.radios + p.buttons >= 4 && /clear|reset/i.test(`${allSaid(p)} ${textAcrossTabs(p)} ${(p.buttonsWhenFiltered ?? []).join(" ")}`)),
    ],
    editChecks: [
      more("tab", "One more tab than before", (p) => p.tabs),
      check("lead-tab", "A Lead times tab", (p) => p.tabTexts.some((t) => /lead/i.test(t))),
      check("words", "'Slower than standard' and 'Within standard' are both said", (p) => /slower than standard/i.test(textAcrossTabs(p)) && /within standard/i.test(textAcrossTabs(p))),
      check("lead-values", "At least five suppliers show their average lead time", (p, c) => rowsOf(c, "suppliers").filter((r) => num(r.parts) > 0 && whole(num(r.lead_time_days_avg)).test(textAcrossTabs(p))).length >= 5),
    ],
  },
];
