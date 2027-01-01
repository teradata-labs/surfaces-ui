import { type Check, type LaterEdit, type CheckContext, type EvalDef, fieldCount, fieldsShown, allSaid, allButtons, mentions, money, check, more, fewer, said, count, words, hasCommentary, commentaryAt, rowsOf, latestMonth, monthWords, } from "./evalkit.ts";
import { HOLDOUT_EVALS } from "./holdout.ts";
import { HOLDOUT2_EVALS } from "./holdout2.ts";
import { CHOICE_EVALS } from "./choice.ts";
import { HOLDOUT3_EVALS } from "./holdout3.ts";
import type { Fixtures } from "./fixtures.ts";
import type { Probe } from "./probe.ts";
import { TURNS, type Turn, turnIndex } from "./turns.ts";
/** Everything the page says, on every tab and in its charts: an edit asked for on one tab is not on the tab the page opens at, and a chart drawn on a canvas names its axes only there. */
const everywhere = (p: Probe) => `${allSaid(p)}\n${p.textAcrossTabs ?? ""}\n${p.chartText ?? ""}`;

export * from "./evalkit.ts";

const topItem = (c: CheckContext) => String(rowsOf(c, "top_items")[0]?.item_name ?? "");

/** Edits 2 to 5 of each eval's chain. The words are the same for both sides. Layout edits also rename the page so a check can see them. */
const LATER: Record<string, LaterEdit[]> = {
  e1: [
    { text: () => "Add a second chart under the first showing revenue by member tier for the last six months.", checks: [check("tier-chart", "A second chart that mentions tiers", (p) => p.charts >= 2 && /tier/i.test(p.text))] },
    { text: () => "Change the headline figures to cover the last three months combined instead of the latest month alone, and say so in their labels.", checks: [check("three-months", "Figures labelled as the last three months", (p) => /(last|past)\s+(3|three)\s+months/i.test(p.text))], retires: ["build.month", "edit.compare"] },
    { text: () => "Remove the table of best-selling items and fold its top three items into the commentary instead.", checks: [check("no-table", "No table, and a best seller named in the text", (p, c) => p.tables === 0 && !!topItem(c) && p.text.includes(topItem(c)))], retires: ["build.table", "edit.kept"] },
    { text: () => "Move the commentary to the top of the page, above the figures, and title the page 'Leadership summary'.", checks: [check("leadership", "Titled Leadership summary, commentary near the top", (p) => /leadership summary/i.test(p.text) && commentaryAt(p) < 0.4)] },
  ],
  e2: [
    { text: () => "Add a checkbox asking whether they agree to the program terms, required before they can confirm.", checks: [check("terms", "A terms checkbox", (p) => p.checkboxes >= 1 && /terms/i.test(p.text))] },
    { text: () => "Change the contact options to email, text message, or no contact, and ask for the mobile number only when they choose text message.", checks: [check("no-contact", "A no-contact option is offered", (p) => said(p, /no contact|do not contact|don't contact|none/i))] },
    { text: () => "Remove the favourite menu category question.", checks: [check("no-category", "No favourite category question, tiers still offered", (p) => !/favou?rite/i.test(p.text) && said(p, /gold/i))] },
    { text: () => "Split the form into two steps, 'Your details' first and 'Choose your reward' second, before the review step.", checks: [check("two-steps", "Both step names appear", (p) => said(p, /your details/i) && said(p, /choose your reward/i))] },
  ],
  e3: [
    { text: () => "Add a testimonials section with three short quotes from members, placed after the rewards.", checks: [check("testimonials", "A testimonials section", (p) => /testimonial|members say|what our members/i.test(p.text))] },
    { text: () => "Change the call to action everywhere to say 'Start earning today'.", checks: [check("cta-words", "'Start earning today' appears at least twice", (p) => count(p, /start earning today/i) >= 2)] },
    { text: (f) => `Remove the proof points section and fold the member count (${rowsOf({ fixtures: f }, "program_stats")[0]?.members ?? 200}) into the hero as one line.`, checks: [check("no-proof", "No proof points heading, member count kept", (p, c) => !/proof points/i.test(p.text) && money(Number(rowsOf(c, "program_stats")[0]?.members ?? 200)).test(p.text))] },
    { text: () => "Show the tiers as a three-column comparison instead of separate cards, and shorten the hero headline to six words or fewer.", checks: [check("short-hero", "A headline of at most six words", (p) => p.title.length > 0 && words(p.title) <= 6)] },
  ],
  e4: [
    { text: () => "Add a minimum points filter: a box where I type a number and the list narrows to members with at least that many points.", checks: [check("min-points", "A minimum points control", (p) => said(p, /minimum|min\.? points|at least/i) && p.textInputs >= 2)] },
    { text: () => "Change the default order to most lifetime points first, and show lifetime points beside the balance.", checks: [check("lifetime", "Lifetime points shown", (p) => /lifetime/i.test(p.text))] },
    { text: () => "Remove the paging and show all members in one scrolling list, and merge first and last name into one Name column.", checks: [check("no-paging", "No paging", (p) => !p.paging)], retires: ["build.paging"] },
    { text: () => "Show the detail as a drawer on the right instead of a panel below, move the filters into a bar above the table, and title the page 'Member directory'.", checks: [check("directory", "Titled Member directory, a row still opens its detail", (p) => /member directory/i.test(p.text) && p.rowOpens === true)] },
  ],
  e5: [
    { text: () => "Add a headline figure for total points earned.", checks: [check("points", "A points earned figure", (p) => /points earned|total points/i.test(p.text) && p.bigNumbers >= 4)] },
    { text: () => "Change the date range so it starts on the last 12 months of data by default.", checks: [check("twelve", "The 12-month range is named", (p) => /12 months|twelve months|last year|past year/i.test(p.text))] },
    { text: () => "Merge the sales-by-tier chart into the sales-over-time chart as stacked series by tier, so there is one chart fewer.", checks: [fewer("fewer", "One chart fewer than before", (p) => p.charts)] },
    { text: () => "Move the filter bar to a column on the left, with the figures and charts on the right, and title the page 'Loyalty dashboard'.", checks: [check("titled", "Titled Loyalty dashboard, filters and charts still there", (p) => /loyalty dashboard/i.test(p.text) && p.charts >= 3 && p.selects + p.checkboxes + p.radios + p.textInputs >= 2)] },
  ],
  e6: [
    { text: () => "Add a heat map of call drop rate by cell and day of the week on the Performance tab.", checks: [check("heatmap", "A heat map or day-of-week view", (p) => /heat\s?map|day of (the )?week/i.test(everywhere(p)))] },
    { text: () => "Change the threshold for a poor call drop rate from 2% to 1.5% and flag cells above it in red.", checks: [check("threshold", "The 1.5% threshold is stated", (p) => /1\.5\s?%/.test(everywhere(p)))] },
    { text: () => "Merge the Overview and Performance tabs into one tab called Network.", checks: [check("network-tab", "A Network tab and no Performance tab", (p) => p.tabTexts.some((t) => /network/i.test(t)) && !p.tabTexts.some((t) => /performance/i.test(t)))] },
    { text: () => "Put the region filter and the cell drilldown in a sidebar on the left that stays visible on every tab, and title the page 'Network operations'.", checks: [check("sidebar", "Titled Network operations, tabs kept", (p) => /network operations/i.test(p.text) && p.tabs >= 3)] },
  ],
};

export const EVALS: EvalDef[] = [
  {
    id: "e1",
    later: LATER.e1!,
    title: "Simple report: monthly summary",
    source: "loyalty",
    tables: ["purchases_monthly", "top_items"],
    catalog: "analytics",
    live: false,
    build: "Make a one-page monthly summary of our coffee-shop loyalty program for the leadership team: headline figures for the latest month, one chart showing the trend over time, a short table of the best-selling items, and a few sentences of written commentary on what the numbers say.",
    edit: () => "Add a comparison to the previous month: show how each headline figure changed against the month before, and mention the biggest change in the commentary.",
    buildChecks: [
      check("kpis", "At least three headline figures", (p) => p.bigNumbers >= 3),
      check("chart", "A trend chart", (p) => p.charts >= 1),
      check("table", "A table of at least five best-selling items", (p) => p.tables >= 1 && p.tableRows >= 6),
      check("commentary", "Written commentary of at least 200 characters, in one paragraph or several in a row", (p) => hasCommentary(p.text)),
      check("month", "Names the latest month", (p, c) => monthWords(latestMonth(c)).test(p.text)),
    ],
    editChecks: [
      check("compare", "Shows a change against the previous month", (p) => /(vs\.?|versus|compared|previous month|prior month|last month|prev\.?)/i.test(p.text) && /[+\-−▲▼↑↓]\s?\d|\d\s?%/.test(p.text)),
      check("kept", "Still has the chart and the table", (p) => p.charts >= 1 && p.tables >= 1),
    ],
  },
  {
    id: "e2",
    later: LATER.e2!,
    title: "Form: member enrollment with review step",
    source: "loyalty",
    tables: ["tiers", "rewards", "menu_items"],
    catalog: "analytics",
    live: false,
    build: "Build a member enrollment form for the loyalty program. Ask for first and last name, email, the tier they want to start in, their favourite menu category, and how they want to be contacted. If they choose text message, ask for a mobile number; if they choose email, nothing more. Check that the required fields are filled and the email looks right. Then add a review step where they look over their answers and pick a starting reward to redeem (shown with its points cost) before confirming. The tier, category and reward choices must come from the data.",
    edit: () => "Add an optional birthday field (month and day only) to the form, and show it in the review step.",
    buildChecks: [
      check("inputs", "At least four fields", (p) => Math.max(fieldsShown(p), fieldCount(p)) >= 4),
      check("tiers", "Tier choices Bronze, Silver and Gold are offered", (p) => mentions(p, /bronze/i) && mentions(p, /silver/i) && mentions(p, /gold/i)),
      check("rewards", "Reward choices with points costs are offered", (p, c) => rowsOf(c, "rewards").filter((r) => mentions(p, new RegExp(String(r.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"))).length >= 3),
      check("required", "Required fields are marked", (p) => p.requiredInputs >= 2 || /\*|required/i.test(allSaid(p))),
      check("review", "Has a review step", (p) => /review/i.test(`${allSaid(p)} ${p.tabTexts.join(" ")}`)),
      check("confirm", "Has a confirm or submit button, on any step", (p) => allButtons(p).some((t) => /confirm|submit|enrol|enroll|join|sign up|finish|complete|send/i.test(t))),
    ],
    editChecks: [check("birthday", "Has a birthday field", (p) => /birth/i.test(`${p.text} ${p.optionTexts.join(" ")}`)), check("kept", "Still has the form fields", (p) => fieldsShown(p) >= 4)],
  },
  {
    id: "e3",
    later: LATER.e3!,
    title: "Marketing landing page",
    source: "loyalty",
    tables: ["tiers", "rewards", "program_stats"],
    catalog: "site",
    live: false,
    build: "Write a marketing landing page for our coffee-shop loyalty program, aimed at people who have not joined yet. It needs a hero with a headline and a call to action, the tier benefits with the real points thresholds and earning rates, the rewards they can redeem, a few proof points from the program, and a closing call to action.",
    edit: () => "Add a frequently asked questions section with at least four questions about how points and tiers work, placed before the closing call to action.",
    buildChecks: [
      check("h1", "A headline", (p) => p.headings.h1 >= 1 || p.headings.h2 >= 1),
      check("tiers", "All three tiers with their thresholds", (p, c) => rowsOf(c, "tiers").every((r) => mentions(p, new RegExp(String(r.name), "i")) && money(Number(r.points_threshold)).test(p.text))),
      check("rates", "The earning rates (1.5x and 2x)", (p) => /1\.5\s?(x|×|times)|50\s?(%|percent)/i.test(p.text) && /\b2\s?(x|×|times)|double/i.test(p.text)),
      check("rewards", "At least five rewards named", (p, c) => rowsOf(c, "rewards").filter((r) => mentions(p, new RegExp(String(r.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"))).length >= 5),
      check("proof", "Real proof points (member count)", (p, c) => money(Number(rowsOf(c, "program_stats")[0]?.members ?? 200)).test(p.text)),
      check("cta", "At least two calls to action", (p) => p.buttons + p.links >= 2),
    ],
    editChecks: [
      check("faq", "A frequently asked questions section (headed FAQ, frequently asked questions, or questions)", (p) => /frequently asked|faq|\bquestions\b/i.test(p.text)),
      check("questions", "At least four questions", (p) => (p.text.match(/\?/g) ?? []).length >= 4),
    ],
  },
  {
    id: "e4",
    later: LATER.e4!,
    title: "List page: members",
    source: "loyalty",
    tables: ["members"],
    catalog: "analytics",
    live: false,
    build: "Build a page that lists our loyalty members. I want to search by name, filter by tier, sort by points balance, page through the rows, and open a detail drawer or panel with everything we know about a member when I choose one.",
    edit: (f) => {
      const last = (f.members?.rows ?? []).map((r) => String(r.last_activity_date ?? "")).sort().at(-1) ?? "2026-04-30";
      return `Add a "Last activity" column to the list, and a filter for members who have not been active in the last 90 days (treat ${last} as today).`;
    },
    buildChecks: [
      check("search", "A search box", (p) => p.searchBoxes >= 1),
      check("tier", "A tier filter (a control that offers the tiers)", (p) => (p.selects + p.radios + p.checkboxes + p.buttons >= 2) && mentions(p, /bronze/i) && mentions(p, /gold/i)),
      check("table", "A table with at least ten rows", (p) => p.tables >= 1 && p.tableRows >= 11),
      check("sort", "Sortable columns", (p) => p.sortable >= 1),
      check("paging", "Paging", (p) => p.paging),
      check("detail", "Choosing a row opens its details", (p) => p.rowOpens === true),
      check("search-works", "Typing in the search box changes the rows", (p) => p.searchFilters === true),
    ],
    editChecks: [
      check("column", "A Last activity column", (p) => /last activity|last active/i.test(p.text)),
      check("filter", "A control for members inactive for 90 days", (p) => /90|inactive|not active/i.test(`${p.text} ${p.optionTexts.join(" ")} ${p.buttonTexts.join(" ")}`)),
    ],
  },
  {
    id: "e5",
    later: LATER.e5!,
    title: "Medium dashboard: loyalty program",
    source: "loyalty",
    tables: ["sales_monthly", "signups_monthly"],
    catalog: "analytics",
    live: true,
    build: "Build a dashboard for the loyalty program: a row of headline figures, three or four charts (sales over time, sales by menu category, sales by tier, and new members over time), and one filter bar (tier, menu category and a date range) that drives every figure and chart on the page.",
    edit: () => "Add a chart of the average spend per purchase over time.",
    buildChecks: [
      check("kpis", "At least three headline figures", (p) => p.bigNumbers >= 3),
      check("charts", "At least three charts", (p) => p.charts >= 3),
      check("filters", "At least two filter controls", (p) => p.selects + p.checkboxes + p.radios + p.textInputs >= 2),
      check("tiers", "The tier choices are offered", (p) => mentions(p, /bronze/i) && mentions(p, /gold/i)),
    ],
    editChecks: [more("chart", "One more chart than before", (p) => p.charts), check("avg", "Mentions average spend", (p) => /average|avg/i.test(everywhere(p)) && /spend|purchase/i.test(everywhere(p)))],
  },
  {
    id: "e6",
    later: LATER.e6!,
    title: "Very complex dashboard: telco network operations",
    source: "telco",
    tables: ["cells", "kpi_daily", "events_summary", "top_events"],
    catalog: "analytics",
    live: true,
    build: "Build a network operations dashboard for our mobile network. Use tabs (an overview, performance, and events). Everything should cross-filter: choosing a region, a technology or a cell narrows every figure, chart and table. Let me drill down from region to cell to that cell's events. Include a pivot of one KPI by cell and by week, time series of the main KPIs, and breakdowns of events by type and severity.",
    edit: () => "Add a fourth tab called Reliability that ranks cells by call drop rate and shows each cell's trend, with a way to drill from a cell into its events.",
    buildChecks: [
      check("tabs", "At least three tabs", (p) => p.tabs >= 3),
      check("charts", "At least three charts (over all tabs of a tabbed page)", (p) => Math.max(p.charts, p.chartsAcrossTabs ?? 0) >= 3),
      check("table", "A table or pivot with several rows (on any tab)", (p) => Math.max(p.tableRows, p.tableRowsAcrossTabs ?? 0) >= 4),
      check("regions", "Regions are shown (Urban metro and Suburban)", (p) => /urban/i.test(p.text) && /suburban/i.test(p.text)),
      check("cells", "Cells are named", (p) => /CELL_R\d_\d{3}/.test(p.text)),
      check("filters", "Filter controls (region, technology or cell)", (p) => p.selects + p.checkboxes + p.radios + p.buttons >= 3),
    ],
    editChecks: [more("tab", "One more tab than before", (p) => p.tabs), check("reliability", "A Reliability tab", (p) => p.tabTexts.some((t) => /reliab/i.test(t)) || /reliability/i.test(p.text))],
  },
];

/** The evals of a set: the original six (`main`), the holdout six (`holdout`), the second holdout six (`holdout2`) or the third holdout three (`holdout3`), or the choice set (`choice`: which component, and which catalog). */
export const evalsOf = (set: "main" | "holdout" | "holdout2" | "holdout3" | "choice"): EvalDef[] => (set === "choice" ? CHOICE_EVALS : set === "holdout3" ? HOLDOUT3_EVALS : set === "holdout2" ? HOLDOUT2_EVALS : set === "holdout" ? HOLDOUT_EVALS : EVALS);

export const evalById = (id: string): EvalDef => {
  const found = [...EVALS, ...HOLDOUT_EVALS, ...HOLDOUT2_EVALS, ...HOLDOUT3_EVALS, ...CHOICE_EVALS].find((e) => e.id === id);
  if (!found) throw new Error(`No eval ${id}. They are ${[...EVALS, ...HOLDOUT_EVALS, ...HOLDOUT2_EVALS, ...HOLDOUT3_EVALS, ...CHOICE_EVALS].map((e) => e.id).join(", ")}.`);
  return found;
};

/** Which probes a page is given besides the screenshot: a list page is clicked and searched, a form is stepped through. */
export const wantsProbes = (def: EvalDef): { tryInteractions: boolean; tryFilter: boolean; stepThrough: boolean; decide?: boolean } => ({ ...(def.id === "k1" ? { decide: true } : {}), tryInteractions: def.id === "e4" || def.id === "h4" || def.id === "g4", tryFilter: ["e4", "e5", "e6", "h4", "h5", "h6", "g4", "g5", "g6"].includes(def.id), stepThrough: def.id === "e2" || def.id === "h2" || def.id === "g2" });

/**
 * Choices of an eval's own data that lead somewhere, for the probe that steps through its form: on the expedite form (g2) the
 * suppliers that have parts, in the data's order. A supplier with no parts opens an empty list of parts, so no page is driven to one.
 */
export const preferredChoices = (def: EvalDef, fixtures: Fixtures): string[] => {
  if (def.id !== "g2") return [];
  const withParts = new Set((fixtures.parts?.rows ?? []).map((r) => String(r.supplier_name)));
  return (fixtures.suppliers?.rows ?? []).map((r) => String(r.supplier_name)).filter((name) => withParts.has(name));
};

/** Runs the checks of a turn. */
export function runChecks(checks: Check[], probe: Probe, ctx: CheckContext): { id: string; label: string; pass: boolean }[] {
  return checks.map((c) => {
    let pass = false;
    try {
      pass = c.test(probe, ctx);
    } catch {
      pass = false;
    }
    return { id: c.id, label: c.label, pass };
  });
}


/** The checks that belong to a step: the build's, the first edit's, or one of the later edits'. */
export function stepChecks(def: EvalDef, turn: Turn): Check[] {
  const at = turnIndex(turn);
  return at === 0 ? def.buildChecks : at === 1 ? def.editChecks : def.later[at - 2]?.checks ?? [];
}

/** The text that asked for a step: the build brief, the first edit, or a later edit. */
export function stepRequest(def: EvalDef, turn: Turn, fixtures: Fixtures): string {
  const at = turnIndex(turn);
  return at === 0 ? def.build : at === 1 ? def.edit(fixtures) : def.later[at - 2]!.text(fixtures);
}

export interface StepResult {
  turn: Turn;
  checks: { id: string; pass: boolean }[];
}

/**
 * Checks that passed at an earlier step and fail on this step's page. A check that compares with the page before is
 * never counted (it says nothing about a later page), and neither is one that a step in between, or this one,
 * retired because it asked for that thing to go. Returns the keys, as `turn.id`.
 */
export function regressions(def: EvalDef, turn: Turn, probe: Probe, ctx: CheckContext, history: StepResult[]): { count: number; ids: string[] } {
  const now = turnIndex(turn);
  const retired = new Set<string>();
  for (let t = 2; t <= now; t++) for (const key of def.later[t - 2]?.retires ?? []) retired.add(key);
  const ids: string[] = [];
  for (const step of history) {
    if (turnIndex(step.turn) >= now) continue;
    for (const check of stepChecks(def, step.turn)) {
      const key = `${step.turn}.${check.id}`;
      if (check.relative || retired.has(key)) continue;
      if (!step.checks.find((c) => c.id === check.id)?.pass) continue;
      const [now1] = runChecks([check], probe, { fixtures: ctx.fixtures });
      if (!now1!.pass) ids.push(key);
    }
  }
  return { count: ids.length, ids };
}
export { TURNS };
