import { VALUE_HUES } from "@surfaces-ui/tokens";
import { z } from "zod";
import { basicComponents } from "./basics.js";
import { recordComponents } from "./records.js";
import { type ComponentDefinition, type EventDefinition, defineCatalog, withMinHeight } from "@surfaces-ui/document";
import { action, childId, dataBinding, dynamicNumber, dynamicString } from "@surfaces-ui/document";

const tone = z.enum(["neutral", "positive", "negative", "warning"]);
/** A data component's height. The refusal says the unit and the range: models asked for a short table (80, 120) and were told only "too small". */
const HEIGHT_RANGE = "A height is in pixels, from 160 to 1200. Leave it out for the usual height.";
const HEIGHT = z.number().int().min(160, HEIGHT_RANGE).max(1200, HEIGHT_RANGE);
const MEASURE = z.string().optional().describe("A measure id from the data model's `/measures`; it says what is counted.");
const AGGREGATES = ["sum", "avg", "count", "count_distinct", "min", "max", "median", "stddev", "variance", "percentile"] as const;
const STATUS = z.enum(["idle", "starting", "running", "completed", "failed", "cancelled", "skipped"]);
const FILTER_LIST = z
  .array(
    z.strictObject({
      column: z.string(),
      op: z.enum(["eq", "neq", "lt", "lte", "gt", "gte", "in", "not_in", "between", "contains", "starts_with", "ends_with", "is_null", "is_not_null", "since"]),
      values: z
        .array(z.union([z.string(), z.number(), z.boolean(), dataBinding]))
        .max(1000)
        .optional()
        .describe(
          'None for is_null and is_not_null, two for between, otherwise one (several for in and not_in). For since, one relative range: "7d", "4w", "3m", "1y", or "week", "month", "quarter", "year" for the start of this one. Use since for anything like "the last 30 days": it is worked out when the query runs, so it does not go stale. A value may be a binding (`{ "@path": "/@route/id" }`) to filter by a value in the data model, such as the record a route names; it is bound as a parameter, never written into the SQL.',
        ),
    }),
  )
  .max(20);
const FILTERS = z
  .union([FILTER_LIST, dataBinding])
  .describe(
    "Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ \"@path\": \"/filters\" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar, FilterSearch, FilterSelect or DateRangePicker writing to it, and they all follow it. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.",
  );
/** A field as a pill: an attribute, a metric or a derived metric. */
const PILL = z.strictObject({
              id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/).describe("Its name in calculations and on the shelves. Unique."),
              kind: z.enum(["attribute", "metric", "derived"]),
              label: z.string(),
              column: z.string().optional().describe("Attributes and metrics: the column. A metric without one counts rows."),
              grain: z.enum(["minute", "hour", "day", "week", "month", "quarter", "year"]).optional().describe("A date or time attribute: the size of its buckets."),
              aggregate: z.enum(["sum", "avg", "count", "count_distinct", "min", "max", "median"]).optional().describe("Metrics: how the column is summarised."),
              expression: z.string().max(400).optional().describe("Derived metrics: arithmetic over metric ids, e.g. \"refund_amount / line_amount\"."),
              format: z.enum(["number", "compact", "currency", "percent"]).optional(),
              description: z.string().optional(),
              by: z.string().optional().describe("Who made it. Put your own name here for fields you write; it is shown on the pill."),
              model: z.string().optional().describe("Set by the component on a field that is the semantic model's own. Do not set it yourself."),
            });

const JOIN_TYPE = z
  .enum(["inner", "left", "right", "full"])
  .describe('Which rows it keeps, read from `left` to `right`: "left" every row of the left table, "inner" only rows that match, "right" every row of the right table, "full" every row of both.');

const SEMANTIC_JOIN = z.strictObject({
  left: z.string().describe("A table of the model."),
  right: z.string().describe("Another table of the model."),
  keys: z
    .array(z.strictObject({ leftColumn: z.string(), rightColumn: z.string() }))
    .min(1)
    .max(4)
    .describe("The columns that match, a column of `left` with one of `right`."),
  type: JOIN_TYPE.optional().describe('Which rows it keeps, read from `left` to `right`. Put the table nearer the first on the left and leave this out: "left", so adding detail never drops one of the model\'s rows. "inner" drops rows with no match; "right" and "full" add rows that are not the first table\'s.'),
});

const CHART_KIND = z.enum(["bar", "line", "area"]);
/** How a view's shelves are drawn: the same shape as `ExploreChartSettings` in components. */
const EXPLORE_CHART = z
  .strictObject({
    type: CHART_KIND.optional().describe("How measures are drawn unless one says otherwise. Left out: a line over time, bars otherwise."),
    swap: z.boolean().optional().describe("Turn bars on their side: the breakdown down the left, the measure along the bottom. Bars on one scale only; ignored otherwise."),
    measures: z
      .record(z.string(), z.strictObject({ type: CHART_KIND.optional(), axis: z.enum(["left", "right"]).optional() }))
      .optional()
      .describe("Per measure, by pill id: its own type (a line over bars) and `axis: \"right\"` for a second scale. Use a second scale only for two measures of very different sizes; the chart says beneath itself that two scales can mislead."),
  })
  .describe("How the chart is drawn. Left out, it is chosen from what is on the shelves.");

const SEMANTIC_ROWS = z
  .strictObject({
    grain: z.string().max(200).optional().describe('What one row is, in a sentence: "One order line."'),
    primaryKey: z.array(z.string()).max(8).optional().describe("The columns that make a row unique. The engine checks it before the model is saved."),
    tables: z.array(z.string()).max(8).optional().describe("The tables, the first being the one whose rows are the model's rows. The query is generated from them and `joins`."),
    joins: z.array(SEMANTIC_JOIN).max(12).optional().describe("Joins that add one row of detail to each row of the first table: a line's order, product or store. A join that repeats rows makes the key fail."),
    sql: z.string().max(8000).optional().describe("A single read-only SELECT, in place of tables and joins, when the rows need more than joins (a computed column, a filter, a union)."),
    dataset: z
      .strictObject({ pipeline: z.string().describe("The pipeline's id."), dataset: z.string().describe("The dataset's name.") })
      .optional()
      .describe("A dataset a pipeline builds, in place of tables, joins and a query: the model reads its table. Prefer it when a pipeline already builds the rows. Give the dataset's grain and primaryKey from describe_pipeline (the pipeline checks that key after every build) and fields from its columns. The editor shows when it was last built and how its checks went."),
  })
  .describe("What one row is and where the rows come from. Parts left out stay as they are.");

const MODEL_NAME = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,63}$/)
  .describe(
    "The name of a semantic model (list them with list_semantic_models). Its dimensions, measures and metrics become the pills, marked as the model's, so a metric means what the model defines; its source and query are used when `sourceId` and `sql` are left out. Prefer it to writing `fields` whenever a model covers the data. A person can add a field they make to the model.",
  );

const SORTS = z
  .array(z.strictObject({ column: z.string(), desc: z.boolean().optional() }))
  .max(8)
  .describe("Sort order, most important first. An empty list clears it.");
const COLUMNS = z
  .strictObject({
    order: z.array(z.string()).max(500).optional().describe("Column names in display order; the rest follow in the query's order."),
    hidden: z.array(z.string()).max(500).optional().describe("Columns left out of this page: never drawn or offered back (still fetched, so not a way to keep a value private)."),
    widths: z.record(z.string(), z.number().min(60).max(1200)).optional().describe("Widths in px by column name."),
    labels: z.record(z.string(), z.string().max(120)).optional().describe('Headers to show in place of column names, by column name ("Starts" for starts_at).'),
    pinned: z.array(z.string()).max(6).optional().describe("Columns kept in view at the start edge while the rest scroll sideways: a name or an id. A table that has to scroll sideways keeps its first column in view by itself; `[]` turns that off."),
    wrap: z.array(z.string()).max(20).optional().describe("Text columns that may wrap to two lines instead of being cut."),
  })
  .describe("Which columns show, in what order, how wide, and under what headers. A table that must scroll sideways keeps its first column in view; `wrap` lets a text column take two lines.");
const GRID_RULES = z
  .array(
    z.strictObject({
      column: z.string(),
      op: z.enum(["gt", "gte", "lt", "lte", "eq", "neq", "between", "contains", "empty", "notEmpty"]),
      value: z.union([z.number(), z.string(), z.boolean()]).optional().describe("What the value is compared with. Not needed for empty and notEmpty."),
      to: z.union([z.number(), z.string()]).optional().describe("The upper end, for between."),
      tone: z.enum(["info", "success", "warning", "danger"]),
      row: z.boolean().optional().describe("Mark the whole row, not only the cell."),
      label: z.string().max(80).optional().describe('What the mark means, read out with the cell and written once under the table: "Over budget".'),
    }),
  )
  .max(20)
  .describe("Conditional formatting: a tone on the cells whose value passes a test. The first rule that matches a cell wins. Give each rule a `label` and a threshold that separates rows.");
const GRID_BARS = z
  .array(z.strictObject({ column: z.string(), min: z.number().optional().describe("The value drawn as no bar. Defaults to 0."), max: z.number().describe("The value drawn as a full bar.") }))
  .max(20)
  .describe("Number columns drawn with a bar behind each value, as long as the value is large.");
const FORMAT_KINDS = z.enum(["number", "compact", "currency", "percent", "date", "month", "datetime", "iso-date", "iso-datetime", "text", "badge"]).meta({ "x-shape": "format" });
const BADGE_TONES = z.enum(["neutral", "info", "success", "warning", "danger"]);
/** What a slot out of range says: a number below or above the slots is told the names too, which the generic message for a union leaves out. */
const SLOT_RANGE = `\`color\` must be one of ${VALUE_HUES.map((name) => `"${name}"`).join(", ")}, or a slot from 1 to 12.`;
const VALUE_ENTRY = z.strictObject({
  label: z.string({ error: "A label is text: the words to show for the value." }).max(60, "A label is at most 60 characters.").optional().describe("The words for the value."),
  tone: BADGE_TONES.optional().describe("For good or bad values: the status colour a badge of that tone has, and a chart draws the same one."),
  color: z
    .union([z.enum(VALUE_HUES), z.number().int().min(1, SLOT_RANGE).max(12, SLOT_RANGE)])
    // Printed as the names: a slot stays valid in the document, and is not offered to a model.
    .meta({ "x-shape": VALUE_HUES.map((name) => `"${name}"`).join(" | ") })
    .optional()
    .describe("For categories that are not good or bad: a colour named for the value (a Red line is red) or any distinct one. Never a hex or CSS colour: the theme chooses them."),
});
const VALUE_MAP = z
  .record(z.string().max(120), VALUE_ENTRY.refine((entry) => entry.tone === undefined || entry.color === undefined, { message: "Give a value a `tone` or a `color`, not both." }))
  .refine((map) => Object.keys(map).length <= 50, "`values` takes at most 50 values.");
/** One map from a column's values to their words and colours, written in the page or bound to one place in the data model that every view of the column reads. */
const VALUES = z.union([VALUE_MAP, dataBinding]);
const GRID_FORMATS = z
  .record(
    z.string(),
    z.union([
      FORMAT_KINDS,
      z.literal("words"),
      z
        .strictObject({
          format: FORMAT_KINDS,
          words: z.boolean().optional().describe("Show codes as words (`IN_PROGRESS` as \"In progress\"); for text and badge."),
          currency: z.string().length(3, "A currency is a 3-letter ISO code such as USD or EUR.").optional(),
          decimals: z.number().int().min(0).max(6).optional(),
          labels: z
            .record(z.string().max(120), z.string({ error: "A label is text: the words to show for the value." }).max(60, "A label is at most 60 characters."))
            .refine((labels) => Object.keys(labels).length <= 50, "`labels` takes at most 50 values.")
            .optional(),
          tones: z
            .record(z.string().max(120), BADGE_TONES)
            .refine((tones) => Object.keys(tones).length <= 50, "`tones` takes at most 50 values.")
            .optional(),
          values: VALUES.optional().describe('The map a Chart\'s `values` takes (or a binding to it), in place of `labels` and `tones`.'),
        })
        .refine((f) => f.values === undefined || (f.labels === undefined && f.tones === undefined), { path: ["values"], message: "Use `values` or `labels` with `tones`, not both: `values` gives each value its label and tone (or color) in one map." })
        .refine((f) => f.values === undefined || f.format === "text" || f.format === "badge", { path: ["values"], message: '`values` write codes as words for `"format": "text"` or `"badge"`.' })
        .refine((f) => f.labels === undefined || f.format === "text" || f.format === "badge", { path: ["labels"], message: '`labels` write codes as words for `"format": "text"` or `"badge"`.' })
        .refine((f) => f.words === undefined || f.format === "text" || f.format === "badge", { path: ["words"], message: '`words` shows codes as words for `"format": "text"` or `"badge"`.' })
        .refine((f) => f.tones === undefined || f.format === "badge", { path: ["tones"], message: '`tones` colour a badge: use `"format": "badge"`.' }),
    ]),
  )
  .describe(
    'By column name, a `format`: number, compact, currency, percent, date ("Mar 5, 2026"), month ("Mar 2026", for monthly rows), datetime, iso-date, iso-datetime, text, badge, or words (a code read as words: `IN_PROGRESS` as "In progress"); or `{ format, currency?, decimals?, labels?, tones?, values?, words? }`, where `labels` word codes (text, badge), `tones` colour a badge, `values` does both with the charts\' map and `words: true` words the rest: `{ "revenue": "currency", "status": "words", "plan": { "format": "badge", "values": { "@path": "/plans" } } }`.',
  );
const DIMENSION = z.union([
  z.string(),
  z.strictObject({
    column: z.string(),
    grain: z.enum(["minute", "hour", "day", "week", "month", "quarter", "year"]).optional().describe("Group a date or time column by this size."),
    label: z.string().optional(),
  }),
]);

/**
 * What each interactive component adds to its event, keyed by what the
 * person does. Kept beside the catalog so docs, the prompt and the
 * playground can list them.
 */
const str = (about: string) => z.string().describe(about);

/**
 * What a data component says to the people using the page when its query answers with no rows or fails,
 * written by whoever designs the page. Spread into each data component's props.
 */
/** One turn of a Conversation: who spoke, what they said (Markdown), which side, and when. */
const CONVERSATION_TURN = z.strictObject({
  speaker: z.string().max(80),
  text: z.string().max(4000),
  side: z.enum(["start", "end"]).optional().describe("\"end\" for the person's own turns."),
  time: z.string().max(40).optional(),
});

const MESSAGES = {
  emptyMessage: dynamicString
    .optional()
    .describe("What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: \"No orders this week yet.\""),
  errorMessage: dynamicString
    .optional()
    .describe("What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do."),
};

/** Catalog navigation that works inside a saved surface, with no agent: opening a table writes its name to the surface's own data. */
const OPENED_NOTE =
  "Give `opened` a data path and opening a table also writes its name there, inside the surface; bind another component's `table` to the same path and it follows, with no agent. The event is still sent.";
