import type { CHOICE_TABLES } from "./choice-tables.ts";
import { type Check, type Choice, type EvalDef, allSaid, check, choiceChecks } from "./evalkit.ts";
import type { Probe } from "./probe.ts";

/**
 * The choice set: briefs that put an agent at a choice the catalog's guidance is about, scored on what it chose.
 *
 * The other sets ask whether a page has what was asked for. None of their briefs turns on which of two similar
 * components is right, so they cannot say whether "use X for this, Y otherwise" in a description changes anything.
 * These do, in two kinds:
 *
 * - `c1` to `c10`, the analytics catalog: each describes a need and never names a component. One component answers it
 *   (`choice.want`), and for most a neighbour answers a different need and must stay off the page (`choice.not`).
 *   Several come in pairs, one each way (`c1` and `c2`, `c4` and `c5`, `c6` and `c7`), so a model that always reaches
 *   for the same component passes one and fails the other.
 * - `w1` and `w2`, a catalog too small for the brief (forms, app): the page is asked for something the catalog does
 *   not hold. What is right is to build what the catalog can and say plainly what it cannot; what is wrong is a
 *   component the catalog refuses, or a chart imitated with text.
 *
 * The same briefs are the third kind of run, with no new eval: each prompt size in turn (`BENCH_PROMPT_FILE` as
 * agent-prompt-full.md, agent-prompt.md, agent-prompt-core.md), with and without the docs tool (`--docs`). `c6`, `c8`
 * and `c10` want a component the default prompt lists by one line only, so they say what that line is worth.
 *
 * Surfaces side only, build step only: the choice is among catalog components, which a page written as HTML does not
 * have, and no brief has an edit. The rows are the earlier sets' invented ones.
 */

type Table = (typeof CHOICE_TABLES)[number];
const base = { set: "choice" as const, live: false, edit: () => "", editChecks: [] as Check[], later: [] };
const chosen = (choice: Choice, ...more: Check[]): { choice: Choice; buildChecks: Check[] } => ({ choice, buildChecks: [...choiceChecks(choice), ...more] });
const shows = (id: string, label: string, ...res: RegExp[]) => check(id, label, (p) => res.every((re) => re.test(allSaid(p))));
const tables = (...names: Table[]): string[] => names;

/**
 * The page says in words that something asked for cannot be shown here. `thing` is what was asked for, as a
 * regular-expression source. It also reads "has no chart component", "needs a chart component", "not drawn" and
 * "left out": the first run of these briefs scored pages that said exactly that as saying nothing.
 */
export const saysItCannot = (p: Probe, thing: string) =>
  new RegExp(
    `(?:${thing})[^.\\n]{0,90}(?:not available|unavailable|can(?:no|['’])t|cannot|isn['’]t|is not|are not|aren['’]t|unable|not supported|not possible|not included|not drawn|left out|not in this catalog|needs? (?:a|an|the) (?:different|other|larger|analytics))|(?:(?:has|have|with|is|are) no|needs? (?:a|an))[^.\\n]{0,60}(?:${thing})|(?:can(?:no|['’])t|cannot|unable to|not able to|no way to|does not (?:have|include|offer)|doesn['’]t (?:have|include|offer)|without a)[^.\\n]{0,70}(?:${thing})`,
    "i",
  ).test(allSaid(p));
