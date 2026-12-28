import { type CheckContext, type EvalDef, allButtons, fieldsShown, allSaid, figureWithUnit, check, hasCommentary, mentions, more, rowsOf } from "./evalkit.ts";
import type { Probe } from "./probe.ts";

/**
 * The holdout set: six evals written fresh, with different wording and different needs, over a different database (a
 * retail bank's `customer_intelligence`). It is for one use: to test whether improvements made against the main six
 * hold up on work they were not made for. Each eval is a build and one edit; the checks come from the briefs.
 * Customers appear only as an internal number; no name, address, phone, email or account number is ever pulled.
 */

const num = (v: unknown) => Number(v ?? 0);
/** A whole number as a page might write it: 1234 or 1,234. */
const whole = (n: number) => new RegExp(`(?<![\\d.,])(${Math.round(n)}|${Math.round(n).toLocaleString("en-US")})(?![\\d])`);
/** A figure with up to two decimals, as written plainly or with a dollar sign and thousands separators. */
const dollars = (n: number) => {
  const two = n.toFixed(2);
  const trimmed = String(Number(two));
  const withCommas = Number(two).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const forms = new Set([two, trimmed, withCommas, Number(two).toLocaleString("en-US", { minimumFractionDigits: 2 })]);
  return new RegExp(`(?<![\\d.,])(${[...forms].map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\d])`);
};
/** A percentage rate as 0.4% or 0.40%. */
const rate = (n: number) => figureWithUnit(`${String(n).replace(".", "\\.")}0?`, "%");
/** A figure as a page may abbreviate it: $102.9K, $1.2M, $115.3 million (a figure rounded to one or two places, or to the unit). */
export const compact = (n: number) => {
  const forms: string[] = [];
  for (const [div, unit] of [[1e3, "K|thousand"], [1e6, "M|mn|million"], [1e9, "B|bn|billion"]] as const) {
    if (Math.abs(n) < div * 0.95) continue;
    for (const places of [0, 1, 2]) forms.push(`${(n / div).toFixed(places)}\\s?(?:${unit})`);
  }
  return new RegExp(`(?<![\\d.,])(${forms.join("|") || "$^"})\\b`, "i");
};
/** Three steps shown: the word "step" three times, three third-level headings, or three numbered items in order (1. 2. 3., or the numerals 1 2 3 each alone on a line above the step's words, as a numbered badge draws them). */
/** The numerals 1, 2 and 3 each alone on a line with words on the next line, close together (a numbered badge beside a step). */
export const numberBadges = (text: string) => /(^|\n)\s*1\s*\n\s*[A-Za-z][^\n]*\n[\s\S]{0,400}?\n\s*2\s*\n\s*[A-Za-z][^\n]*\n[\s\S]{0,400}?\n\s*3\s*\n\s*[A-Za-z]/.test(text);
export const threeSteps = (p: Probe) => (p.text.match(/\bsteps?\b/gi) ?? []).length >= 3 || p.headings.h3 >= 3 || numberBadges(p.text) || /(^|\n)\s*1[.)]\s?\S[\s\S]*?\n\s*2[.)]\s?\S[\s\S]*?\n\s*3[.)]\s?\S/.test(p.text);
/** A funnel drawn as text and bars (no canvas or svg to count): its four stage names are in the page's own text. One drawn on a canvas has them only in `chartText`. */
const funnelInText = (p: Probe) => funnelStages(p.text);
/** The four stages after "all customers", by the brief's words or the data's own (`offer_funnel` calls the third "Received" and cuts "Researched" and "Worth suggesting" to nine letters). */
export const funnelStages = (text: string) => /eligible/i.test(text) && /offer|receiv/i.test(text) && /research/i.test(text) && /suggest|worth sug/i.test(text);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2028-04-12" as 12 Apr, Apr 12, April 12, 12 April, 2028-04-12. */
const dayForms = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const long = MONTHS[m - 1]!;
  const short = long.slice(0, 3);
  return new RegExp(`${iso}|\\b${d}\\s+(${long}|${short}\\.?)|(${long}|${short}\\.?)\\s+${d}\\b|\\b0?${m}/0?${d}/(${y}|${String(y).slice(2)})`, "i");
};
const textAcrossTabs = (p: Probe) => `${allSaid(p)}\n${p.textAcrossTabs ?? ""}`;
const count = (items: string[], text: string) => items.filter((i) => new RegExp(i.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(text)).length;

const complaintMonths = (c: CheckContext) => [...new Set(rowsOf(c, "complaints_monthly").map((r) => String(r.month)))].sort();

export const HOLDOUT_EVALS: EvalDef[] = [
  {
    id: "h1",
    set: "holdout",
    title: "Simple report: quarterly service quality",
    source: "bank",
    tables: ["complaints_monthly", "contacts_monthly"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Write the quarterly service-quality report for our head of customer care. At the top, headline figures for the latest three months in the data set against the three months before them: complaints received, customer contacts, and the share of contacts that were resolved. Then a chart of complaints per month, split by topic, over the whole period; a table of contacts by channel that shows how many were resolved, not resolved and not answered; and a short written read-out of what changed and what to watch.",
    edit: () => "Add a status breakdown for complaints: for the latest three months, how many were resolved and how many are still open, and call out the open ones in the read-out.",
    buildChecks: [
      check("figures", "At least three headline figures", (p) => p.bigNumbers >= 3),
      check("against", "The latest three months are set against the three before (a comparison and a change)", (p) => /(vs\.?|versus|compared|previous|prior|before|earlier)/i.test(p.text) && /[+\-−▲▼↑↓]\s?\d|\d\s?%|\b(up|down)\b/i.test(p.text)),
      check("period", "The latest three months are named (February to April 2028)", (p) => /(Feb(ruary)?\.?|2028-02)[^\n]{0,40}(Apr(il)?\.?|2028-04)/i.test(allSaid(p))),
      check("chart", "A chart of complaints over time", (p) => p.charts >= 1),
      check("topics", "At least two complaint topics are named (fee, payment, interest)", (p) => count(["fee", "payment", "interest"], allSaid(p)) >= 2),
      check("channels", "A table of contacts by channel naming at least four channels", (p) => p.tables >= 1 && count(["mobile app", "online banking", "phone", "back office", "branch", "chat", "ivr"], p.text) >= 4),
      check("statuses", "Resolved, not resolved and not answered are all shown", (p) => /not resolved/i.test(p.text) && /not answered/i.test(p.text) && /\bresolved\b/i.test(p.text.replace(/not resolved/gi, ""))),
      check("readout", "A written read-out", (p) => hasCommentary(p.text)),
    ],
    editChecks: [
      check("open", "The number of open complaints in the latest three months is shown, with the word open", (p, c) => {
        const months = complaintMonths(c).slice(-3);
        const rows = rowsOf(c, "complaints_monthly").filter((r) => months.includes(String(r.month)));
        const open = rows.reduce((n, r) => n + num(r.complaints) - num(r.resolved), 0);
        return /\bopen\b/i.test(p.text) && whole(open).test(p.text);
      }),
      check("resolved", "The resolved count for those months is shown", (p, c) => {
        const months = complaintMonths(c).slice(-3);
        const resolved = rowsOf(c, "complaints_monthly").filter((r) => months.includes(String(r.month))).reduce((n, r) => n + num(r.resolved), 0);
        return whole(resolved).test(p.text);
      }),
      check("kept", "Still has the chart and the channel table", (p) => p.charts >= 1 && p.tables >= 1),
    ],
  },
  {
    id: "h2",
    set: "holdout",
    title: "Form: charge-reversal request in three steps",
    source: "bank",
    tables: ["products", "issue_types", "contact_channels"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build a charge-reversal request form for a contact-centre agent to fill in while a customer is on the line. Step 1: the customer's ID (digits only), the product the problem is on, and the channel the customer contacted us through. Step 2: what the problem is. If it is an unexpected fee, ask for the fee amount and the date it was charged; if it is a card dispute or a fraud report, ask for the transaction date, the amount, and whether the customer still has the card; for any other problem, ask only for a short description. Step 3: a review step that shows every answer, says how many cases of that type we have handled before, and has a confirm button that only works once the agent has ticked that they verified the customer's identity. Check that required fields are filled, that the customer ID is digits only, and that any amount is above zero. The product, channel and problem choices must come from the data.",
    edit: () => "Add an optional preferred callback window (morning, afternoon or evening) that appears only when the channel is phone, and show it on the review step.",
    buildChecks: [
      check("fields", "At least three fields on the first step (ID, product, channel)", (p) => fieldsShown(p) >= 3),
      check("products", "At least four of the bank's products are offered", (p, c) => rowsOf(c, "products").filter((r) => mentions(p, new RegExp(String(r.product), "i"))).length >= 4),
      check("channels", "At least three of the contact channels are offered", (p, c) => rowsOf(c, "contact_channels").filter((r) => mentions(p, new RegExp(String(r.channel), "i"))).length >= 3),
      check("issues", "At least four kinds of problem are offered", (p) => count(["fee", "payment problem", "interest", "card dispute", "fraud"], allSaid(p)) >= 4),
      check("steps", "The form moves on to a further step", (p) => (p.steps?.length ?? 0) >= 1),
      check("details", "Asks for an amount and a date", (p) => /amount/i.test(allSaid(p)) && /date/i.test(allSaid(p))),
      check("review", "Has a review step", (p) => /review/i.test(`${allSaid(p)} ${p.tabTexts.join(" ")}`)),
      check("history", "Shows how many cases of a type were handled before", (p, c) => rowsOf(c, "issue_types").some((r) => whole(num(r.cases)).test(allSaid(p)))),
      check("verify", "Asks the agent to verify the customer's identity", (p) => /verif/i.test(allSaid(p))),
      check("required", "Required fields are marked", (p) => p.requiredInputs >= 2 || /\*|required/i.test(allSaid(p))),
      check("confirm", "Has a confirm or submit button, on any step", (p) => allButtons(p).some((t) => /confirm|submit|send|reverse|request/i.test(t))),
    ],
    editChecks: [check("callback", "A callback window is offered", (p) => /call\s?back/i.test(allSaid(p))), check("kept", "Still has the form fields", (p) => fieldsShown(p) >= 3)],
  },
  {
    id: "h3",
    set: "holdout",
    title: "Landing page: savings and money market accounts",
    source: "bank",
    tables: ["account_terms", "bank_facts"],
    catalog: "site",
    live: false,
    later: [],
    build:
      "Write a landing page for our savings and money market accounts, aimed at people who bank somewhere else and have never been our customers. Open with a hero and a call to action. Then compare the two accounts side by side using the real rate and the real monthly fee for each. Add a section on why people trust us, built from real figures about our customers; a short explanation of how to switch in three steps; and a closing call to action. Do not invent rates, fees or figures.",
    edit: () => "Add a 'what would $5,000 earn' example under the comparison: roughly what a $5,000 balance earns in a year in each account at its rate, before fees, with the working shown.",
    buildChecks: [
      check("headline", "A headline", (p) => p.headings.h1 >= 1 || p.headings.h2 >= 1),
      check("accounts", "Both accounts are named", (p) => /savings/i.test(p.text) && /money market/i.test(p.text)),
      check("rates", "Both real rates are shown", (p, c) => {
        const r = (name: string) => num(rowsOf(c, "account_terms").find((x) => String(x.product) === name)?.avg_rate_pct);
        return rate(r("Savings")).test(p.text) && rate(r("Money market")).test(p.text);
      }),
      check("fees", "Both real monthly fees are shown", (p, c) => {
        const f = (name: string) => num(rowsOf(c, "account_terms").find((x) => String(x.product) === name)?.avg_monthly_fee_usd);
        return new RegExp(`\\$\\s?${f("Savings")}(\\.00)?\\b`).test(p.text) && new RegExp(`\\$\\s?${f("Money market")}(\\.00)?\\b`).test(p.text);
      }),
      check("proof", "A real figure about customers (the customer count)", (p, c) => whole(num(rowsOf(c, "bank_facts")[0]?.customers)).test(p.text)),
      check("switch", "Three steps to switch", (p) => threeSteps(p)),
      check("cta", "At least two calls to action", (p) => p.buttons + p.links >= 2),
    ],
    editChecks: [
      check("earnings", "The yearly earnings on $5,000 are shown for both accounts", (p, c) => {
        const r = (name: string) => num(rowsOf(c, "account_terms").find((x) => String(x.product) === name)?.avg_rate_pct);
        return /5,?000/.test(p.text) && dollars((5000 * r("Savings")) / 100).test(p.text) && dollars((5000 * r("Money market")) / 100).test(p.text);
      }),
      check("kept", "Still compares both accounts", (p) => /savings/i.test(p.text) && /money market/i.test(p.text)),
    ],
  },
  {
    id: "h4",
    set: "holdout",
    title: "List page: customers who need attention",
    source: "bank",
    tables: ["customer_review"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build a page for our credit team to review the customers who need attention: a list with the biggest arrears first. They need one search box that looks in both the customer ID and the products a customer holds; filters for customers who are past due and for customers with an open complaint; a way to rank the list by arrears, by deposits or by the amount owed; and paging. Selecting a customer opens a panel with everything we hold on them: tenure, products, deposits, amount owed, complaints, days past due and arrears.",
    edit: () => "Add a \"Total arrears in this view\" figure above the list that follows the search and the filters, and add a column showing each customer's arrears as a share of the amount they owe.",
    buildChecks: [
      check("search", "A search box", (p) => p.searchBoxes >= 1),
      check("search-works", "Typing in the search box changes the rows", (p) => p.searchFilters === true),
      check("filters", "Filters for past due and for open complaints", (p) => /past due/i.test(allSaid(p)) && /complaint/i.test(allSaid(p)) && p.selects + p.checkboxes + p.radios + p.buttons >= 3),
      check("rank", "A way to rank by arrears, deposits or owed", (p) => p.sortable >= 1 || (p.selects >= 1 && /sort|rank|order/i.test(allSaid(p)))),
      check("table", "A list of at least ten rows", (p) => p.tables >= 1 && p.tableRows >= 11),
      check("paging", "Paging", (p) => p.paging),
      check("detail", "Choosing a customer opens their details", (p) => p.rowOpens === true),
      check("biggest-first", "The largest arrears are first", (p, c) => {
        const top = Math.max(...rowsOf(c, "customer_review").map((r) => num(r.arrears_usd)));
        return dollars(top).test(p.text) || whole(top).test(p.text);
      }),
    ],
    editChecks: [
      check("total", "A total arrears figure for the view", (p, c) => {
        const total = rowsOf(c, "customer_review").reduce((n, r) => n + num(r.arrears_usd), 0);
        return /total arrears/i.test(p.text) && (whole(total).test(p.text) || whole(Math.floor(total)).test(p.text) || dollars(total).test(p.text) || compact(total).test(p.text));
      }),
      check("share", "A share-of-owed column", (p) => /%/.test(p.text) && /(share|ratio|% of (the )?(amount |total )?owed|of owed|arrears %)/i.test(p.text)),
    ],
  },
  {
    id: "h5",
    set: "holdout",
    title: "Medium dashboard: card and payments health",
    source: "bank",
    tables: ["card_activity_daily", "offer_funnel", "spend_by_tenure"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build a dashboard of card and payments health with two controls: a date range that drives the activity figures and charts, and a product choice that drives the offers section. Show headline figures for the chosen dates (card purchases, card declines, fees charged and the decline rate, meaning declines as a share of purchases and declines); a daily line chart of events by type; a chart comparing the tenure bands on average three-month spend and decline rate; and a funnel for the chosen product, from all customers to eligible, offered, researched and worth suggesting.",
    edit: () => "Add a daily chart of fees charged, with a note under it saying which day had the most fee events.",
    buildChecks: [
      check("figures", "At least four headline figures", (p) => p.bigNumbers >= 4),
      check("date-control", "A date range control", (p) => /(from|to|start|end|range|last \d+ days|date)/i.test(allSaid(p)) && p.textInputs + p.selects + p.buttons >= 1),
      check("product-control", "A product choice offering credit card, money market and savings", (p) => count(["credit card", "money market", "savings"], allSaid(p)) >= 3),
      check("charts", "At least three charts (daily, tenure, funnel)", (p) => p.charts + (funnelInText(p) ? 1 : 0) >= 3),
      check("event-types", "At least three event types are named", (p) => count(["card purchase", "card declined", "fee charged", "salary deposit", "transfer out", "declin"], allSaid(p)) >= 3),
      check("tenure", "At least two tenure bands are named", (p) => count(["0-2", "2-5", "5-10", "10+"], allSaid(p)) >= 2),
      check("funnel", "The funnel stages are named", (p) => funnelStages(allSaid(p))),
    ],
    editChecks: [
      more("chart", "One more chart than before", (p) => p.charts),
      check("peak", "The day with the most fee events is named", (p, c) => {
        const fees = rowsOf(c, "card_activity_daily").filter((r) => String(r.event_type) === "Fee charged");
        const peak = [...fees].sort((a, b) => num(b.events) - num(a.events) || String(a.day).localeCompare(String(b.day)))[0];
        return !!peak && /fee/i.test(p.text) && dayForms(String(peak.day)).test(p.text);
      }),
    ],
  },
  {
    id: "h6",
    set: "holdout",
    title: "Very complex dashboard: fraud and disputes operations",
    source: "bank",
    tables: ["fraud_monthly", "fraud_cases_top"],
    catalog: "analytics",
    live: false,
    later: [],
    build:
      "Build a fraud and disputes operations dashboard for a risk team, covering May 2027 to April 2028. Use three tabs: Overview, Merchants and Cases. Overview: headline figures (cases, amount at stake, share confirmed as fraud), cases per month by outcome, and a breakdown by case type. Merchants: a ranking of merchant categories by cases and by amount, and a pivot of cases by category (rows) and month (columns). Cases: the 120 largest cases in a table. Choosing a case type, an outcome or a merchant category anywhere should filter every figure, chart and table on every tab, and it should be possible to drill from case type to outcome to merchant category, with a way to step back up.",
    edit: () => "Add a fourth tab called Reimbursement that shows, for the 120 largest cases, how many were reimbursed, refunded or not reimbursed and the amount in each group, and let a click on a group filter the Cases tab.",
    buildChecks: [
      check("tabs", "Three tabs named Overview, Merchants and Cases", (p) => p.tabs >= 3 && /overview/i.test(p.tabTexts.join(" ")) && /merchant/i.test(p.tabTexts.join(" ")) && /cases/i.test(p.tabTexts.join(" "))),
      check("figures", "Headline figures", (p) => p.bigNumbers >= 3),
      check("total", "The total number of cases (15,876) is shown", (p, c) => whole(rowsOf(c, "fraud_monthly").reduce((n, r) => n + num(r.cases), 0)).test(textAcrossTabs(p))),
      check("charts", "At least three charts over all tabs", (p) => Math.max(p.charts, p.chartsAcrossTabs ?? 0) >= 3),
      check("table", "A table with several rows on some tab (the largest cases or the pivot)", (p) => Math.max(p.tableRows, p.tableRowsAcrossTabs ?? 0) >= 5),
      check("outcomes", "At least two outcomes are named (confirmed as fraud, not fraud, dispute)", (p) => count(["confirmed as fraud", "not fraud", "dispute only", "under review"], textAcrossTabs(p)) >= 2),
      check("categories", "At least four merchant categories are named", (p, c) => {
        const cats = [...new Set(rowsOf(c, "fraud_monthly").map((r) => String(r.category)))];
        return count(cats, textAcrossTabs(p)) >= 4;
      }),
      check("drill", "The three drill levels (case type, outcome, merchant category) are named", (p) => /case type|kind/i.test(textAcrossTabs(p)) && /outcome|investigation/i.test(textAcrossTabs(p)) && /merchant|categor/i.test(textAcrossTabs(p))),
      check("controls", "Controls to choose a case type, an outcome or a category", (p) => p.selects + p.checkboxes + p.radios + p.buttons >= 4),
    ],
    editChecks: [
      more("tab", "One more tab than before", (p) => p.tabs),
      check("reimbursement", "A Reimbursement tab", (p) => p.tabTexts.some((t) => /reimburs/i.test(t))),
      check("groups", "Reimbursed, refunded and not reimbursed are named", (p) => /not reimbursed/i.test(textAcrossTabs(p)) && /refunded/i.test(textAcrossTabs(p)) && /\breimbursed\b/i.test(textAcrossTabs(p).replace(/not reimbursed/gi, ""))),
    ],
  },
];