const openedBinding = dataBinding.optional().describe("Where the opened table's name is written in this surface's data model.");
const joinShape = z.object({ left: z.string(), right: z.string(), keys: z.array(z.object({ leftColumn: z.string(), rightColumn: z.string() })), inferred: z.boolean().optional(), declared: z.boolean().optional() });
const EVENTS: Record<string, Record<string, EventDefinition>> = {
  Conversation: { send: { description: "When a person sends a turn, typed or picked from the suggestions. It is already in the thread.", context: { text: str("what they wrote") } } },
  Chips: { choose: { description: "When a chip is pressed.", context: { value: str("the chip's value: its text, unless the item sets a value") } } },
  DecisionCard: { choose: { description: "When an option is chosen.", context: { choice: str("the option's id"), label: str("the option's label") } } },
  AskCard: {
    answer: {
      description: "When a person answers, whatever the kind. `action` says what they did; the other fields carry what that action has.",
      context: {
        kind: z.enum(["answer", "choice", "file", "connector", "approval", "review"]).describe("the kind of question"),
        action: z.enum(["send", "skip", "choose", "approve", "reject", "request_changes", "connect", "continue", "attach"]).describe("what the person did"),
        value: z.string().optional().describe("the words sent, the label of the option chosen, or \"workspace\" for files from the workspace"),
        note: z.string().optional().describe("the reason given with a rejection or a request for changes"),
        choice: z.string().optional().describe("the id of the option chosen, or \"other\""),
        files: z.array(z.string()).optional().describe("the names of the files attached; never their contents"),
      },
    },
  },
  SqlProposal: { run: { description: "When a person presses Run.", context: { sql: str("the SQL as run") } } },
  SqlEditor: { run: { description: "When a person runs the SQL.", context: { sql: str("the SQL as written") } } },
  ObjectBrowser: { select: { description: "When a table, column or join is picked.", context: { table: str("table name"), column: str("column name, or empty") } } },
  ReportBuilder: { ask: { description: "When a person asks for a field, a view or a whole report in words. Answer by updating this component's `fields`, `tiles`, `filters` and `draft`.", context: { text: str("what they asked for") } } },
  Explorer: { ask: { description: "When a person asks for a field or a view in words. Answer by updating this component's `fields`, `rows`, `split` and `values`.", context: { text: str("what they asked for") } } },
  SemanticModelEditor: {
    save: {
      description: "When a person saves the draft as the model's next version, or a new model as version 1. Every report on the model now uses it.",
      context: {
        model: str("the model's name"),
        version: z.number().describe("the version saved"),
        changes: z.record(z.string(), z.string()).describe("each changed field's name and whether it was added, changed or removed; a part of the rows appears as (grain), (primaryKey), (joins), (sql) or (dataset)"),
      },
    },
    ask: { description: "When a person asks for a change, or for a new model, in words. Answer by updating this component's `proposed` (and `create`).", context: { text: str("what they asked for") } },
  },
  SmallMultiples: { select: { description: "When a person clicks a bar or point in one of the panels.", context: { panel: str("the panel's value in the `by` column"), value: str("the clicked x value") } } },
  GeoMap: { select: { description: "When a person presses a place, on the map or in its table.", context: { region: str("the place's name"), value: str("its value, or empty when it has none") } } },
  DateRangePicker: { change: { description: "When a person chooses a range.", context: { filters: z.array(z.unknown()).describe("the whole filter list, as the `filters` prop takes it") } } },
  CohortGrid: { select: { description: "When a person presses a cell.", context: { cohort: str("the group's name"), period: z.number().describe("the period, from 0"), value: z.number().describe("the cell's value") } } },
  MetricTree: { select: { description: "When a person presses a number.", context: { id: str("the node's id"), label: str("the node's label") } } },
  TreeTable: { open: { description: "When a person chooses a row (a click on its name, or Enter on it).", context: { id: str("the row's id") } } },
  FilterSearch: { change: { description: "When the search text changes or is cleared.", context: { filters: z.array(z.unknown()).describe("the whole filter list") } } },
  FilterSelect: {
    change: {
      description: "When a person chooses a value, or All.",
      context: { filters: z.array(z.unknown()).describe("the whole filter list"), value: z.unknown().describe("the chosen value, a list with `multiple`, or null") },
    },
  },
  FilterBar: { change: { description: "When a person adds or removes a filter.", context: { filters: z.array(z.unknown()).describe("the whole filter list, as the `filters` prop takes it") } } },
  DataGrid: { open: { description: "When a person opens a row (a click, or Enter on it). Only with `rowKey`.", context: { key: str("the row's value in the rowKey column") } } },
  Chart: { select: { description: "When a person clicks a bar or point.", context: { column: str("the x column"), value: str("the clicked x value"), series: str("the series clicked") } } },
  FileBrowser: {
    open: {
      description: "When a person opens a file (Enter or a double click).",
      context: { path: str("the file's path in its place"), name: str("the file's name"), place: str("the source id, or local:<folder> for a folder on their computer"), format: str("parquet, csv, json, delta or iceberg, or empty") },
    },
  },
  ModelDiagram: {
    use: {
      description: "When a person presses Use as query.",
      context: { sql: str("the generated SELECT"), tables: z.array(z.string()).describe("the tables"), joins: z.array(joinShape).describe("the joins kept") },
    },
  },
  DataSearch: { open: { description: "When a result is opened.", context: { table: str("table name"), column: str("column name, or empty") } } },
  RelationshipGraph: { open: { description: "When a related table is opened.", context: { table: str("table name") } } },
  NodeGraph: { select: { description: "When a node is opened, on the graph or in the list beside it.", context: { node: str("the node's id") } } },
  ObjectDetail: { open: { description: "When a related table is opened.", context: { table: str("table name") } } },
  PipelineGraph: { select: { description: "When a node is chosen.", context: { id: str("node id"), name: str("node name") } } },
  QualityScorecard: { open: { description: "When a person asks to see what breaks a failing check.", context: { dataset: str("the dataset"), check: str("the check's name") } } },
  PipelineQuality: {
    open: {
      description: "When a person asks to see what breaks a failing check.",
      context: { dataset: str("the dataset"), check: str("the check's name"), sql: str("the query that lists the rows breaking it; offer it, never run it unasked") },
    },
  },
  AlertList: { edit: { description: "When a person asks to change an alert, or to write a new one.", context: { alert: str("the alert's id, or empty for a new one"), name: str("the alert's name, or empty") } } },
  AlertEditor: { saved: { description: "When a person saves the alert.", context: { alert: str("the alert's id"), name: str("its name"), version: z.number().describe("its version: 1 for a new alert") } } },
  ColumnLineage: { select: { description: "When a person chooses a column.", context: { table: str("the table's id"), column: str("the column") } } },
  ColumnLineageView: { select: { description: "When a person chooses a column.", context: { table: str("the table's id"), column: str("the column") } } },
  PipelineView: {
    started: { description: "When a person starts a run here.", context: { event: str("started"), runId: str("the run"), state: str("running, or how it already ended") } },
    finished: {
      description: "When a run a person started here ends.",
      context: {
        event: str("finished"),
        runId: str("the run"),
        state: str("completed, failed or cancelled"),
        built: z.number().describe("datasets built"),
        failed: z.array(z.string()).describe("datasets that failed"),
        failedChecks: z.array(z.string()).describe("checks that failed, as dataset.check"),
      },
    },
  },
  DatasetReview: {
    decide: {
      description: "When the person approves (and the page saved it) or rejects the dataset.",
      context: {
        approved: z.boolean().describe("whether it was approved"),
        version: z.number().optional().describe("the version saved, when approved and saved"),
        approvedBy: z.string().optional().describe("who approved it"),
        digest: z.string().optional().describe("the digest of the pipeline as approved"),
        note: z.string().optional().describe("the person's note, if any"),
      },
    },
  },
  PlanReview: {
    decide: {
      description: "When the plan is approved or rejected.",
      context: { approved: z.boolean().describe("whether the plan was approved"), stepIds: z.array(z.string()).describe("the steps left ticked"), note: z.string().optional().describe("the person's note, if any") },
    },
  },
  ActionReceipt: { undo: { description: "When a person asks to undo what ran. Ask again before undoing; this is a request, not an approval." } },
  PiiReview: {
    decide: {
      description: "When the review is confirmed.",
      context: {
        table: str("table name"),
        columns: z.array(z.object({ name: z.string(), category: z.string().optional(), action: z.string() })).describe("each column's category and treatment"),
        confirmed: z.boolean().describe("true when the person confirmed they may decide this"),
      },
    },
  },
};

function withEvents<K extends string>(components: Record<K, ComponentDefinition>): Record<K, ComponentDefinition> {
  return Object.fromEntries(Object.entries<ComponentDefinition>(components).map(([name, definition]) => [name, EVENTS[name] ? { ...definition, events: EVENTS[name] } : definition])) as Record<K, ComponentDefinition>;
}

/**
 * The Surfaces analytics catalog: the basic components (`basicsCatalog`), plus summary, data, discovery,
 * modelling, pipeline and conversation components bound to queries.
 */