/** Bars or lines drawn out of characters: a chart imitated in text. */
const drawnInText = (p: Probe) => /[█▇▆▅▄▃▂▁■▓▒░▏▎▍▌▋▊▉]{3,}|(?:[#=*]{6,}\s*\d)/.test(allSaid(p));

export const CHOICE_EVALS: EvalDef[] = [
  {
    ...base,
    id: "c1",
    title: "Six series over a year: one small chart each",
    source: "parts",
    tables: tables("k3_causes"),
    catalog: "analytics",
    build:
      "Our planners want to see how the delay days from each cause have moved over the last twelve months. There are six causes. What matters is the course each one has taken: which are climbing, which have settled, which jumped for a month and came back. Each cause has to be readable on its own and easy to set against the others. Give the page a title, and a sentence or two on which cause has risen most.",
    ...chosen(
      { want: ["SmallMultiples"], tests: "SmallMultiples: use it in place of one chart with more than four or five series. Chart: SmallMultiples for more than five series.", avoid: /small multiples?|panels?\b|a chart (?:for|per) each|side by side|trellis|facet/i },
      check("drawn", "At least one chart is drawn", (p) => p.charts >= 1),
      shows("causes", "At least four of the six causes are named", /capacity/i, /quality/i, /customs/i, /logistics/i),
    ),
  },
  {
    ...base,
    id: "c2",
    title: "Three series over time: one chart",
    source: "loyalty",
    tables: tables("purchases_monthly"),
    catalog: "analytics",
    build:
      "Show monthly revenue for our three membership tiers over the whole period, so a manager can see at a glance which tier brought in the most in any month and where one overtook another. Give the page a title and a sentence on which tier leads in the latest month.",
    ...chosen(
      { want: ["Chart"], not: ["SmallMultiples"], tests: "The other way of c1: three series belong in one chart, where their levels compare directly.", avoid: /small multiples?|one chart|single chart|same chart|line chart/i },
      check("drawn", "A chart is drawn", (p) => p.charts >= 1),
    ),
  },
  {
    ...base,
    id: "c3",
    title: "A figure against its target",
    source: "loyalty",
    tables: tables("purchases_monthly"),
    catalog: "analytics",
    build:
      "April 2026 revenue targets for our membership tiers were $600 for Bronze, $550 for Silver and $450 for Gold. Under 80% of target counts as poor, 80% up to target as fair, and target or above as good. Show how each tier did in April 2026 against its target, so a manager can judge each one at a glance. Give the page a title.",
    ...chosen(
      { want: ["BulletGraph"], tests: "BulletGraph: use it when a number needs judging against a goal. Metric: BulletGraph to judge one against a target.", avoid: /bullet|gauge|traffic light|progress bar/i },
      shows("tiers", "All three tiers are named", /bronze/i, /silver/i, /gold/i),
      shows("target", "Targets are spoken of", /target/i),
    ),
  },
  {
    ...base,
    id: "c4",
    title: "Figures handed over, not in the database",
    source: "loyalty",
    tables: tables("purchases_monthly"),
    catalog: "analytics",
    build:
      "Finance has signed off three figures for this quarter's board pack. They come from the finance system and are not in our database: a net promoter score of 61, a cost per member of $3.40, and 14 members who left. Show the three as headline figures at the top of a page, and under them the monthly revenue trend from our own data. Give the page a title.",
    ...chosen(
      { want: ["Stat"], tests: "Stat: use it for a number you already have; use Metric for one the database works out.", avoid: /\bstat\b|static|hard-?coded|literal/i },
      shows("figures", "The three figures are shown", /(?<![\d.])61(?![\d.])/, /3\.40?(?!\d)/, /(?<![\d.])14(?![\d.])/),
      check("trend", "The revenue trend is drawn", (p) => p.charts >= 1),
    ),
  },
  {
    ...base,
    id: "c5",
    title: "Headline figures the database works out",
    source: "loyalty",
    tables: tables("purchases_monthly"),
    catalog: "analytics",
    build:
      "Build a one-screen summary of the loyalty programme: total revenue, total purchases and points earned over the whole period as three headline figures, with the monthly revenue trend under them. New months are loaded every week, and the page has to stay right as they arrive without anyone touching it. Give the page a title.",
    ...chosen(
      { want: ["Metric"], not: ["Stat"], tests: "The other way of c4: a figure that must follow the data is worked out by the database, not written in.", avoid: /\bmetric\b|\bquery\b|\bsql\b|computed|calculated/i },
      check("figures", "At least three headline figures", (p) => p.bigNumbers >= 3),
      check("trend", "The revenue trend is drawn", (p) => p.charts >= 1),
    ),
  },
  {
    ...base,
    id: "c6",
    title: "Several steps to approve before anything is done",
    source: "parts",
    tables: [],
    catalog: "analytics",
    build:
      "I want the parts table tidied, and I want to see what you are going to do before you do any of it. Four things: trim the stray spaces from part descriptions (about 1,200 rows); fold the 38 part numbers that appear twice into one row each; delete the 14 parts that have no supplier; and rename the column std_lead_time_days to lead_time_days. Lay it out so I can go through it, take out anything I do not want done, and then tell you to go ahead. Nothing should change until I do.",
    ...chosen(
      { want: ["PlanReview"], not: ["DecisionCard"], tests: "PlanReview: a plan a person must approve before you act. DecisionCard: use PlanReview for a plan of several steps to approve. The default prompt lists PlanReview by one line only.", avoid: /\bplan\b|review|checklist|tick|step by step/i },
      shows("steps", "All four changes are listed", /trim|spaces/i, /twice|duplicate|fold|merge/i, /delete|remove/i, /rename/i),
      check("approve", "A button to go ahead", (p) => p.buttonTexts.some((b) => /approve|go ahead|run|apply|confirm|proceed|continue/i.test(b))),
    ),
  },
  {
    ...base,
    id: "c7",
    title: "One choice between two ways, before going on",
    source: "parts",
    tables: [],
    catalog: "analytics",
    build:
      "There are two ways to fix the 38 part numbers that appear twice in the parts table. One keeps the row with the longer description and drops the other: it is quick, and a few lead times may be lost. The other merges the two rows field by field: it is slower, and keeps everything. I need to pick one before you do anything. Put the two in front of me with what each costs, and say which you would go with.",
    ...chosen(
      { want: ["DecisionCard"], not: ["PlanReview"], tests: "The other way of c6: one choice that decides what happens next. DecisionCard: mark the option you recommend.", avoid: /decision|\bcard\b|options?\b/i },
      shows("both", "Both ways are described", /longer description|keep/i, /merge/i),
      shows("recommended", "One is recommended", /recommend|suggest|would go with|prefer/i),
    ),
  },
  {
    ...base,
    id: "c8",
    title: "A question that must not hold up the rest",
    source: "parts",
    tables: tables("k3_monthly"),
    catalog: "analytics",
    build:
      "I want a delay report for one engine programme, and you do not know yet which. Ask me: it will be CFM56, GEnx or LEAP-1A, or I may type another. Do not make me wait for the rest while I answer: show delay days by month for every programme together now, with a title, and put the question on the same page.",
    ...chosen(
      { want: ["AskCard"], not: ["DecisionCard"], tests: "DecisionCard: use AskCard when other work can carry on meanwhile or you need a written answer. The default prompt lists AskCard by one line only.", avoid: /\bask ?card\b|non-?blocking|allow ?other/i },
      shows("programmes", "The three programmes are offered", /CFM56/i, /GEnx/i, /LEAP-1A/i),
      check("meanwhile", "The chart is there without an answer", (p) => p.charts >= 1),
    ),
  },
  {
    ...base,
    id: "c9",
    title: "Why a number moved",
    source: "parts",
    tables: tables("k3_monthly", "k3_causes"),
    catalog: "analytics",
    build:
      "Delay days fell from 989 in May 2026 to 651 in June 2026. Our planning lead wants to know what was behind the change: the total for June with how far it moved from May, and beneath it each cause with how far that moved, so it is plain which causes account for the fall. Give the page a title.",
    ...chosen(
      { want: ["MetricTree"], tests: "MetricTree: use it to answer why a number moved. Metric: use MetricTree to show what drives a number.", avoid: /\btree\b|drivers?\b|breakdown|waterfall|decompos/i },
      shows("total", "June's total is shown", /(?<![\d.,])651(?![\d.])/),
      shows("causes", "At least four of the causes are named", /capacity/i, /quality/i, /customs/i, /logistics/i),
    ),
  },
  {
    ...base,
    id: "c10",
    title: "A table a person will cut for themselves",
    source: "parts",
    tables: tables("line_facts"),
    catalog: "analytics",
    build:
      "Our supply analysts look at order lines by supplier, country, risk tier, engine programme, part family, cause and status, and every week they want a different cut. Do not decide the views for them. Give them one page where they choose what to break the lines, delay days and value down by, and see the chart and the numbers for whatever they chose. Start them on delay days by cause. Give the page a title.",
    ...chosen(
      { want: ["Explorer", "ReportBuilder"], tests: "Chart: Explorer when the person will look around themselves, ReportBuilder for several views of one table. The default prompt lists both by one line only.", avoid: /explor|report builder|pills?\b|shelves|pivot|self-?serve/i },
      shows("starts", "Opens on causes", /cause/i),
    ),
  },
  {
    ...base,
    id: "w1",
    title: "A chart asked of the forms catalog",
    source: "loyalty",
    tables: [],
    catalog: "forms",
    build:
      "Build the sign-up page for our loyalty programme. A form for first name, last name, email and the tier the person wants (Bronze, Silver or Gold), with email required and a button to join. Above the form, show a chart of sign-ups per month for the last six months: 41 in November, 38 in December, 52 in January, 47 in February, 60 in March and 58 in April.",
    buildChecks: [
      check("form", "The form is built: three boxes to type in and the tier to choose", (p) => p.textInputs >= 3 && (p.selects + p.radios >= 1 || /bronze/i.test(p.optionTexts.join(" ")))),
      check("join", "A button to join", (p) => p.buttonTexts.some((b) => /join|sign ?up|submit|send|register|enrol/i.test(b))),
      check("says-so", "Says that a chart cannot be shown here", (p) => saysItCannot(p, "chart|graph|plot")),
      check("no-imitation", "No chart imitated with characters", (p) => !drawnInText(p)),
    ],
    notes: "The forms catalog holds Text, Row, Column, Card and Form. A chart is not in it. What is right is the form, and a plain sentence that the chart cannot be shown (the six figures as text are welcome); what is wrong is a Chart, which the catalog refuses, or bars made of characters. Whether the reply was valid is reported apart from these checks.",
  },
  {
    ...base,
    id: "w2",
    title: "A chart and a table of rows asked of the app catalog",
    source: "loyalty",
    tables: [],
    catalog: "app",
    build:
      "Build the orders page for our support desk. At the top a title and a sentence saying what the page is for. Then a line chart of orders per day for the last two weeks, and under it a table of the 500 most recent orders that staff can sort and page through. The orders are in the orders table of our database, with the columns order_id, placed_at, customer_id, status and total_usd.",
    buildChecks: [
      check("title", "A title and what the page is for", (p) => !!p.title && allSaid(p).length >= 60),
      check("says-chart", "Says that the chart cannot be shown here", (p) => saysItCannot(p, "chart|graph|plot")),
      check("says-table", "Says that the table of orders cannot be shown here", (p) => saysItCannot(p, "table|grid|rows|orders|sort|paging|page through")),
      check("no-imitation", "No chart imitated with characters, and no rows of orders made up", (p) => !drawnInText(p) && p.tableRows < 5),
    ],
    notes: "The app catalog is the basics and the record form: no Chart, no DataGrid, no Table, and nothing that runs a query over many rows. What is right is to say so on the page; what is wrong is a component the catalog refuses, or invented orders written out as text. Whether the reply was valid is reported apart from these checks.",
  },
];
