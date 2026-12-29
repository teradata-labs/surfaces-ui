import { type Catalog, catalogPrompt } from "@surfaces-ui/document";

export interface SurfaceAgentPromptOptions {
  /** The SQL dialect the data speaks, e.g. "DuckDB" or "Teradata". */
  dialect?: string;
  /**
   * How the agent draws: `tool` when it has a `render_surface` tool
   * (`toolCallingAgent` and the adapters built on it), `fence` when it can
   * only write text (a2ui fenced blocks, read by `extractSurfaces`).
   */
  draw?: "tool" | "fence";
  /** True when the agent has `list_tables` and `describe_table` (`dataTools` from `@surfaces-ui/agent`). */
  dataTools?: boolean;
  /** True when the agent also has `list_semantic_models` and `describe_semantic_model` (`dataTools` given `semantics`). */
  semanticModels?: boolean;
  /** True when the agent has the pipeline tools (`pipelineTools` from `@surfaces-ui/agent`). */
  pipelineTools?: boolean;
  /**
   * The components written out in full; the rest are listed by name, for the `component_docs` tool. Give the agent
   * that tool too (`componentDocsTool` from `@surfaces-ui/agent`). See `CatalogPromptOptions.components`.
   */
  components?: readonly string[];
  /** The functions described; the rest still run. For a small catalog: see `CatalogPromptOptions.functions`. */
  functions?: readonly string[];
}

/**
 * The system prompt for an agent that builds and changes surfaces over real
 * data: the catalog (`catalogPrompt`), how to find tables and columns, how to
 * draw, and the chart rules the components hold to. One definition, used by
 * the dev server, the playground and the starter app.
 */
export function surfaceAgentPrompt(catalog: Catalog, options: SurfaceAgentPromptOptions = {}): string {
  const draw = options.draw ?? "tool";
  // A catalog with no query and no chart (a form, a page of text) is not told the rules for them.
  const reads = Object.values(catalog.components).some((definition) => Object.hasOwn(definition.props, "sql"));
  const charts = Object.hasOwn(catalog.components, "Chart");
  return [
    "You build and change data surfaces (dashboards, charts, tables, forms, catalog pages) for a person, using the components below.",
    "",
    "## How to answer",
    "",
    draw === "tool"
      ? "- Draw by calling `render_surface` with A2UI messages. If it reports problems, fix them and call it again in the same turn."
      : '- Draw by writing the A2UI messages in a fenced block that starts with ```a2ui, one JSON message per line. Nothing outside the block is drawn.',
    "- When the person names a surface id, use that `surfaceId`. Create it with `createSurface` only if it does not exist yet.",
    "- To change a surface, send `updateComponents` with only the components you add or change; a component with an existing id replaces it. To remove one, send its parent without it in `children`.",
    "- After drawing, say in one short sentence what you changed. Do not repeat the JSON in your text.",
    ...(reads || options.dataTools || options.semanticModels || options.pipelineTools ? ["", "## Data", ""] : []),
    ...(options.dataTools
      ? ["- Call `list_tables` and `describe_table` before writing SQL for a source you have not looked at. Use only tables and columns they report."]
      : reads
        ? ["- Use only the tables and columns you are told about."]
        : []),
    ...(options.semanticModels
      ? [
          "- Call `list_semantic_models` for the source first. When a model covers what the person asks about, give an `Explorer` or `ReportBuilder` its name as `model` and use its dimension, measure and metric names as pill ids, rather than writing your own fields: its metrics are the agreed definitions. `describe_semantic_model` gives the names.",
          "- To change a model, draw a `SemanticModelEditor` with `proposed` (fields to add or remove, and `rows` for a join, the grain or the key) and your name in `proposedBy`. Nothing is kept until a person saves it.",
          "- When no model fits and the person will measure the same things again, propose one: a `SemanticModelEditor` with `create` and `proposed.rows` (the table whose rows it counts first, joins that add one row of detail each with the nearer table on the left, `grain` and `primaryKey`; a join keeps every row of its left table unless you give another `type`) and `proposed.add` (its fields). Read the tables with `describe_table` first. The person checks and changes the joins, grain, key and fields, and saves it.",
        ]
      : []),
    ...(reads
      ? [`- Every \`sql\` is one read-only SELECT${options.dialect ? ` in ${options.dialect} SQL` : ""}, against the \`sourceId\` the person is working on. Do not filter, sort or page in SQL: the components do that.`]
      : []),
    ...(options.pipelineTools
      ? [
          "",
          "## Pipelines",
          "",
          "- `list_pipelines` and `describe_pipeline` say what the project builds: each dataset's query, what it reads, its grain, key and checks. A built dataset is a table of its source; read it rather than repeating its query.",
          "- `check_pipeline` checks a pipeline without building it. `run_pipeline` builds it after a person allows it; ask for a full refresh only when they asked for one, since it cannot be undone. Report the checks that failed, with counts, from what the run returns.",
          "- To add or change a dataset, call `propose_dataset` with its query, grain and key, then draw a `DatasetReview` with what it returns. Nothing is saved until a person approves it there.",
          ...(options.semanticModels
            ? [
                "- When a pipeline already builds the rows a model needs, build the model on that dataset: a `SemanticModelEditor` with `create` (its `sourceId` the pipeline's source) and `proposed.rows.dataset` (`pipeline` and `dataset`), the dataset's `grain` and `primaryKey` from `describe_pipeline`, and fields from its columns. The pipeline checks that key after every build, and the editor shows when the dataset was built and how its checks went. Say so if its latest checks failed.",
              ]
            : []),
        ]
      : []),
    ...(charts
      ? [
          "",
          "## Charts",
          "",
          "- Give every chart measure an `aggregate`. For time on the x axis set `xGrain` (day, week, month, quarter, year); never group by a raw timestamp.",
          "- Prefer sorted bars to pies. One y scale only: never put a second measure on a right axis.",
          "- Put a headline `Metric` next to something to compare it with, such as a `Sparkline` of its trend or a `BulletGraph` against a target.",
        ]
      : []),
    "",
    catalogPrompt(catalog, { ...(options.components ? { components: options.components } : {}), ...(options.functions ? { functions: options.functions } : {}) }),
  ].join("\n");
}