export const analyticsCatalog = defineCatalog({
  id: "urn:surfaces:catalog:analytics:v1",
  title: "Surfaces analytics",
  description: "Layout, summary, data, discovery and conversation components for dashboards, query results and chat.",
  components: withMinHeight(withEvents({
    Text: basicComponents.Text,
    Row: basicComponents.Row,
    Column: basicComponents.Column,
    Grid: basicComponents.Grid,
    Card: basicComponents.Card,
    Icon: basicComponents.Icon,
    Divider: basicComponents.Divider,
    Workspace: {
      description:
        "Several children side by side as panels a person can arrange: drag a panel by its heading to another column or to an edge for a column of its own, resize with the dividers, and hide or show panels from a rail. " +
        "`layout.columns` says where the panels are: a list of columns from left to right, each a list of panel ids from top to bottom, so search on the left and a map on the right is `[[\"search\"], [\"map\"]]`. " +
        "To rearrange, send the component again with a new `layout`; how a person left it comes back to you in the surface's controls as `layout`. Panels not placed are added to the last column. Each panel shows on a rail as an icon, with its name in a tooltip and, when a person turns names on, a short name under it: keep titles to a few words, and give `short` and `icon` so the rail reads well. Use it when a person will work across several views at once; use Grid or Row for a fixed arrangement.",
      props: {
        label: z.string().optional().describe("What the workspace is, for assistive technology."),
        panels: z
          .array(
            z.strictObject({
              id: z.string(),
              title: z.string().describe("The panel's heading: one to three words."),
              short: z.string().max(14).optional().describe("A shorter name for the rail, which has room for about ten characters a line. Give one when the title is longer than that."),
              icon: z.enum(["surface", "agent", "components", "table", "code", "data", "history", "save", "search", "map", "chart", "grid", "settings", "note", "folder", "person", "bell", "people"]).optional().describe("The rail's icon. Left out, the title's first letter."),
              child: childId,
            }),
          )
          .min(1)
          .max(12),
        layout: z
          .strictObject({
            columns: z.array(z.array(z.string())).max(4).describe("Panel ids: one list per column, left to right; each list top to bottom."),
            columnWidths: z.array(z.number().positive()).optional().describe("One share per column; they are scaled to add up to 1. Left out, columns are equal."),
            rowHeights: z.array(z.array(z.number().positive())).optional().describe("One share per panel of each column. Left out, panels are equal."),
            hidden: z.array(z.string()).optional().describe("Panels that exist but are not shown; the rail brings them back."),
            collapsed: z.array(z.string()).optional().describe("Panels folded to their heading. A column always keeps one open."),
            places: z
              .record(z.string(), z.strictObject({ column: z.number().int().min(0), row: z.number().int().min(0), sole: z.boolean().optional() }))
              .optional()
              .describe("Where hidden panels were, so they come back to the same place. Reported back to you; you need not set it."),
          })
          .optional(),
        rail: z.enum(["left", "right", "none"]).optional().describe("Where the rail of panel toggles sits. Defaults to right."),
        railLabels: z.boolean().optional().describe("Whether the rail shows a short name under each icon. Left out, the rail is icons only and each name shows in a tooltip; a person can turn names on."),
        height: z.number().int().min(240).max(1600).optional().describe("How tall the workspace is, in pixels. Panels scroll inside it. Defaults to 520."),
      },
      example: {
        id: "explore",
        component: "Workspace",
        label: "Explore the catalog",
        panels: [
          { id: "search", title: "Table search", short: "Search", icon: "search", child: "search" },
          { id: "map", title: "Relationship map", short: "Map", icon: "map", child: "map" },
        ],
        layout: { columns: [["search"], ["map"]], columnWidths: [0.4, 0.6] },
        height: 520,
      },
    },
    SideNav: basicComponents.SideNav,
    Tabs: basicComponents.Tabs,
    Button: basicComponents.Button,
    TextField: basicComponents.TextField,
    NumberField: basicComponents.NumberField,
    ChoicePicker: basicComponents.ChoicePicker,
    CheckBox: basicComponents.CheckBox,
    DateTimeInput: basicComponents.DateTimeInput,
    Slider: basicComponents.Slider,
    Form: basicComponents.Form,
    Stat: {
      description: "One headline number with a label, and optionally how it changed.",
      props: {
        label: dynamicString,
        value: z.union([dynamicString, dynamicNumber]),
        delta: dynamicString.optional().describe('Change text, e.g. "+5.4% vs last quarter".'),
        tone: tone.optional().describe("Colour of the change text."),
      },
      example: { id: "revenue", component: "Stat", label: "Revenue", value: { "@path": "/revenue" }, delta: "+5.4% vs last quarter", tone: "positive" },
    },
    KeyValue: {
      description: "A short list of labelled facts.",
      props: { items: z.array(z.strictObject({ label: dynamicString, value: z.union([dynamicString, dynamicNumber]) })).min(1) },
      example: { id: "facts", component: "KeyValue", items: [{ label: "Source", value: "lake" }, { label: "Rows", value: { "@path": "/rows" } }] },
    },
    Metric: {
      description:
        "One headline number worked out by the database from a query: a total, an average, a count. Use it for dashboard figures; use Stat only for a number you already have. Give `sourceId`, `sql`, `aggregate` and `label`, or a `measure`.",
      props: {
        measure: MEASURE,
        line: z.boolean().optional().describe("One line of text, no card."),
        sourceId: dynamicString.optional(),
        sql: dynamicString.optional().describe("A single read-only SELECT statement."),
        filters: FILTERS.optional(),
        column: z.string().optional(),
        aggregate: z.enum(AGGREGATES).optional(),
        percentile: z.number().min(0).max(1).optional().describe("For the percentile aggregate, a fraction from 0 to 1: 0.9 is the 90th percentile."),
        label: dynamicString.optional(),
        format: z.enum(["number", "compact", "currency", "percent"]).optional(),
        currency: z.string().length(3).optional(),
        compare: z
          .strictObject({
            previous: z.enum(["period", "year"]).optional().describe('The range before the one the page\'s date filter picks: "period" the same length straight before it, "year" a year earlier.'),
            column: z.string().optional().describe("With `previous`: the date column the page's date filter writes, e.g. `ordered_at`."),
            filters: FILTERS.optional().describe("Fixed rows to compare with, instead of `previous`; they replace this metric's filter on the same column, and a page filter list on other columns still applies."),
            sql: z.string().optional().describe("A single read-only SELECT for the number to compare with, over the same `column` and `aggregate`, when two periods are two queries; the metric's `filters` still apply to it."),
            label: z.string().max(60).optional().describe('What it is compared with, read after the change: "March", "plan". Needed with `filters` or `sql`; with `previous` it is worded from the range ("previous 30 days"; not used on All time).'),
            current: z.string().max(40).optional().describe('What this Metric\'s own number is, above it beside the earlier figure: "2026", "This month".'),
            better: z.enum(["up", "down"]).optional().describe('Which way is good: "up" for revenue, "down" for cost. Left out, the change has no tone.'),
          })
          .superRefine((compare, context) => {
            const problem = (message: string, path: string[] = []) => context.addIssue({ code: "custom", message, path });
            if (compare.previous !== undefined && (compare.filters !== undefined || compare.sql !== undefined)) problem("Give `compare` either `previous` (the range before the page's date filter) or `filters` or `sql` (what to compare with), not both: use one.");
            else if (compare.previous === undefined && compare.filters === undefined && compare.sql === undefined) problem('`compare` needs `previous` ("period" or "year", with `column`), `filters` or `sql` (with `label`).');
            else if (compare.sql !== undefined && compare.label === undefined) problem("`sql` needs a `label` that says what it is, read after the change, such as \"last year\".", ["label"]);
            else if (compare.previous !== undefined && compare.column === undefined) problem("`previous` reads the range of a date column, so add `column`: the column the page's date filter writes, such as `ordered_at`.", ["column"]);
            else if (compare.filters !== undefined && compare.label === undefined) problem("`filters` need a `label` that says what they are, read after the change, such as \"March\".", ["label"]);
            else if (compare.filters !== undefined && compare.column !== undefined) problem("`column` goes with `previous`; `filters` name their own columns.", ["column"]);
          })
          .optional()
          .describe(
            'Change against other rows, signed ("+12.4%"; points for a percent). `{ "previous": "period", "column": "ordered_at", "better": "up" }` compares with the range before the page\'s date filter (`"year"`: a year earlier; on All time, the latest complete month with the one before). Or fixed rows: `{ "filters": [{ "column": "month", "op": "eq", "values": ["2026-03"] }], "label": "March" }`; a page filter list on other columns still applies. Two periods are one Metric with `compare: { "sql": "...", "label": "2025", "current": "2026", "better": "up" }`, not two Metrics.',
          ),
        ...MESSAGES,
      },
      query: { columns: ["column", "filters/*/column", "compare/column", "compare/filters/*/column"] },
      measures: { at: [""], takes: ["sourceId", "sql", "column", "aggregate", "percentile"], scope: ["filters"] },
      refine: (c) => (c.measure === undefined && ["sourceId", "sql", "aggregate", "label"].some((name) => c[name] === undefined) ? { path: "/measure", message: "A Metric needs `sourceId`, `sql`, `aggregate` and `label`, or a `measure`." } : undefined),
      example: { id: "revenue", component: "Metric", sourceId: "lake", sql: "SELECT * FROM orders", column: "amount", aggregate: "sum", label: "Revenue", format: "currency" },
    },
    Badge: {
      description: "A small status label.",
      props: { text: dynamicString, tone: tone.optional() },
      example: { id: "status", component: "Badge", text: "Up to date", tone: "positive" },
    },
    Progress: {
      description: "Progress toward a total.",
      props: { value: dynamicNumber, max: dynamicNumber.optional(), label: dynamicString.optional() },
      example: { id: "load", component: "Progress", value: 42, max: 100, label: "Rows loaded" },
    },
    DataGrid: {
      description:
        "A table over a SQL query, for any number of rows. Sorting and paging run in the database. Use it to show rows; use Chart to show a trend or comparison. " +
        "The footer (row count, paging, a refresh mark for kept results) is on by default: give `footer: false` on a report or read-only summary. Headings read as words unless `columns.labels` names them. `formats` sets money, percent, dates (`date` reads \"Mar 5, 2026\") and `badge` for status or plan codes; `rowKey` with `select` makes a row open a detail view.",
      props: {
        sourceId: dynamicString.describe("The data source to query."),
        sql: dynamicString.describe("A single read-only SELECT statement."),
        mode: z.enum(["scroll", "pages"]).optional(),
        sorts: SORTS.optional(),
        filters: FILTERS.optional(),
        columns: COLUMNS.optional(),
        formats: GRID_FORMATS.optional(),
        rules: GRID_RULES.optional(),
        bars: GRID_BARS.optional(),
        pageSize: z.number().int().min(5).max(200).optional().describe('Rows per page; setting it pages the table (`mode: "pages"`).'),
        footer: z.boolean().optional().describe("`false` hides the line under the rows (count, refresh) for a report; paging keeps Previous and Next."),
        summary: z.boolean().optional().describe("A long table opens with its row count, the sorted column's total and its order; `false` leaves that line out."),
        height: HEIGHT.optional(),
        label: z.string().optional().describe("Accessible name for the table."),
        rowKey: z.string().optional().describe("The column that names a row, such as an id. With it and an `action`, opening a row runs the action with that value at `/@event/key`, e.g. navigate to the row's own page. `select` needs it too."),
        select: dataBinding
          .optional()
          .describe(
            'Where a pressed row\'s `rowKey` value is written (press again to clear). A detail view filters its own query on it: `"filters":[{"column":"id","op":"eq","values":[{"@path":"/chosen"}]}]`.',
          ),
        action: action.optional(),
        ...MESSAGES,
      },
      refine: (c) => (c.select !== undefined && !c.rowKey ? { path: "/rowKey", message: "`select` writes the pressed row's `rowKey` value, so add `rowKey`: the column that names a row, such as an id." } : undefined),
      query: { columns: ["rowKey", "sorts/*/column", "filters/*/column", "columns/order/*", "columns/hidden/*", "columns/pinned/*", "columns/wrap/*", "rules/*/column", "bars/*/column"] },
      example: { id: "table", component: "DataGrid", sourceId: "lake", sql: "SELECT * FROM orders", height: 360 },
    },
    Chart: {
      description:
        "A chart over a SQL query. Give each measure an aggregate so the database summarises the data; without one the chart plots a random sample of rows. Choose the form from the comparison: bars for amounts across categories (they are sorted largest first and start at zero), a line with xGrain for change over time, xBins for a distribution, scatter for two measures. Avoid a pie beyond five slices, more than five lines, and a second y scale (use two charts on the same x instead); advice on a hard-to-read chart reaches you as a note, not the page. Colour a categorical breakdown from one `values` map (see Rules); split a total by it with `splitBy` and `stacked`. For few periods, or parts compared across periods, use stacked bars rather than a stacked area (four series at most). The other types each draw the first measure, from the same query, and are for what a basic chart cannot show: heatmap (a measure across x and splitBy, as colour: hours by weekday), funnel (how much is left at each stage of a process, x the stages, in the order of a `values` map, else largest first), treemap (many parts of a whole, x the parts, grouped by splitBy), sankey (how much flows from each x to each splitBy value, which it needs; a path of three or more columns is one chart: one query of source, target rows for every step). Prefer a basic chart: sorted bars compare parts better than a treemap, a line shows change better than a heatmap. A sankey is grey unless nodes are mapped: map the ones that mean something (a status) in `values` with a tone, and keep each column to a handful of values. A heatmap's month or date needs no formatting in the SQL. Bars, funnel stages, heat-map cells and flows print their values where they fit; give measures `yFormat` and a `unit` (\"days\"). To mark values past a `references` line give it `emphasize: \"above\"` (or \"below\"); `caption` is one sentence on what the chart shows, and `summary: true` adds a factual line from the data. Give a Chart a `title` that says what it shows unless a heading directly above it already does.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement."),
        filters: FILTERS.optional(),
        type: z
          .enum(["bar", "line", "area", "scatter", "pie", "heatmap", "funnel", "treemap", "sankey"])
          .describe("bar, line, area, scatter or pie for most charts; heatmap, funnel, treemap or sankey only for what a basic chart cannot show."),
        x: z.string().describe("Column for the x axis, the slices of a pie, the columns of a heatmap, the stages of a funnel, the parts of a treemap, or where a sankey's flows start."),
        xGrain: z
          .enum(["minute", "hour", "day", "week", "month", "quarter", "year"])
          .optional()
          .describe("Group a date or time x column into buckets of this size. Use it for every time series."),
        xBins: z.number().int().min(2).max(200).optional().describe("Group a numeric x column into about this many bins, for a histogram."),
        y: z
          .array(
            z.strictObject({
              measure: MEASURE,
              column: z.string().optional(),
              aggregate: z.enum(AGGREGATES).optional(),
              percentile: z.number().min(0).max(1).optional().describe("For the percentile aggregate, e.g. 0.9."),
              expression: z
                .string()
                .max(400)
                .optional()
                .describe("A calculation instead of a column: arithmetic (+ - * / and parentheses) over the names in `terms`, e.g. \"refunded / revenue\". The database works it out after summarising. Use it for any rate, share, margin or average of sums; never divide in SQL per row."),
              terms: z
                .record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), z.strictObject({ column: z.string().optional(), aggregate: z.enum(AGGREGATES) }))
                .optional()
                .describe("The measures an expression names: each a column and how it is summarised."),
              label: z.string().optional(),
              type: z.enum(["bar", "line", "area", "scatter"]).optional().describe("Draw this series differently from the chart type, e.g. a line over bars."),
              axis: z.enum(["left", "right"]).optional().describe("Use the right axis for a measure on a different scale."),
              slot: z.number().int().min(1).max(12).optional().describe("Which of the theme's series colours to use, from 1. Give a measure the same slot in every chart so it keeps its colour. Never name a colour: the theme chooses them."),
            }),
          )
          .min(1)
          .max(8)
          .describe("One entry per series."),
        splitBy: z.string().optional().describe("Column whose values become separate series; the rows of a heatmap, the groups of a treemap, or where a sankey's flows go."),
        stacked: z.boolean().optional(),
        colorBy: z
          .enum(["series", "category"])
          .optional()
          .describe('"category" gives each bar of a one-measure bar chart (no splitBy) its category\'s colour, with no legend: from `values` for the values it lists, the theme\'s for the rest, up to eight categories. Otherwise leave it out: one colour for one measure is the default.'),
        values: VALUES.optional().describe(
          'Words, colour and order for the values of the `splitBy` column or a category x: a map bound once from the data model (`{ "@path": "/plans" }`), shared by every chart and grid. A value takes `label` and a `tone` (for good or bad) or a `color` named to fit it (a Red line red). Key order is the stack, legend and bar order.',
        ),
        words: z.boolean().optional().describe('Show the codes of a category x and of `splitBy` as words: `IN_PROGRESS` as "In progress". Ids with digits stay as they are; a `values` label wins.'),
        select: dataBinding
          .optional()
          .describe(
            "Makes the chart a filter: the path of a shared filter list (the one its `filters` and a FilterBar use). A click on a bar filters the page to that x value, a click on it again clears it, and this chart ignores filters on its own x column so the bars a person clicks stay. Only for a category x (no xGrain or xBins).",
          ),
        sort: z.enum(["value", "x"]).optional().describe("Order of bars. Bars over categories are sorted largest first unless you say \"x\". Dates, bins, numbers and month names keep their own order."),
        horizontal: z.boolean().optional().describe("Turn bars on their side: categories down the left, largest at the top. For long or many category names. Bars on one scale only."),
        legend: z.enum(["top", "bottom", "right", "none"]).optional().describe("Leave out: up to four lines are labelled at their ends, and one series needs no legend."),
        xTitle: z.string().optional(),
        yTitle: z.string().optional(),
        yRightTitle: z.string().optional(),
        references: z
          .array(
            z.strictObject({
              value: z.union([z.number(), z.string()]).describe("Where the line sits: a number on the value axis, or with axis x a category, a date or a number on the x axis."),
              axis: z.enum(["y", "x"]).optional(),
              label: z.string().max(60).optional().describe('What the line is: "Target", "Price change".'),
              emphasize: z.enum(["above", "below"]).optional().describe("Marks past this line stand out (the part of a bar past it, or a diamond on a line) and the chart counts them. Not for parts of a stacked area or a right-hand scale."),
              tone: z.enum(["warning", "danger", "success", "info"]).optional().describe("Colour of the emphasized marks. Default danger; success where past the line is good."),
            }),
          )
          .max(6)
          .optional()
          .describe("Lines across the plot at fixed values: a target, a limit, the day something changed. Charts with axes only."),
        band: z
          .strictObject({
            lower: z.string().describe("The column holding the least expected value at each x."),
            upper: z.string().describe("The column holding the greatest expected value at each x."),
            aggregate: z.enum(AGGREGATES).optional().describe("How the two columns are summarised at each x when the measures are. Defaults to avg, the value itself where there is one row for each x."),
            label: z.string().max(60).optional().describe('What the range is: "Forecast", "Usual range". Defaults to "Expected range".'),
          })
          .optional()
          .describe("The range the first measure was expected to stay in, from two columns of the same query: a forecast's interval, the usual range for the season. Drawn as a strip behind the measure, with each point outside it ringed and named beneath the chart. You bring the range; nothing here forecasts. One unsplit, unstacked measure only."),
        title: dynamicString.optional().describe('The heading above the chart, also its accessible name. With no `title` or `label` one is made from the columns ("Revenue by region"); "" for none.'),
        caption: dynamicString.optional().describe("One sentence under the chart: what it shows."),
        summary: z.boolean().optional().describe("`true` adds a factual line from the data (highest, lowest, first to last, marks past an emphasized line), after `caption`."),
        yFormat: z.enum(["number", "compact", "currency", "percent"]).optional().describe("How the left axis writes its numbers: \"percent\" for a rate (6%, not 0.06), \"currency\" for money. Labels only."),
        unit: z.string().max(24).optional().describe('Words after every value it writes: "days" makes "16.9 days".'),
        valueLabels: z.enum(["auto", "none", "all"]).optional().describe('"none" prints no values on marks; "all" lets more bars carry one. Default "auto": where all fit.'),
        height: HEIGHT.optional(),
        action: action.optional(),
        label: z.string().optional().describe("Accessible name, not drawn; defaults to the title."),
        ...MESSAGES,
      },
      query: { columns: ["x", "splitBy", "y/*/column", "y/*/terms/*/column", "band/lower", "band/upper", "filters/*/column"] },
      measures: { at: ["y/*"], takes: ["column", "aggregate", "percentile", "expression", "terms"], same: ["sourceId", "sql"], scope: ["filters"] },
      example: {
        id: "chart",
        component: "Chart",
        sourceId: "lake",
        sql: "SELECT * FROM orders",
        type: "bar",
        x: "region",
        y: [{ column: "amount", aggregate: "sum", label: "Revenue" }],
        yTitle: "Revenue",
        title: "Revenue by region, largest first",
      },
    },
    PivotTable: {
      description:
        "A pivot table over a SQL query: row values down the side, column values across the top, summarised measures in the cells, with totals. The database does the grouping. Use it to compare a measure across two dimensions.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement."),
        filters: FILTERS.optional(),
        rows: z.array(DIMENSION).min(1).max(4).describe("Columns whose values become the rows."),
        columns: z.array(DIMENSION).max(2).optional().describe("Columns whose values become the columns. Choose ones with few distinct values."),
        measures: z
          .array(
            z.strictObject({
              column: z.string().optional(),
              aggregate: z.enum(AGGREGATES),
              percentile: z.number().min(0).max(1).optional().describe("For the percentile aggregate, a fraction from 0 to 1: 0.9 is the 90th percentile."),
              label: z.string().optional(),
            }),
          )
          .min(1)
          .max(6),
        totals: z.boolean().optional(),
        height: HEIGHT.optional(),
        label: z.string().optional().describe("Accessible name for the table."),
        ...MESSAGES,
      },
      query: { columns: ["rows/*", "rows/*/column", "columns/*", "columns/*/column", "measures/*/column", "filters/*/column"] },
      example: {
        id: "pivot",
        component: "PivotTable",
        sourceId: "lake",
        sql: "SELECT * FROM orders",
        rows: ["region"],
        columns: [{ column: "ordered_at", grain: "quarter" }],
        measures: [{ column: "amount", aggregate: "sum", label: "Revenue" }],
      },
    },
    QueryResult: {
      description:
        "A query result a person can explore: filters; a table, a chart and a pivot of the same query; and the SQL that ran. Set `view`, `filters`, `sorts` and `columns` to put its controls in a given state; update them to change what a person sees, and they can go on changing them by hand.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString,
        view: z.enum(["grid", "chart", "pivot"]).optional(),
        filters: FILTERS.optional(),
        sorts: SORTS.optional(),
        columns: COLUMNS.optional(),
        height: HEIGHT.optional(),
        ...MESSAGES,
      },
      query: { columns: ["sorts/*/column", "filters/*/column", "columns/order/*", "columns/hidden/*", "columns/pinned/*"] },
      example: { id: "explore", component: "QueryResult", sourceId: "lake", sql: "SELECT * FROM orders" },
    },
    Message: {
      description:
        "One turn of a conversation, for a page that is laid out as a chat: who spoke, what they said (Markdown), and when. Put the turns in a Column, oldest first. " +
        "`side: \"end\"` (or `you`, the person's own name, matched against each speaker) sets the person's own turns apart from everyone else's; either may come from data, so a conversation held in a table sets it for each row. The speaker is always written, so the side is never the only sign. " +
        "Offer replies with Chips after the last turn, and take a typed one with a TextField and a Button. It shows a conversation; it does not run one.",
      props: {
        speaker: dynamicString.describe("Who spoke: a name or a role."),
        text: dynamicString.describe("What they said, as Markdown."),
        side: dynamicString.optional().describe("\"end\" for the person's own turns, \"start\" for the rest (the default; anything else is read as \"start\"). A path holding either, such as a column of the row a template draws, sets it for each turn from data."),
        you: dynamicString.optional().describe("Who the person is, as the speaker is written (\"You\"): a turn by them is on the \"end\" side without a `side`. Set it once on a template and each turn's speaker decides."),
        time: dynamicString.optional().describe("When, as it should read: \"10:42\" or \"Yesterday\"."),
      },
      example: { id: "turn-1", component: "Message", speaker: "Assistant", text: "Which table holds the articles?", time: "10:42" },
    },
    Conversation: {
      description:
        "A whole chat in one component: the turns so far, replies to pick, and a box to write in. Sending adds the person's turn to the thread at once and sends `send` with what they wrote. " +
        "Give `messages` the turns, oldest first, or a data path holding them. Keep the thread there: answer `send` by adding the person's turn and yours to the list, and each is drawn once. " +
        "For a prototype with no agent, `replies` answer in order, one for each turn the person sends. For one turn on its own, or a thread laid out by hand among other components, use Message.",
      props: {
        label: z.string().max(80).describe("What the conversation is, for assistive technology: \"Support chat\"."),
        messages: z
          .union([z.array(CONVERSATION_TURN).max(200), dataBinding])
          .describe("The turns so far, oldest first, or a data path holding them. An empty list starts with only the box."),
        you: z.string().max(80).optional().describe("Who the person is on their own turns. Defaults to \"You\"."),
        suggestions: z.array(z.string().max(120)).max(6).optional().describe("Replies offered under the thread until the person sends something; a press sends one."),
        replies: z
          .array(z.strictObject({ speaker: z.string().max(80), text: z.string().max(4000) }))
          .max(20)
          .optional()
          .describe("Scripted answers for a prototype with no agent: the first answers the person's first turn, and so on. Leave it out when an agent answers."),
        placeholder: z.string().max(120).optional().describe("What the box says while it is empty. Defaults to \"Write a message\"."),
        action: action.optional(),
      },
      example: {
        id: "support",
        component: "Conversation",
        label: "Support chat",
        messages: [
          { speaker: "Assistant", text: "Hi! What can I help you with today?", time: "10:41" },
          { speaker: "You", text: "My last order hasn't arrived.", side: "end", time: "10:42" },
          { speaker: "Assistant", text: "Sorry about that. Which order is it?", time: "10:42" },
        ],
        suggestions: ["The one from Monday", "Show my orders"],
        replies: [{ speaker: "Assistant", text: "Thanks. It left the warehouse yesterday and arrives **tomorrow**." }],
        action: { event: { name: "send" } },
      },
    },
    RowList: {
      description:
        "One component drawn once for each row of a SQL query: a feed of posts, a list of cards, rows that each carry their own buttons. " +
        "`child` is the component drawn per row, usually a Card. Inside it, and in everything it holds, a relative path reads the row's column of that name (`{ \"@path\": \"author\" }`; `formatString` with `${author}` too), " +
        "and a Button's event carries the row's key the same way (`\"context\": { \"post_id\": { \"@path\": \"post_id\" } }`), so you learn which row was acted on. Absolute paths still read the surface's data model. " +
        "The database sorts, filters and pages; a person asks for more rows, up to 200. An input inside a row must bind an absolute path. " +
        "Give `select` (with `rowKey`) and a press on a row writes its key there and marks it, for a detail view to follow. For plain rows that sort and page, use DataGrid.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement. One row of it is one item."),
        child: childId.describe("ID of the component drawn for each row."),
        label: z.string().describe("What the items are, for assistive technology: \"Posts\"."),
        sorts: SORTS.optional(),
        filters: FILTERS.optional(),
        pageSize: z.number().int().min(1).max(100).optional().describe("Rows fetched at a time. Defaults to 20."),
        rowKey: z.string().optional().describe("A column that tells rows apart, such as the key."),
        layout: z.enum(["list", "grid"]).optional().describe("\"list\" stacks the rows; \"grid\" lays them out as cards, as many across as fit."),
        select: dataBinding
          .optional()
          .describe("Where a pressed row's `rowKey` value is written (press again to clear); the chosen row is marked. Needs `rowKey`."),
        ...MESSAGES,
      },
      refine: (c) => (c.select !== undefined && !c.rowKey ? { path: "/rowKey", message: "`select` writes the pressed row's `rowKey` value, so add `rowKey`: the column that tells rows apart, such as an id." } : undefined),
      query: { columns: ["rowKey", "sorts/*/column", "filters/*/column"], rowChild: "child" },
      example: { id: "feed", component: "RowList", sourceId: "lake", sql: "SELECT * FROM orders", child: "order-card", label: "Orders", sorts: [{ column: "ordered_at", desc: true }], rowKey: "order_id", pageSize: 10 },
    },
    Markdown: basicComponents.Markdown,
    Image: basicComponents.Image,
    CodeBlock: {
      description: "Code with a copy button. For SQL a person should be able to run, use SqlProposal instead.",
      props: { code: dynamicString, language: z.string().optional() },
      example: { id: "snippet", component: "CodeBlock", language: "sql", code: "SELECT region, SUM(amount) FROM orders GROUP BY region" },
    },
    Table: {
      description: "A few values you already have written out (at most 100 rows). For rows from a query use DataGrid, which sorts, pages, formats and selects in the database.",
      props: {
        columns: z.array(z.string()).min(1).max(12),
        rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).max(100),
        caption: z.string().optional(),
      },
      example: { id: "top", component: "Table", columns: ["Region", "Revenue"], rows: [["Europe", 1200], ["Asia Pacific", 950]], caption: "Top regions" },
    },
    Link: basicComponents.Link,
    Checklist: {
      description: "A list of steps showing which are done.",
      props: { items: z.array(z.strictObject({ label: dynamicString, done: z.boolean().optional() })).min(1).max(30) },
      example: { id: "plan", component: "Checklist", items: [{ label: "Find the tables", done: true }, { label: "Check the join" }] },
    },
    Chips: {
      description:
        "Short choices a person can pick with one press, such as follow-up questions or tables to look at. The chosen chip is sent back in the event context as `value`. " +
        "An item is its text, or `{ label, value }` when what is sent differs from what is shown. " +
        "Give `selected` a data path and a press writes the chip's value there; bind another component's prop to that path and it follows at once, with no agent (chips whose values are SELECT statements switch a QueryResult whose `sql` is bound to it). Set the path in the data model to the value that starts selected.",
      props: {
        items: z.array(z.union([z.string(), z.strictObject({ label: z.string(), value: z.string() })])).min(1).max(12),
        selected: dataBinding.optional().describe("Where the pressed chip's value is written in this surface's data model. The chip holding the value there is shown as pressed."),
        action,
      },
      example: { id: "next", component: "Chips", items: ["Break down by region", "Show last year"], action: { event: { name: "choose" } } },
    },
    DecisionCard: {
      description:
        "Asks a person to choose between options before you continue. Mark the option you recommend. The chosen option's id is sent back in the event context as `choice`.",
      props: {
        title: dynamicString,
        detail: dynamicString.optional(),
        options: z
          .array(z.strictObject({ id: z.string(), label: z.string(), description: z.string().optional(), recommended: z.boolean().optional() }))
          .min(2)
          .max(6),
        action,
      },
      example: {
        id: "grain",
        component: "DecisionCard",
        title: "Which revenue should I use?",
        detail: "The two tables disagree for March.",
        options: [
          { id: "ledger", label: "Finance ledger", description: "Certified, updated nightly.", recommended: true },
          { id: "orders", label: "Orders table", description: "Live, but includes returns." },
        ],
        action: { event: { name: "decide" } },
      },
    },
    AskCard: {
      description:
        "Asks a person one thing and waits for them without blocking the run. One component for every kind, one `answer` event whatever they do: `answer` (a text box; Send or I don't know), `choice` (`options` as cards, optionally `allowOther`; nothing is picked until they choose), `file` (they pick a file, which goes to the app, not to you; the event carries only the file names), `connector` (a source to connect; Connect, then Continue, or Skip this step), `approval` (a held action: its `sql`, `statements`, `engine` and why it is `held`; Approve or Reject with a note; SQL that is too long is opened in full before it can be approved), `review` (a result to check, with a short `summary` list; Approve or Request changes). Write one clear `question`. Give `step` and `run` only inside a run. Set `settled` (`{ action, value?, note?, files? }`) to show it answered, read-only. The event context carries `kind`, `action` and what that action has: `value`, `note`, `choice`, `files`.",
      props: {
        kind: z.enum(["answer", "choice", "file", "connector", "approval", "review"]),
        question: dynamicString.describe("The one clear question, or for a connector what to connect and why."),
        asker: z
          .strictObject({ name: z.string().max(80).describe("Who asks, named in the title: \"Data agent needs an answer\".") })
          .optional()
          .describe("The agent or step asking, by the name the person knows it by. Left out, the title names no one: \"An answer is needed\"."),
        title: dynamicString.optional().describe("Replaces \"<name> needs an answer\"."),
        step: z.string().max(80).optional().describe("In a run only: \"Step 1 of 2\"."),
        run: z.string().max(120).optional().describe("In a run only: the run's name."),
        placeholder: z.string().optional().describe("For `answer`: hint text in the box."),
        options: z.array(z.strictObject({ id: z.string(), label: z.string(), description: z.string().optional() })).min(2).max(8).optional().describe("For `choice`."),
        allowOther: z.boolean().optional().describe("For `choice`: adds \"Something else…\", which opens a text box."),
        types: z.array(z.string()).max(8).optional().describe("For `file`: the kinds of file asked for, as extensions (\"PDF\"). Left out: everything chat attachments take."),
        maxSizeMb: z.number().positive().optional().describe("For `file`: the largest file, in MB."),
        multiple: z.boolean().optional().describe("For `file`: more than one file."),
        workspaceFiles: z.boolean().optional().describe("For `file`: offers From workspace files, which answers `attach` with the value \"workspace\"."),
        connector: z.strictObject({ name: z.string(), connected: z.boolean().optional() }).optional().describe("For `connector`. Update `connected` when it is; the button becomes Continue."),
        sql: z.string().optional().describe("For `approval`: the held SQL."),
        statements: z.number().int().min(1).optional().describe("For `approval`: how many statements."),
        engine: z.string().optional().describe("For `approval`: where it would run, such as Teradata."),
        held: z.string().optional().describe("For `approval`: why it is held, such as \"Held by Safe defaults: writes need a review\"."),
        truncated: z.boolean().optional().describe("For `approval`: you cut the SQL short."),
        summary: z.array(z.string()).max(8).optional().describe("For `review`: a short list of what was found."),
        busy: z.boolean().optional().describe("The answer is being sent: the buttons wait."),
        error: z.string().optional().describe("Something went wrong sending the answer."),
        settled: z
          .strictObject({
            action: z.enum(["send", "skip", "choose", "approve", "reject", "request_changes", "connect", "continue", "attach"]),
            value: z.string().optional(),
            note: z.string().optional(),
            choice: z.string().optional(),
            files: z.array(z.string()).optional(),
          })
          .optional()
          .describe("Already answered: the card is shown read-only with what was answered."),
        action,
      },
      example: {
        id: "database",
        component: "AskCard",
        kind: "choice",
        question: "Which database should I load the tables into?",
        asker: { name: "Data agent" },
        options: [
          { id: "sales", label: "sales", description: "Where the revenue tables live." },
          { id: "sandbox", label: "sandbox", description: "A scratch area." },
        ],
        allowOther: true,
        action: { event: { name: "answer" } },
      },
    },
    AskPointer: {
      description: "A line in a thread that points back to an `AskCard` still waiting on the person: \"Waiting on you: <question>. Go to the question\". It scrolls to the card and focuses it.",
      props: { question: dynamicString, target: z.string().describe("The id of the AskCard component it points to.") },
      example: { id: "database-pointer", component: "AskPointer", question: "Which database should I load the tables into?", target: "database" },
    },
    Sparkline: {
      description:
        "A word-sized trend line beside its latest value, worked out by the database: no axes, grid or legend. Use it in a table of figures or beside a Metric to show direction; use Chart when the values themselves must be read.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement."),
        filters: FILTERS.optional(),
        x: z.string().describe("The date or time column the line runs along."),
        grain: z.enum(["minute", "hour", "day", "week", "month", "quarter", "year"]),
        column: z.string().optional(),
        aggregate: z.enum(AGGREGATES),
        label: dynamicString,
        format: z.enum(["number", "compact", "currency", "percent"]).optional(),
        currency: z.string().length(3).optional(),
        points: z.number().int().min(2).max(120).optional(),
        ...MESSAGES,
      },
      query: { columns: ["x", "column", "filters/*/column"] },
      example: { id: "trend", component: "Sparkline", sourceId: "lake", sql: "SELECT * FROM orders", x: "ordered_at", grain: "month", column: "amount", aggregate: "sum", label: "Revenue", format: "currency" },
    },
    BulletGraph: {
      description:
        "One measure against a target and named bands (poor, fair, good), as a bar from zero. Use it instead of a gauge or a traffic light when a number needs judging against a goal.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement."),
        filters: FILTERS.optional(),
        column: z.string().optional(),
        aggregate: z.enum(AGGREGATES),
        label: dynamicString,
        target: z.number().optional(),
        ranges: z.array(z.strictObject({ to: z.number(), label: z.string() })).min(1).max(5).describe("Where each band ends, lowest first. The last end is the end of the scale."),
        format: z.enum(["number", "compact", "currency", "percent"]).optional(),
        currency: z.string().length(3).optional(),
        ...MESSAGES,
      },
      query: { columns: ["column", "filters/*/column"] },
      example: {
        id: "goal",
        component: "BulletGraph",
        sourceId: "lake",
        sql: "SELECT * FROM orders",
        column: "amount",
        aggregate: "sum",
        label: "Revenue",
        format: "currency",
        target: 2000000,
        ranges: [{ to: 1000000, label: "Poor" }, { to: 1800000, label: "Fair" }, { to: 3000000, label: "Good" }],
      },
    },
    SmallMultiples: {
      description:
        "One small chart for each value of a column, side by side on the same axes, so many groups compare by shape: sales by month for every region. Use it in place of one chart with more than four or five series. The database works out every panel; the largest groups come first and `maxPanels` bounds them. The event, if given, is sent with `panel` and `value` when a person clicks a point.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement."),
        filters: FILTERS.optional(),
        by: z.string().describe("The column with one panel for each of its values. Choose one with few distinct values."),
        type: z.enum(["line", "bar", "area", "scatter"]).optional().describe("How every panel is drawn. Defaults to line."),
        x: z.string().describe("Column for each panel's x axis."),
        xGrain: z.enum(["day", "week", "month", "quarter", "year"]).optional().describe("Group a date or time x column by this."),
        y: z.strictObject({ column: z.string().optional(), aggregate: z.enum(AGGREGATES), label: z.string().optional() }).describe("The one measure every panel draws."),
        maxPanels: z.number().int().min(2).max(24).optional().describe("The most panels drawn. Defaults to 12."),
        sharedScale: z.boolean().optional().describe("One y scale for every panel, so heights compare across them. Defaults to true; false lets each panel fill its own height, for comparing shapes only."),
        panelHeight: z.number().int().min(80).max(400).optional().describe("Each panel's height in pixels. Defaults to 140."),
        yFormat: z.enum(["number", "compact", "currency", "percent"]).optional(),
        label: dynamicString.optional().describe("What the charts show, for assistive technology."),
        action: action.optional(),
        ...MESSAGES,
      },
      query: { columns: ["by", "x", "y/column", "filters/*/column"] },
      example: { id: "by-region", component: "SmallMultiples", sourceId: "lake", sql: "SELECT * FROM orders", by: "region", x: "ordered_at", xGrain: "month", y: { column: "amount", aggregate: "sum", label: "Sales" }, yFormat: "compact" },
    },
    CohortGrid: {
      description:
        "How groups that began at different times hold up over the periods after: retention by signup month, repeat orders by first-order quarter. A row for each group, a column for each period since it began, each cell a share of where the group started. The query must already hold, for each row, its group and how many whole periods after the group began it happened (0 for the first); the database counts, the grid lays the triangle out. The event, if given, is sent with `cohort`, `period` and `value` when a person presses a cell.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement with a row for each thing counted, its group and its period number."),
        filters: FILTERS.optional(),
        cohort: z.string().describe("The column that names each group: the month a customer signed up."),
        cohortGrain: z.enum(["day", "week", "month", "quarter", "year"]).optional().describe("Group a date or time cohort column by this."),
        period: z.string().describe("The column of whole numbers saying how many periods after its group began a row happened: 0, 1, 2."),
        column: z.string().optional().describe("What is counted in each cell, such as the customer id. Leave out to count rows."),
        aggregate: z.enum(AGGREGATES).optional().describe("Defaults to count_distinct with a column and count without."),
        show: z.enum(["share", "value"]).optional().describe("share (the default) writes each cell as a share of its group's first period; value writes the number itself."),
        periodLabel: z.string().max(24).optional().describe('What a period is called in the headings: "Month", "Week".'),
        maxCohorts: z.number().int().min(2).max(60).optional().describe("The most groups drawn, the latest kept. Defaults to 24."),
        maxPeriods: z.number().int().min(1).max(36).optional().describe("The most periods drawn. Defaults to 12."),
        label: dynamicString.optional().describe("What the grid shows, as its caption."),
        action: action.optional(),
        ...MESSAGES,
      },
      query: { columns: ["cohort", "period", "column", "filters/*/column"] },
      example: { id: "retention", component: "CohortGrid", sourceId: "lake", sql: "SELECT customer_id, signup_month, months_since_signup FROM customer_activity", cohort: "signup_month", period: "months_since_signup", column: "customer_id", periodLabel: "Month", label: "Customers still ordering, by signup month" },
    },
    MetricTree: {
      description:
        "A headline number broken into the numbers that drive it, each worked out by the database and each saying how far it moved: revenue into orders and average order value, or into its regions. Every node names its `parent`; the one with none is the headline. Use it to answer why a number moved; use Metric for one number and a bar chart to rank many. Set `additive` only where the numbers under a node add up to it. The event, if given, is sent with the node's `id` and `label` when a person presses its number.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement every number is worked out over."),
        filters: FILTERS.optional(),
        nodes: z
          .array(
            z.strictObject({
              id: z.string().max(60),
              parent: z.string().optional().describe("The id of the number this one helps explain. Leave out for the headline; exactly one node has none."),
              label: z.string().max(80),
              column: z.string().optional().describe("Leave out only for count, which then counts rows."),
              aggregate: z.enum(AGGREGATES),
              filters: FILTER_LIST.optional().describe("Rows this node is narrowed to, on top of the tree's filters: one region, one channel."),
              format: z.enum(["number", "compact", "currency", "percent"]).optional(),
              currency: z.string().length(3).optional(),
              better: z.enum(["up", "down"]).optional().describe('Which way is good for this number: "up" for revenue, "down" for refunds.'),
              note: z.string().max(120).optional().describe('How this number comes from the ones under it: "Orders × average order value".'),
            }),
          )
          .min(1)
          .max(40)
          .describe("Every number, the headline first, each under its parent in the order drawn."),
        compare: z
          .strictObject({
            filters: FILTERS.describe("The rows to compare with, in place of the tree's own filters: last month, last year."),
            label: z.string().max(60).describe('What they are, read after the change: "last month".'),
          })
          .optional()
          .describe("The same numbers over other rows; each node then says how far it moved from them."),
        additive: z.boolean().optional().describe("True only where the numbers under a node are parts that add up to it (revenue by region): each is then also written as a share of the one above."),
        openDepth: z.number().int().min(1).max(6).optional().describe("How many levels start open. Defaults to 2."),
        label: dynamicString.optional().describe("What the tree shows, for assistive technology."),
        action: action.optional(),
        ...MESSAGES,
      },
      query: { columns: ["nodes/*/column", "nodes/*/filters/*/column", "filters/*/column", "compare/filters/*/column"] },
      example: {
        id: "why-revenue",
        component: "MetricTree",
        sourceId: "lake",
        sql: "SELECT * FROM orders",
        nodes: [
          { id: "revenue", label: "Revenue", column: "amount", aggregate: "sum", format: "currency", better: "up", note: "Orders × average order value" },
          { id: "orders", parent: "revenue", label: "Orders", aggregate: "count", better: "up" },
          { id: "value", parent: "revenue", label: "Average order value", column: "amount", aggregate: "avg", format: "currency", better: "up" },
        ],
      },
    },
    GeoMap: {
      description:
        "A number for each place, as a map shaded from zero, with the same numbers in a table. Use it only when where things are is the point; a sorted bar chart compares places better. `map` names shapes the host offers (ask which, or use the ones your instructions list); you cannot send shapes. Values in the `region` column must be the shapes' names: a place the map does not have is listed, not drawn. The event, if given, is sent with `region` and `value` when a person presses a place.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement."),
        filters: FILTERS.optional(),
        map: z.string().min(1).max(64).describe("The name of a map the host offers, such as \"us-states\" or \"world\"."),
        region: z.string().describe("The column that names each row's place, as the map names it."),
        value: z.strictObject({ column: z.string().optional(), aggregate: z.enum(AGGREGATES), label: z.string().optional() }).describe("The measure each place is shaded by."),
        format: z.enum(["number", "compact", "currency", "percent"]).optional(),
        height: HEIGHT.optional(),
        label: dynamicString.optional().describe("What the map shows, for assistive technology."),
        action: action.optional(),
        ...MESSAGES,
      },
      query: { columns: ["region", "value/column", "filters/*/column"] },
      example: { id: "by-state", component: "GeoMap", sourceId: "lake", sql: "SELECT * FROM orders", map: "us-states", region: "state", value: { column: "amount", aggregate: "sum", label: "Sales" }, format: "currency" },
    },
    DateRangePicker: {
      description:
        "A button that says the date range in force and opens the ways to change it: relative ranges (last 30 days, this quarter) and \"Custom\", a calendar to press a first and a last day on. It writes the range for `column` into `filters`, a path in the surface's data model, and keeps every other filter there; give the page's Chart, Metric, DataGrid and the rest `filters: { \"@path\": \"/filters\" }` with the same path and they follow it. A relative range stays relative, so a saved page moves with the calendar. Put the starting range in the data model with updateDataModel, as `{ column, op: \"since\", values: [\"30d\"] }`. Use it, with FilterSearch and FilterSelect, for the date a page is read by; use FilterBar when people filter on any column. The event, if given, is sent with `filters` on every change.",
      props: {
        label: dynamicString.describe("What the range is of: \"Order date\"."),
        column: z.string().describe("The date or time column the range filters."),
        filters: dataBinding.describe("Where the filter list is kept in the surface's data model, e.g. { \"@path\": \"/filters\" }."),
        presets: z.array(z.enum(["7d", "30d", "90d", "12m", "month", "quarter", "year"])).max(7).optional().describe("The relative ranges offered. Left out or empty: all of them."),
        required: z.boolean().optional().describe("Leave out \"All time\", for a page too large to read unfiltered."),
        min: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "A day is written YYYY-MM-DD.").optional().describe("The earliest day that can be chosen, as YYYY-MM-DD."),
        max: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "A day is written YYYY-MM-DD.").optional().describe("The latest day that can be chosen, as YYYY-MM-DD."),
        action: action.optional(),
      },
      example: { id: "dates", component: "DateRangePicker", label: "Order date", column: "ordered_at", filters: { "@path": "/filters" }, presets: ["7d", "30d", "90d", "year"] },
    },
    FilterSearch: {
      description:
        "A labelled search box for one text column, such as \"Search by name\". What is typed becomes a `contains` filter for `column` in `filters`, a path in the surface's data model, keeping other filters there; views given the same `filters` path follow it. To search several columns, have the query make one (`name || ' ' || email AS search_text`) and name that. For the few filters a page is read by, beside FilterSelect and DateRangePicker; FilterBar is for any filter on any column.",
      props: {
        label: dynamicString.describe("What is searched: \"Search by name\"."),
        column: z.string().describe("The text column searched."),
        filters: dataBinding.describe("The shared filter list, e.g. { \"@path\": \"/filters\" }."),
        placeholder: z.string().max(80).optional().describe("A hint in the empty box: \"Name contains…\"."),
        action: action.optional(),
      },
      example: { id: "search", component: "FilterSearch", label: "Search by name", column: "customer", filters: { "@path": "/filters" }, placeholder: "Name contains…" },
    },
    FilterSelect: {
      description:
        "A labelled choice of one column's values: a select, or with `display: \"segmented\"` a bar of a few. Choosing writes an `eq` filter for `column` (`in` with `multiple`) into `filters`, a path in the surface's data model, keeping other filters there; views given the same `filters` path follow it. `value` also writes the choice to a path of its own; give `filters`, `value` or both. The choices are `options`, or the column's distinct values read with `sourceId` and `sql`. For the few filters a page is read by, beside FilterSearch and DateRangePicker; FilterBar is for any filter on any column.",
      props: {
        label: dynamicString.describe("What is chosen: \"Plan\"."),
        column: z.string().describe("The column the choice filters."),
        filters: dataBinding.optional().describe("The shared filter list, e.g. { \"@path\": \"/filters\" }."),
        value: dataBinding.optional().describe("A path that also gets the chosen value (a list with `multiple`; null when cleared)."),
        options: z
          .array(z.union([z.string(), z.strictObject({ label: z.string(), value: z.union([z.string(), z.number(), z.boolean()]) })]))
          .min(1)
          .max(50)
          .optional()
          .describe("The choices in order: text, or { label, value }. Leave out to read them from the database."),
        values: VALUES.optional().describe("In place of `options`: the page's `values` map (or a binding to it); its keys are the choices, in its order, with its labels."),
        words: z.boolean().optional().describe('Show codes among the choices as words (`IN_PROGRESS` as "In progress"); the filter still gets the code.'),
        sourceId: dynamicString.optional().describe("With `sql`, read the choices from the database: the distinct values of `column`, up to 50."),
        sql: dynamicString.optional().describe("A single read-only SELECT statement."),
        display: z.enum(["select", "segmented"]).optional().describe("\"segmented\" is one bar for up to six choices."),
        multiple: z.boolean().optional().describe("Allow several values, drawn as chips."),
        required: z.boolean().optional().describe("Leave out \"All\", for a page that must always have a choice."),
        action: action.optional(),
      },
      refine: (component) =>
        component.filters === undefined && component.value === undefined
          ? { path: "/filters", message: "Give `filters` (the page's shared filter list, e.g. { \"@path\": \"/filters\" }), `value` (a path for the chosen value), or both. With neither, the choice goes nowhere." }
          : (component.sourceId === undefined) !== (component.sql === undefined)
            ? { path: component.sql === undefined ? "/sql" : "/sourceId", message: "Give `sourceId` and `sql` together to read the choices from the database, or neither and write `options`." }
            : component.options === undefined && component.values === undefined && component.sourceId === undefined
              ? { path: "/options", message: "Give `options` (or `values`), or `sourceId` and `sql` to read the column's values from the database." }
              : undefined,
      query: { columns: ["column"] },
      example: { id: "plan", component: "FilterSelect", label: "Plan", column: "plan", filters: { "@path": "/filters" }, options: ["Pro", "Team", "Free"] },
    },
    ExportButton: {
      description:
        "A button that saves a query's whole result as a CSV file, with the filters and sort given, not only the rows on screen. The backend writes the file and bounds it; the button says how many rows were saved and whether the limit cut it short. Put it beside the grid or chart it exports, with the same `sql` and `filters`.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement."),
        filters: FILTERS.optional(),
        sorts: SORTS.optional(),
        columns: z.array(z.string()).min(1).max(200).optional().describe("Save only these columns, in this order."),
        name: z.string().min(1).max(80).regex(/^[\w .-]+$/, "A file name takes letters, digits, spaces, dots, dashes and underscores.").optional().describe("The file's name without its ending. Defaults to \"export\"."),
        label: dynamicString.optional().describe("The button's words. Defaults to \"Export CSV\"."),
      },
      query: { columns: ["columns/*", "sorts/*/column", "filters/*/column"] },
      example: { id: "save", component: "ExportButton", sourceId: "lake", sql: "SELECT * FROM orders", name: "orders", sorts: [{ column: "ordered_at", desc: true }] },
    },
    TreeTable: {
      description:
        "Rows that hold other rows, with columns: accounts and their sub-accounts, a bill of materials, an organisation with its totals. Each row names its `parent`; a person opens and closes a row to see what it holds. Use it for values you already have, rolled up by you: it runs no query and adds nothing up. For rows of a query use DataGrid, or PivotTable for totals by group. Past its `height` it scrolls and draws only the rows in view. The event, if given, is sent with the row's `id` when a person chooses it.",
      props: {
        label: dynamicString.describe("What the table holds, for assistive technology."),
        columns: z.array(z.strictObject({ id: z.string(), label: z.string(), align: z.enum(["start", "end"]).optional().describe("Numbers align to the end.") })).min(1).max(12).describe("The first column holds each row's name and its indent."),
        rows: z
          .array(z.strictObject({ id: z.string(), parent: z.string().optional().describe("The id of the row this one is inside. Leave out for a top row."), cells: z.record(z.string(), z.union([z.string(), z.number()])).describe("The row's value for each column id.") }))
          .min(1)
          .max(2000)
          .describe("Every row, in the order it is drawn among its siblings."),
        expanded: z.array(z.string()).max(2000).optional().describe("The ids of the rows that start open."),
        checkboxes: z.boolean().optional().describe("Rows can be picked, several at once, from a check mark on each. Off by default."),
        selected: z.array(z.string()).max(2000).optional().describe("With `checkboxes`: the ids of the rows picked. What a person picks comes back as this prop in the component's controls."),
        height: HEIGHT.optional(),
        action: action.optional(),
      },
      example: {
        id: "costs",
        component: "TreeTable",
        label: "Costs by account",
        columns: [{ id: "name", label: "Account" }, { id: "actual", label: "Actual", align: "end" }],
        rows: [
          { id: "ops", cells: { name: "Operations", actual: "$420,000" } },
          { id: "hosting", parent: "ops", cells: { name: "Hosting", actual: "$240,000" } },
          { id: "support", parent: "ops", cells: { name: "Support", actual: "$180,000" } },
        ],
        expanded: ["ops"],
      },
    },
    StepFlow: {
      description:
        "Where multi-step work stands: onboarding, connecting a source, a cleaning or transformation run. Give a step the status `waiting` when the work has stopped for the person, and say in `detail` what you need from them.",
      props: {
        label: dynamicString,
        steps: z
          .array(z.strictObject({ id: z.string(), title: z.string(), detail: z.string().optional(), status: z.enum(["done", "current", "waiting", "pending", "failed", "skipped"]).optional().describe("Leave out when `current` says where the work is.") }))
          .min(1)
          .max(20),
        current: z
          .union([z.number().int().min(1), dynamicString])
          .optional()
          .describe("The step under way, as its number from 1 or its id, or a binding such as { \"@path\": \"/step\" } so a form's progress follows it: steps before it are done, later ones pending. A step's own `status` wins."),
      },
      refine: (component) =>
        component.current === undefined && Array.isArray(component.steps) && component.steps.some((step) => (step as { status?: unknown }).status === undefined)
          ? { path: "/current", message: "Give each step a `status`, or give `current` (the step's number from 1, its id, or a binding such as { \"@path\": \"/step\" }) to say where the work is." }
          : undefined,
      example: {
        id: "flow",
        component: "StepFlow",
        label: "Connect the sales lake",
        steps: [
          { id: "find", title: "Find the tables", status: "done" },
          { id: "secret", title: "Add the credential on the server", detail: "Set LAKE_KEY_ID and LAKE_SECRET, then tell me.", status: "waiting" },
          { id: "test", title: "Test the connection", status: "pending" },
        ],
      },
    },
    PlanReview: {
      description:
        "A plan a person must approve before you act: cleaning steps, transformations, a connection to set up. List every step with what it changes; mark anything that removes or overwrites data or widens access as `risk: \"high\"` (it starts unticked). The event context carries `approved`, the ticked `stepIds` and any `note`. Do only the approved steps.",
      props: {
        title: dynamicString,
        summary: dynamicString.optional(),
        proposedBy: z.string().optional().describe("Your name, so the person knows who wrote the plan."),
        steps: z
          .array(
            z.strictObject({
              id: z.string(),
              title: z.string(),
              detail: z.string().optional(),
              sql: z.string().optional().describe("What the step would run, for review only."),
              kind: z.string().optional(),
              affects: z.string().optional(),
              risk: z.enum(["low", "medium", "high"]).optional(),
              required: z.boolean().optional(),
            }),
          )
          .min(1)
          .max(20),
        action,
      },
      example: {
        id: "clean",
        component: "PlanReview",
        title: "Clean the orders table",
        summary: "Three fixes before it feeds the revenue dashboard.",
        proposedBy: "Analyst agent",
        steps: [
          { id: "trim", title: "Trim spaces from region", kind: "Clean", affects: "412 of 58,000 rows", sql: "SELECT TRIM(region) AS region FROM orders" },
          { id: "dedupe", title: "Remove repeated order IDs", kind: "Clean", affects: "37 rows removed", risk: "high" },
        ],
        action: { event: { name: "plan_decided" } },
      },
    },
    ActionReceipt: {
      description:
        "What happened after a person approved something: the outcome, who approved it and why, what ran, what changed, and whether it can be undone. Send one after every approved action that changed something, including a failed one. Give `undo` only when undoing is really possible, with `until` when it stops being; leave it out and the receipt says it cannot be undone. The `undo` event is a request: confirm it with the person before acting.",
      props: {
        title: dynamicString,
        outcome: z.enum(["done", "partial", "failed"]),
        summary: dynamicString.optional(),
        ranAt: z.string().optional().describe("ISO time it ran."),
        ranBy: z.string().optional().describe("What ran it: you, a pipeline, a service."),
        approvedBy: z.array(z.strictObject({ by: z.string(), at: z.string().optional(), reason: z.string().optional() })).max(10).optional(),
        sql: z.string().optional().describe("What ran, for the record. Never run from the receipt."),
        changes: z.array(z.strictObject({ label: z.string(), before: z.string().optional(), after: z.string() })).max(20).optional(),
        undo: z.strictObject({ label: z.string(), description: z.string().optional(), until: z.string().optional() }).optional(),
        action: action.optional(),
      },
      example: {
        id: "receipt",
        component: "ActionReceipt",
        title: "Rebuilt orders_clean",
        outcome: "done",
        summary: "58,000 rows replaced with 57,963 after removing repeated order IDs.",
        ranAt: "2026-11-13T10:04:00Z",
        ranBy: "sales pipeline",
        approvedBy: [{ by: "Ada", at: "2026-11-13T10:02:00Z", reason: "Counts checked against finance" }],
        changes: [{ label: "Rows", before: "58,000", after: "57,963" }],
        undo: { label: "Restore the previous version", description: "Restores the table as it was at 10:03. Rows added since then are lost.", until: "2026-11-20T10:04:00Z" },
        action: { event: { name: "undo_requested" } },
      },
    },
    PiiReview: {
      description:
        "A review of a table's columns for personal data before it is shared, charted or sent to a model. Flag a column with the kind of data you suspect and how you know (`basis`); the person chooses the treatment and confirms. The event context carries `table`, `columns` (name, category, action) and `confirmed`. Never treat your own flags as the decision.",
      props: {
        table: z.string(),
        purpose: dynamicString.optional(),
        columns: z
          .array(
            z.strictObject({
              name: z.string(),
              type: z.string().optional(),
              category: z
                .enum(["name", "email", "phone", "address", "government_id", "financial", "date_of_birth", "network", "location", "credential", "health", "demographic"])
                .optional(),
              basis: z.enum(["name", "values", "person"]).optional(),
              action: z.enum(["keep", "mask", "hash", "generalize", "drop"]).optional(),
            }),
          )
          .min(1)
          .max(200),
        action,
      },
      example: {
        id: "pii",
        component: "PiiReview",
        table: "customers",
        purpose: "Before sharing with the marketing workspace.",
        columns: [
          { name: "customer_id", type: "BIGINT" },
          { name: "email", type: "VARCHAR", category: "email", basis: "name" },
          { name: "birth_date", type: "DATE", category: "date_of_birth", basis: "name" },
        ],
        action: { event: { name: "pii_decided" } },
      },
    },
    ThemeSwitch: basicComponents.ThemeSwitch,
    SqlProposal: {
      description:
        "SQL you propose, shown for review. It never runs on its own: a person presses Run, and the result appears beneath it. The event, if given, is sent with `sql` when they do.",
      props: { sourceId: dynamicString, sql: dynamicString, title: z.string().optional(), action: action.optional() },
      example: { id: "proposal", component: "SqlProposal", sourceId: "lake", title: "Revenue by region", sql: "SELECT region, SUM(amount) AS revenue FROM orders GROUP BY region" },
    },
    SqlEditor: {
      description: "An editor for a person to write or change SQL. The event is sent with `sql` when they run it.",
      props: { sql: dynamicString.optional(), dialect: z.enum(["standard", "duckdb", "teradata", "postgres"]).optional(), action: action.optional() },
      example: { id: "editor", component: "SqlEditor", sql: "SELECT * FROM orders", action: { event: { name: "run" } } },
    },
    ObjectBrowser: {
      description:
        "A tree of the source's catalogs, schemas, tables and columns, with the tables each one joins. Use it when a person needs to look around. The event is sent with `table` (and `column`) when they pick something. " + OPENED_NOTE,
      props: { sourceId: dynamicString, height: z.number().int().min(200).max(1200).optional(), checkboxes: z.boolean().optional().describe("A check mark on every row that can be picked, so a person sees they can pick several (Ctrl or ⌘ click and Shift click do the same)."), opened: openedBinding, action: action.optional() },
      example: { id: "browse", component: "ObjectBrowser", sourceId: "lake", height: 360 },
    },
    ReportBuilder: {
      description:
        "A report built from pills: the dashboard pattern. `fields` are the report's pills (attributes, metrics, derived metrics), defined once so a metric means the same in every view. `tiles` are the views, each a set of shelves (`rows`, `split`, `values`, by pill id) drawn as a chart, a table, or headline numbers when there is nothing to break down by. Every tile follows `filters`, and a click on a bar filters the whole report. In build mode a person makes a view on the shelves and keeps it as a tile, edits pills, retitles, resizes and reorders; in view mode it is the dashboard alone with its filter bar. To write a report yourself, send `fields` and `tiles`; to leave it to the person, send only `sql` and pills are generated from its columns. What they change comes back as this component's controls, so read those first. Give `action` to show a box where they ask in words. Use it for anything with several views over one table or join; use separate Chart and Metric components only when the views read different queries.",
      props: {
        model: MODEL_NAME.optional(),
        sourceId: dynamicString.optional().describe("Where the query runs. Left out with `model`, the model's."),
        sql: dynamicString.optional().describe("A single read-only SELECT statement, wide enough for every view: a table, or a join. Left out with `model`, the model's."),
        title: z.string().optional(),
        fields: z.array(PILL).max(200).optional().describe("The report's pills. Left out, they are generated from the query's columns."),
        filters: FILTER_LIST.optional().describe("Filters every tile follows."),
        tiles: z
          .array(
            z.strictObject({
              id: z.string(),
              title: z.string().optional().describe("Left out, the shelves are read out: \"Refund rate by Category\"."),
              rows: z.array(z.string()).max(3).describe("Attributes to break down by, by pill id. Empty for headline numbers."),
              split: z.string().optional(),
              values: z.array(z.string()).min(1).max(6).describe("Metrics and derived metrics, by pill id."),
              view: z.enum(["chart", "table"]).optional(),
              chart: EXPLORE_CHART.optional(),
              span: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional().describe("How many of the report's three columns it takes."),
            }),
          )
          .max(24)
          .optional(),
        draft: z
          .strictObject({ rows: z.array(z.string()).max(3), split: z.string().optional(), values: z.array(z.string()).max(6), view: z.enum(["chart", "table"]).optional(), chart: EXPLORE_CHART.optional() })
          .optional()
          .describe("What is on the builder's shelves: a view you propose, for the person to add."),
        mode: z.enum(["build", "view"]).optional().describe("Leave out to let the person switch. \"view\" shows the dashboard alone."),
        action: action.optional(),
      },
      query: { columns: ["fields/*/column", "filters/*/column"] },
      example: {
        id: "report",
        component: "ReportBuilder",
        sourceId: "lake",
        sql: "SELECT * FROM orders",
        title: "Orders",
        fields: [
          { id: "region", kind: "attribute", label: "Region", column: "region" },
          { id: "ordered_at", kind: "attribute", label: "Month", column: "ordered_at", grain: "month" },
          { id: "amount", kind: "metric", label: "Revenue", column: "amount", aggregate: "sum", format: "currency" },
          { id: "orders", kind: "metric", label: "Orders", aggregate: "count" },
          { id: "per_order", kind: "derived", label: "Revenue per order", expression: "amount / orders", format: "currency" },
        ],
        tiles: [
          { id: "headline", rows: [], values: ["amount", "orders", "per_order"], span: 3 },
          { id: "by-region", rows: ["region"], values: ["amount"] },
          { id: "over-time", rows: ["ordered_at"], values: ["per_order"], span: 2 },
        ],
      },
    },
    SemanticModelEditor: {
      description:
        "A semantic model, to create, read and change: what one row is (the grain) and the columns that make it unique, where the rows come from (tables and joins, or a written query), and its dimensions (ways to break rows down), measures (a column summarised) and metrics (arithmetic over measures), each with who defined it. Every Explorer and ReportBuilder given this `model` takes its fields from it, so a change here changes every report on it. To propose a change, send `proposed` with the fields to add or replace (in the pill form: an attribute is a dimension, a metric a measure, a derived metric a metric), the names to remove and any change to the rows, and `proposedBy` with your name; read the model with describe_semantic_model first. To propose a new model, send `create` with its label and source and `proposed` with its rows and fields; read the tables with describe_table first and join from the table whose rows the model counts to tables that add one row of detail each. Either way it is shown as a draft, marked part by part and checked as it is made, and a person can change the joins, the grain, the key and every field before saving; nothing is kept until they save. What the person changes comes back as `proposed` in this component's controls. Give `action` to receive the `save` event, and the `ask` event with `text` when the person asks for something in words.",
      props: {
        model: MODEL_NAME.describe("The semantic model to show, or with `create` the name of the one to make."),
        create: z
          .strictObject({
            label: z.string().max(80).describe("Its name for people."),
            description: z.string().max(400).optional().describe("What it is for."),
            sourceId: z.string().describe("The source its rows come from."),
          })
          .optional()
          .describe("Propose a new model named `model`. Its rows and fields go in `proposed`. When a model of that name exists, the proposal is shown as a change to it instead."),
        proposed: z
          .strictObject({
            add: z.array(PILL).max(60).optional().describe("Fields to add, or to put in place of the field of the same id."),
            remove: z.array(z.string()).max(60).optional().describe("Names of fields to take out."),
            rows: SEMANTIC_ROWS.optional(),
          })
          .optional()
          .describe("A change you propose, or a new model's rows and fields. Shown as a draft for a person to read, change and save, or drop."),
        proposedBy: z.string().optional().describe("Who proposed it: your name. Shown above the changes."),
        action: action.optional(),
      },
      example: {
        id: "model",
        component: "SemanticModelEditor",
        model: "sales_lines",
        proposed: {
          add: [{ id: "cost_share", kind: "derived", label: "Cost share", expression: "cost / revenue", format: "percent", description: "Cost as a share of revenue." }],
          remove: ["brand"],
        },
        proposedBy: "the analytics agent",
        action: { event: { name: "model.saved" } },
      },
    },
    Explorer: {
      description:
        "Exploring a query with pills, as a person would in a BI tool but with nothing defined in advance. Each field is a pill: an attribute to break down by, a metric (a column summarised) or a derived metric (arithmetic over metrics: a rate, a margin). Leave `fields` out and pills are generated from the query's columns; send `fields` to add your own metrics and calculations, which a person can then edit. `rows`, `split` and `values` are what is on the shelves, by pill id, and draw a chart and the numbers behind it, worked out by the database. A person drags, presses and edits; what they did comes back as this component's controls, so read those before changing it. Give `action` to show a box where they ask in words, sent as the event with `text`. Use it when someone wants to look around a table or a join themselves; use Chart when you already know the view.",
      props: {
        model: MODEL_NAME.optional(),
        sourceId: dynamicString.optional().describe("Where the query runs. Left out with `model`, the model's."),
        sql: dynamicString.optional().describe("A single read-only SELECT statement: a table, or a join. Every pill is a column of it or a calculation over them. Left out with `model`, the model's."),
        fields: z.array(PILL).max(200).optional().describe("The pills. Left out, they are generated from the query's columns."),
        rows: z.array(z.string()).max(3).optional().describe("Attributes to break down by, by pill id. The first is the x axis."),
        split: z.string().optional().describe("An attribute whose values become separate series."),
        values: z.array(z.string()).max(6).optional().describe("Metrics and derived metrics to show, by pill id."),
        filters: FILTER_LIST.optional(),
        view: z.enum(["chart", "table"]).optional(),
        chart: EXPLORE_CHART.optional(),
        action: action.optional(),
      },
      query: { columns: ["fields/*/column", "filters/*/column"] },
      example: {
        id: "explore",
        component: "Explorer",
        sourceId: "lake",
        sql: "SELECT * FROM orders",
        fields: [
          { id: "region", kind: "attribute", label: "Region", column: "region" },
          { id: "amount", kind: "metric", label: "Revenue", column: "amount", aggregate: "sum", format: "currency" },
          { id: "orders", kind: "metric", label: "Orders", aggregate: "count" },
          { id: "per_order", kind: "derived", label: "Revenue per order", expression: "amount / orders", format: "currency" },
        ],
        rows: ["region"],
        values: ["per_order"],
      },
    },
    FilterBar: {
      description:
        "A \"Filter\" button that opens a builder for any filter on any column, for open-ended exploring only; names read as words. A page's own filters (by plan, by category, a search box, a date range) are FilterSelect, FilterSearch and DateRangePicker on the same `filters` path, placed beside or under the headline figures, never above the page's tabs. Active filters show as removable chips with Clear all; the builder offers each column's values from the database and quick date ranges that stay relative, and writes the list to `filters`, a path in the surface's data model; give every Chart, Metric, Sparkline, DataGrid and PivotTable on the page `filters: { \"@path\": \"/filters\" }` with the same path. The views should read the same columns as `sql`, since a filter on a column a view does not have fails. Put the starting filters in the data model with updateDataModel. The event, if given, is sent with `filters` on every change.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement whose columns can be filtered."),
        filters: dataBinding.describe("Where the filter list is kept in the surface's data model, e.g. { \"@path\": \"/filters\" }."),
        columns: z.array(z.string()).max(50).optional().describe("Offer only these columns."),
        labels: z.record(z.string(), z.string().max(120)).optional().describe('Words to show in place of column names, by column name ("Signed up" for created_at).'),
        action: action.optional(),
      },
      query: { columns: ["columns/*"] },
      example: { id: "filters", component: "FilterBar", sourceId: "lake", sql: "SELECT * FROM orders", filters: { "@path": "/filters" }, columns: ["region", "status", "ordered_at"] },
    },
    FileBrowser: {
      description:
        "A tree of folders and files: a source's storage (only the places it may read) and, with `local`, folders the person opens from their own computer, which their browser reads and nothing uploads. It shows names, sizes, dates and which table reads a file, never what a file holds. Use it when the data a person means is still files: to find what to bring in, or to see what a table reads. The event is sent with `path`, `name`, `place` and `format` when they open a file. You cannot read a local file; ask the person to load it.",
      props: {
        sourceId: dynamicString.optional().describe("List this source's storage. Leave out to offer only folders on the person's computer."),
        local: z.boolean().optional().describe("Offer \"Open a folder on this computer\"."),
        height: z.number().int().min(200).max(1200).optional(),
        checkboxes: z.boolean().optional().describe("A check mark on every row that can be picked, so a person sees they can pick several (Ctrl or ⌘ click and Shift click do the same)."),
        action: action.optional(),
      },
      example: { id: "files", component: "FileBrowser", sourceId: "lake", local: true, height: 360, action: { event: { name: "open_file" } } },
    },
    ModelDiagram: {
      description:
        "A relationship diagram: tables as cards with their columns and lines between the columns that join. A person can drag columns together to add joins. Use it to show or agree how tables relate. The event is sent with `sql`, `tables` and `joins` when they press Use as query.",
      props: {
        sourceId: dynamicString,
        tables: z.array(z.string()).min(1).max(12).describe("Tables to show."),
        joins: z
          .array(
            z.strictObject({
              left: z.string(),
              right: z.string(),
              keys: z.array(z.strictObject({ leftColumn: z.string(), rightColumn: z.string() })).min(1),
              inferred: z.boolean().optional().describe("True when you are guessing the join; it is then labelled Inferred."),
              declared: z.boolean().optional().describe("True when the backend reports it as a foreign key; it is then labelled Declared."),
              type: JOIN_TYPE.optional().describe("Which rows it keeps, read from `left` to `right`. Left out, only rows that match."),
            }),
          )
          .optional(),
        rowsFrom: z
          .boolean()
          .optional()
          .describe("The first table's rows are the result's rows: it is marked, the rest are laid out as its detail, and each join says whether it adds one row or can repeat rows. Use it to show which tables can be joined without double counting."),
        suggest: z
          .boolean()
          .optional()
          .describe("False to leave out joins the backend would guess from column names; the joins you send and those the source declares are still shown. Default true."),
        height: z.number().int().min(200).max(1200).optional(),
        action: action.optional(),
      },
      example: {
        id: "model",
        component: "ModelDiagram",
        sourceId: "lake",
        tables: ["orders", "customers"],
        joins: [{ left: "orders", right: "customers", keys: [{ leftColumn: "customer_id", rightColumn: "customer_id" }], inferred: true }],
        action: { event: { name: "use_model" } },
      },
    },
    DataSearch: {
      description: `A search box over tables and columns, by name or meaning. The event is sent with \`table\` when a person opens a result. ${OPENED_NOTE}`,
      props: {
        sourceId: dynamicString.optional(),
        opened: openedBinding,
        height: HEIGHT.optional().describe("How tall the search is, in pixels. The results scroll inside it. Left out, the list is as long as its results."),
        action: action.optional(),
      },
      example: { id: "find", component: "DataSearch", sourceId: "lake", opened: { "@path": "/table" }, height: 420 },
    },
    ObjectDetail: {
      description: `Everything known about one table: description, certification, columns with statistics and related tables. Bind \`table\` to a path (\`{ "@path": "/table" }\`) to show whichever table a search or graph in the same surface opened. ${OPENED_NOTE}`,
      props: { sourceId: dynamicString, table: dynamicString, opened: openedBinding, action: action.optional() },
      example: { id: "about", component: "ObjectDetail", sourceId: "lake", table: "orders" },
    },
    RelationshipGraph: {
      description: `A small map of one table and the tables it joins with or resembles. For several tables and their columns, use ModelDiagram. ${OPENED_NOTE}`,
      props: { sourceId: dynamicString, table: dynamicString, opened: openedBinding, action: action.optional() },
      example: { id: "around", component: "RelationshipGraph", sourceId: "lake", table: "orders" },
    },
    NodeGraph: {
      description:
        "Things and the links between them, drawn as a graph with the same things listed beside it: concepts in a glossary, tables in a model, systems and what they feed. You give the nodes and links; it reads no data. `group` is what kind of thing a node is (each group takes a colour and is named in the legend); `level` is how far along it is (drawn as how full the node is). Give `selected` a data path to mark the open node and to write the node a person opens there. Past 300 nodes it shows what is around the open node and says how many it left out. For tables and their joins use ModelDiagram; for a pipeline use PipelineGraph.",
      props: {
        label: z.string().describe("What the graph shows, for assistive technology."),
        nodes: z
          .array(z.object({ id: z.string().min(1), label: z.string(), description: z.string().optional(), group: z.string().optional(), level: z.enum(["full", "half", "outline"]).optional() }))
          .max(2000),
        links: z.array(z.object({ source: z.string(), target: z.string(), label: z.string().optional() })).max(8000),
        selected: z.union([z.string(), dataBinding]).optional().describe("The open node's id, or a data path that holds it and is written when a person opens a node."),
        groups: z.array(z.string()).max(12).optional().describe("The order groups take colours and appear in the legend."),
        levels: z.object({ full: z.string().optional(), half: z.string().optional(), outline: z.string().optional() }).optional().describe("What each level means, in words."),
        noun: z.string().optional().describe("What a node is called: \"term\" gives \"7 terms\"."),
        height: z.number().int().min(200).max(1200).optional(),
        action: action.optional(),
      },
      example: {
        id: "concepts",
        component: "NodeGraph",
        label: "Terms and how they are linked",
        noun: "term",
        nodes: [
          { id: "order", label: "Order", level: "full" },
          { id: "customer", label: "Customer", level: "half" },
          { id: "store", label: "Store", level: "outline" },
        ],
        links: [
          { source: "order", target: "customer", label: "placed by" },
          { source: "order", target: "store", label: "taken at" },
        ],
        levels: { full: "Certified", half: "Partly certified", outline: "Not certified" },
        selected: { "@path": "/term" },
        height: 360,
      },
    },
    AskData: {
      description: "A question box that answers from the catalog and cites the tables it used.",
      props: { sourceId: dynamicString.optional(), contextPackId: z.string().optional() },
      example: { id: "ask", component: "AskData", sourceId: "lake" },
    },
    ContextBuilder: {
      description: "Lets a person assemble the tables, columns and notes an agent should work from, and preview exactly what the agent will receive.",
      props: { name: z.string().optional(), tables: z.array(z.strictObject({ sourceId: z.string(), table: z.string() })).max(30).optional() },
      example: { id: "context", component: "ContextBuilder", name: "Sales analysis", tables: [{ sourceId: "lake", table: "orders" }] },
    },
    QueryPlan: {
      description: "How the database intends to run a query, without running it: the steps as a tree and the engine's own plan text. Use it to explain why a query is slow.",
      props: { sourceId: dynamicString, sql: dynamicString.describe("A single read-only SELECT statement.") },
      query: { columns: [] },
      example: { id: "plan", component: "QueryPlan", sourceId: "lake", sql: "SELECT region, SUM(amount) FROM orders GROUP BY region" },
    },
    SourceList: {
      description: "The data sources available, how each connects (by secret name only) and a button to test that its tables can be reached.",
      props: {},
      example: { id: "sources", component: "SourceList" },
    },
    PipelineGraph: {
      description:
        "A pipeline as a graph of sources, tables, views and sinks with the flows between them and each one's latest status. You supply the nodes and edges as the pipeline engine reported them. The event is sent with `id` and `name` when a node is chosen.",
      props: {
        nodes: z
          .array(
            z.strictObject({
              id: z.string(),
              name: z.string(),
              kind: z.enum(["source", "table", "view", "streamingTable", "materializedView", "temporaryView", "sink"]),
              status: STATUS.optional(),
              layer: z.enum(["bronze", "silver", "gold"]).optional(),
              rowsWritten: z.number().optional(),
              expectationsFailed: z.number().optional().describe("records that broke a row rule"),
              checksFailed: z.number().optional().describe("checks over the whole dataset that failed"),
            }),
          )
          .min(1)
          .max(200),
        edges: z.array(z.strictObject({ from: z.string(), to: z.string(), flowName: z.string().optional(), mode: z.enum(["streaming", "batch"]).optional() })).max(600),
        height: HEIGHT.optional(),
        action: action.optional(),
      },
      example: {
        id: "pipeline",
        component: "PipelineGraph",
        nodes: [
          { id: "files", name: "landing files", kind: "source" },
          { id: "raw", name: "orders_raw", kind: "streamingTable", layer: "bronze", status: "completed", rowsWritten: 12000 },
          { id: "daily", name: "daily_revenue", kind: "materializedView", layer: "gold", status: "running" },
        ],
        edges: [
          { from: "files", to: "raw", mode: "streaming" },
          { from: "raw", to: "daily" },
        ],
      },
    },
    AlertList: {
      description:
        "The alerts on a source, read from the alerts backend: what number each watches and when it fires, how it stands now and since when, how its last checks went, and who is told. Firing alerts come first. A person can check one now, mute it, ask to be told and delete it after confirming. Give `subscriber` (who the person is, as the backend knows them) to offer \"Tell me\". Give `action` to be told when they ask to edit one or to write a new one (`alert`, `name`); answer with an AlertEditor.",
      props: {
        sourceId: dynamicString.optional().describe("Only alerts that read this source."),
        subscriber: z.string().optional().describe("Who the person is, as the backend knows them."),
        history: z.number().int().min(1).max(60).optional().describe("Past checks marked beside each alert. Defaults to 12."),
        action: action.optional(),
      },
      example: { id: "alerts", component: "AlertList", sourceId: "lake" },
    },
    AlertEditor: {
      description:
        "An alert for a person to finish and save: one number from a query (a column and how it is summarised) and when it fires: above a limit, below one, or outside a range. Use it to propose an alert; nothing is stored until the person saves, and \"Check now\" lets them try it first without recording anything. The backend checks it on its own schedule (`every` is how often it is asked to) and tells the subscribers; you never check or send. The `saved` event carries the alert's id and version.",
      props: {
        sourceId: dynamicString,
        sql: dynamicString.describe("A single read-only SELECT statement."),
        column: z.string().optional().describe("The column the number is taken from. May be left out for a count of rows."),
        aggregate: z.enum(["sum", "avg", "count", "count_distinct", "min", "max", "median"]).optional().describe("Defaults to sum."),
        name: z.string().optional(),
        description: z.string().optional().describe("Why it matters and what to do when it fires."),
        comparison: z.enum(["above", "below", "outside"]).optional().describe("Defaults to above."),
        threshold: z.number().optional().describe("The limit; for outside, the lower one."),
        upper: z.number().optional().describe("Outside only: the upper limit."),
        every: z.enum(["15m", "1h", "6h", "1d", "7d"]).optional().describe("How often the backend is asked to check. Defaults to 1h."),
        subscribers: z.array(z.string()).max(50).optional().describe("Who is told, as names or addresses the backend understands."),
        proposedBy: z.string().optional().describe("Your name, so the person knows who proposed it."),
        action: action.optional(),
      },
      query: { columns: ["column"] },
      example: { id: "refund-alert", component: "AlertEditor", sourceId: "lake", sql: "SELECT * FROM orders WHERE status = 'refunded'", column: "amount", aggregate: "sum", name: "Refunds over plan", comparison: "above", threshold: 5000, every: "1h", proposedBy: "Analyst agent" },
    },
    ColumnLineage: {
      description:
        "Column-level lineage you already hold: tables from left to right as cards of their columns, with a line from each column to every column made from it. A person chooses a column to light what it is made from and what it feeds; it says so in a sentence and lists the links in a table. Use it to answer where a number comes from, or what breaks if a column changes. You give the tables and the edges; never guess an edge, and say `how` only when you know it (`condition` is a column that chose the rows: a filter, a join key or a group, not in the values). Use ColumnLineageView instead when the lineage backend should be asked.",
      props: {
        tables: z
          .array(
            z.strictObject({
              id: z.string().describe("Unique here; edges name tables by it."),
              name: z.string().optional().describe("What a person calls it. Defaults to the id."),
              kind: z.string().optional().describe("What it is, in a word or two: Source, Table, View."),
              columns: z.array(z.strictObject({ name: z.string(), type: z.string().optional(), description: z.string().optional() })).max(200),
            }),
          )
          .max(60),
        edges: z
          .array(
            z.strictObject({
              fromTable: z.string(),
              fromColumn: z.string(),
              toTable: z.string(),
              toColumn: z.string(),
              how: z.enum(["copied", "computed", "aggregated", "condition", "unknown"]).optional().describe("Defaults to unknown."),
              expression: z.string().optional().describe("The expression as written: price * quantity."),
            }),
          )
          .max(2000),
        selected: z.strictObject({ table: z.string(), column: z.string() }).optional().describe("The chosen column."),
        direction: z.enum(["both", "upstream", "downstream"]).optional().describe("Which way to follow the chosen column. Defaults to both."),
        show: z.enum(["all", "path"]).optional().describe("path draws only the chosen column's lineage. Defaults to all, which dims the rest."),
        label: z.string().optional().describe("Names the diagram: Revenue lineage."),
        height: z.number().int().min(160).max(1200).optional().describe("Largest height of the diagram in px. Defaults to 420."),
        action: action.optional(),
      },
      example: {
        id: "revenue-lineage",
        component: "ColumnLineage",
        label: "Revenue lineage",
        selected: { table: "orders_clean", column: "revenue" },
        tables: [
          { id: "orders_raw", kind: "Source", columns: [{ name: "price", type: "DECIMAL" }, { name: "quantity", type: "INTEGER" }, { name: "status", type: "VARCHAR" }] },
          { id: "orders_clean", kind: "Table", columns: [{ name: "revenue", type: "DECIMAL" }, { name: "status", type: "VARCHAR" }] },
          { id: "daily_sales", kind: "View", columns: [{ name: "revenue", type: "DECIMAL" }, { name: "orders", type: "BIGINT" }] },
        ],
        edges: [
          { fromTable: "orders_raw", fromColumn: "price", toTable: "orders_clean", toColumn: "revenue", how: "computed", expression: "price * quantity" },
          { fromTable: "orders_raw", fromColumn: "quantity", toTable: "orders_clean", toColumn: "revenue", how: "computed", expression: "price * quantity" },
          { fromTable: "orders_raw", fromColumn: "status", toTable: "orders_clean", toColumn: "status", how: "copied" },
          { fromTable: "orders_clean", fromColumn: "revenue", toTable: "daily_sales", toColumn: "revenue", how: "aggregated", expression: "sum(revenue)" },
          { fromTable: "orders_clean", fromColumn: "status", toTable: "daily_sales", toColumn: "revenue", how: "condition", expression: "status = 'paid'" },
          { fromTable: "orders_clean", fromColumn: "status", toTable: "daily_sales", toColumn: "orders", how: "condition", expression: "status = 'paid'" },
        ],
      },
    },
    ColumnLineageView: {
      description:
        "Column-level lineage read from the lineage backend: what one column is made from and what is made from it, or the same for every column of a table when `column` is left out. Drawn as ColumnLineage, with the column asked for chosen. The backend works the lineage out; you name where to start and how far to walk. Says so where no lineage is recorded.",
      props: {
        sourceId: dynamicString,
        table: dynamicString.describe("The table to start from, as the backend names it."),
        column: dynamicString.optional().describe("The column to start from. Left out, the walk starts from every column of the table."),
        direction: z.enum(["both", "upstream", "downstream"]).optional().describe("Defaults to both."),
        depth: z.number().int().min(1).max(20).optional().describe("How many steps to walk. Left out, the backend decides."),
        show: z.enum(["all", "path"]).optional().describe("path draws only the chosen column's lineage. Defaults to all."),
        label: z.string().optional(),
        height: z.number().int().min(160).max(1200).optional().describe("Largest height of the diagram in px. Defaults to 420."),
        action: action.optional(),
      },
      example: { id: "revenue-sources", component: "ColumnLineageView", sourceId: "lake", table: "daily_sales", column: "revenue", direction: "upstream" },
    },
    PipelineView: {
      description:
        "A pipeline the backend runs, live: its datasets and how they feed one another, its runs, and for each dataset its query, grain, key, columns, row rules and checks with the latest results, with buttons to run, check or rebuild it. Give `action` to hear when a person's run starts and ends (`started`, `finished`). Use PipelineGraph instead when you only have a description of a pipeline to draw.",
      props: { pipelineId: dynamicString, action: action.optional() },
      example: { id: "sales-pipeline", component: "PipelineView", pipelineId: "sales" },
    },
    DatasetReview: {
      description:
        "A new or changed pipeline dataset for a person to approve: its query, what it reads, its grain and key, columns and checks, and what changes from the saved version. Give it exactly what `propose_dataset` returned: `pipeline`, `dataset`, `expectedVersion` and `digest`. The person may change the grain, descriptions and checks, names themselves, and approves or rejects. Approving saves it on the server, which checks it again; it builds nothing, so run the pipeline afterwards if they want it built. The `decide` event says what they chose.",
      props: {
        pipeline: z.record(z.string(), z.unknown()).describe("The whole pipeline as it would be, as propose_dataset returned it."),
        dataset: z.string().describe("The dataset under review."),
        expectedVersion: z.number().int().min(0),
        digest: z.string().optional(),
        proposedBy: z.string().optional().describe("Your name, so the person knows who proposed it."),
        action: action.optional(),
      },
      example: {
        id: "review",
        component: "DatasetReview",
        pipeline: {
          id: "sales",
          name: "Sales",
          sourceId: "lake",
          datasets: [
            { name: "orders_clean", sql: "SELECT * FROM orders WHERE status IS NOT NULL", grain: "one row per order", primaryKey: ["order_id"] },
            {
              name: "region_revenue",
              sql: "SELECT region, SUM(amount) AS revenue FROM orders_clean GROUP BY region",
              inputs: ["orders_clean"],
              inputsDeclared: true,
              grain: "one row per region",
              primaryKey: ["region"],
              columns: [{ name: "region", type: "VARCHAR" }, { name: "revenue", type: "DOUBLE", description: "Sum of amount." }],
              checks: [{ name: "relationships_region", kind: "CHECK_KIND_RELATIONSHIPS", columns: ["region"], toTable: "orders_clean", toColumn: "region" }],
            },
          ],
        },
        dataset: "region_revenue",
        expectedVersion: 1,
        proposedBy: "Analyst agent",
        action: { event: { name: "dataset_decided" } },
      },
    },
    IngestWizard: {
      description: "Steps a person through bringing new files in: where they are, what the engine finds there, and which columns to keep, rename and retype. It writes configuration to review; it loads nothing.",
      props: { sourceId: dynamicString, location: z.string().optional().describe("Where the files are, to start from."), format: z.enum(["parquet", "delta", "iceberg", "csv", "json"]).optional() },
      example: { id: "ingest", component: "IngestWizard", sourceId: "lake", format: "parquet", location: "s3://acme-lake/landing/orders/*.parquet" },
    },
    RunHistory: {
      description: "The runs of a pipeline, newest first: how each ended, how long it took, what it refreshed and why it failed.",
      props: {
        runs: z
          .array(
            z.strictObject({
              id: z.string(),
              state: STATUS,
              startTime: z.string().describe("ISO 8601."),
              endTime: z.string().optional(),
              trigger: z.string().optional(),
              refreshKind: z.enum(["default", "refresh", "fullRefresh"]).optional(),
              datasets: z.array(z.string()).optional(),
              errorMessage: z.string().optional(),
            }),
          )
          .max(200),
      },
      example: {
        id: "runs",
        component: "RunHistory",
        runs: [{ id: "update-42", state: "completed", startTime: "2026-11-12T02:00:00Z", endTime: "2026-11-12T02:01:05Z", trigger: "schedule" }],
      },
    },
    QualityScorecard: {
      description:
        "Data quality over time: every check of every dataset with how it stands now, how long it has stood that way, and how it went in each of the last runs. Failing checks come first, and it says what began failing and what recovered in the latest run. You give the runs, oldest first, and for each check one result per run: the rows that broke it, 0 when it passed, null when that run did not make it. Counts come from the engine, never from you. Give `action` to hear when a person asks what breaks a check. With a pipeline backend use PipelineQuality, which reads the runs itself.",
      props: {
        runs: z.array(z.strictObject({ id: z.string(), at: z.string().describe("When it started, ISO 8601.") })).max(60).describe("Oldest first."),
        datasets: z
          .array(
            z.strictObject({
              name: z.string(),
              checks: z
                .array(
                  z.strictObject({
                    name: z.string(),
                    description: z.string().optional().describe("The check in words: order_id never repeats."),
                    severity: z.enum(["fail", "warn"]),
                    results: z.array(z.number().min(0).nullable()).max(60).describe("One per run, in the runs' order: rows that broke it, 0 for a pass, null when not made."),
                  }),
                )
                .max(200),
            }),
          )
          .max(200),
        label: z.string().optional().describe("Names the scorecard: Sales pipeline."),
        action: action.optional(),
      },
      example: {
        id: "quality-over-time",
        component: "QualityScorecard",
        label: "Sales pipeline",
        runs: [
          { id: "update-40", at: "2026-11-10T02:00:00Z" },
          { id: "update-41", at: "2026-11-11T02:00:00Z" },
          { id: "update-42", at: "2026-11-12T02:00:00Z" },
        ],
        datasets: [
          {
            name: "orders_clean",
            checks: [
              { name: "unique_order_id", description: "order_id never repeats", severity: "fail", results: [0, 0, 12] },
              { name: "not_null_status", description: "status is never empty", severity: "warn", results: [0, 0, 0] },
            ],
          },
        ],
      },
    },
    PipelineQuality: {
      description:
        "A pipeline's data quality over its last runs, read from the pipeline backend: every check with how it stands now, how long it has stood that way and how it went in each run. Give `action` to be sent the query that lists the rows breaking a check when a person asks for it (`dataset`, `check`, `sql`); offer that query, do not run it unasked.",
      props: { pipelineId: dynamicString, runs: z.number().int().min(1).max(60).optional().describe("How many runs back. Defaults to 12."), action: action.optional() },
      example: { id: "sales-quality", component: "PipelineQuality", pipelineId: "sales" },
    },
    ExpectationsPanel: {
      description: "Data quality rules for a pipeline with how many records passed and failed each, worst first. Counts come from the engine.",
      props: {
        expectations: z
          .array(
            z.strictObject({
              name: z.string(),
              dataset: z.string(),
              constraint: z.string(),
              action: z.enum(["warn", "drop", "fail"]),
              passedRecords: z.number().min(0),
              failedRecords: z.number().min(0),
            }),
          )
          .max(200),
      },
      example: {
        id: "quality",
        component: "ExpectationsPanel",
        expectations: [{ name: "valid_amount", dataset: "orders_clean", constraint: "amount >= 0", action: "drop", passedRecords: 960, failedRecords: 40 }],
      },
    },
    SchemaDiff: {
      description: "How incoming data differs from the table it loads into: new, missing and retyped columns.",
      props: {
        changes: z.array(z.strictObject({ column: z.string(), change: z.enum(["added", "removed", "typeChanged"]), before: z.string().optional(), after: z.string().optional() })).max(500),
        rescuedCount: z.number().min(0).optional(),
        mode: z.string().optional().describe("How new columns are treated, e.g. addNewColumns, rescue, failOnNewColumns."),
      },
      example: { id: "drift", component: "SchemaDiff", mode: "rescue", rescuedCount: 12, changes: [{ column: "coupon_code", change: "added", after: "string" }] },
    },
    StreamMetrics: {
      description: "How a streaming query is keeping up: input and processing rates, batch size and duration, with recent trends. Give the progress reports oldest first, as reported.",
      props: {
        progress: z
          .array(
            z.strictObject({
              timestamp: z.string(),
              numInputRows: z.number(),
              inputRowsPerSecond: z.number(),
              processedRowsPerSecond: z.number(),
              batchDurationMs: z.number(),
              stateRows: z.number().optional(),
            }),
          )
          .min(1)
          .max(500),
      },
      example: {
        id: "stream",
        component: "StreamMetrics",
        progress: [{ timestamp: "2026-11-12T10:00:00Z", numInputRows: 500, inputRowsPerSecond: 50, processedRowsPerSecond: 80, batchDurationMs: 900 }],
      },
    },
    // Record components: the same definitions `appCatalog` lists. Change one in `records.ts`.
    ...recordComponents,
  })),
});

/**
 * The components an agent prompt writes out in full by default (`catalogPrompt(catalog, { components })`):
 * layout, forms, metrics, charts and tables. The rest are listed by name and one sentence, and read through
 * `component_docs` (`componentDocsTool` in `@surfaces-ui/agent`) when a page needs one.
 */
export const commonAnalyticsComponents = [
  "Text", "Row", "Column", "Grid", "Card", "Tabs", "Button", "Markdown",
  "Form", "TextField", "ChoicePicker", "Metric", "Stat", "Chart", "Sparkline",
  "DataGrid", "QueryResult", "FilterBar", "DecisionCard",
] as const satisfies readonly (keyof typeof analyticsCatalog.components)[];

/**
 * The components a data page, report or dashboard is made of, which is what the prompt for building pages writes out
 * in full (`docs/catalog/agent-prompt.md`): layout and text, inputs and forms, figures and charts, tables, and filters
 * and export. What a person reads or sets on a page is here. Left out, and listed by one line each for
 * `component_docs` (`componentDocsTool` in `@surfaces-ui/agent`) or the MCP server's `get_component_docs`, are the
 * components of other kinds of surface: a chat (`Message`, `Conversation`, `AskCard`, `AskPointer`, `AskData`,
 * `ContextBuilder`), the cards an agent's work is reviewed on (`PlanReview`, `ActionReceipt`, `PiiReview`,
 * `SqlProposal`, `DatasetReview`), the SQL workbench (`Workspace`, `SqlEditor`, `ObjectBrowser`, `ReportBuilder`,
 * `SemanticModelEditor`, `Explorer`, `FileBrowser`, `ModelDiagram`, `DataSearch`, `ObjectDetail`,
 * `RelationshipGraph`, `NodeGraph`, `QueryPlan`, `SourceList`), pipelines, lineage and data quality, editing a
 * record (`RecordForm`) and `ThemeSwitch`. What the agent sends is still checked against the whole catalog, so a
 * component not in this list can be drawn once its docs have been read.
 */
export const pageAnalyticsComponents = [
  "Text", "Row", "Column", "Grid", "Card", "Icon", "Divider", "SideNav", "Tabs", "Markdown", "Image", "CodeBlock",
  "Table", "Link", "Checklist", "KeyValue", "Badge", "Progress", "StepFlow",
  "Button", "TextField", "NumberField", "ChoicePicker", "CheckBox", "DateTimeInput", "Slider", "Form", "Chips", "DecisionCard",
  "Stat", "Metric", "Sparkline", "BulletGraph", "SmallMultiples", "CohortGrid", "MetricTree", "GeoMap", "Chart",
  "DataGrid", "PivotTable", "QueryResult", "RowList", "TreeTable",
  "DateRangePicker", "FilterSearch", "FilterSelect", "FilterBar", "ExportButton",
] as const satisfies readonly (keyof typeof analyticsCatalog.components)[];
