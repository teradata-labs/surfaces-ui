import {
  AskData,
  CodeBlock,
  ContextBuilder,
  type ContextDraft,
  DataSearch,
  type Expectation,
  ExpectationsPanel,
  type IngestDraft,
  Image,
  IngestWizard,
  Markdown,
  Metric,
  RowList,
  type SortSpec,
  type MetricProps,
  type ExploreState,
  Explorer,
  FileBrowser,
  type FilterSpec,
  filtersFromSpec,
  type Pill,
  ReportBuilder,
  type ReportState,
  type ReportTile,
  ModelDiagram,
  type ModelJoin,
  ObjectBrowser,
  ObjectDetail,
  type PipelineEdge,
  DatasetReview,
  PipelineGraph,
  type PipelineNode,
  PipelineQuality,
  ALERT_AGGREGATES,
  type AlertAggregate,
  type AlertDraft,
  AlertEditor,
  AlertList,
  ColumnLineage,
  ColumnLineageView,
  PipelineView,
  QueryFilters,
  QueryPlan,
  type PipelineRun,
  QueryResult,
  NodeGraph,
  RelationshipGraph,
  SideNav,
  Workspace,
  type WorkspaceIconName,
  type WorkspaceLayout,
  type QualityDataset,
  type QualityRun,
  QualityScorecard,
  RunHistory,
  type SchemaChange,
  SchemaDiff,
  SourceList,
  SqlEditor,
  type SqlEditorDialect,
  StreamMetrics,
  type StreamProgress,
  BulletGraph,
  DateRangePicker,
  type DateRangePickerProps,
  FilterSearch,
  FilterSelect,
  type FilterSelectOption,
  type FilterValue,
  ExportButton,
  GeoMap,
  type GeoMapProps,
  SmallMultiples,
  CohortGrid,
  type CohortGridProps,
  MetricTree,
  type MetricTreeNode,
  type SmallMultiplesProps,
  TreeTable,
  type TreeRow,
  type TreeColumn,
  dateRangeOfFilters,
  withDateRange,
  type FlowStep,
  PiiReview,
  type PiiColumn,
  PlanReview,
  AskCard,
  AskPointer,
  type AskCardProps,
  type PlanStep,
  Sparkline,
  type SparklineProps,
  StepFlow,
  ActionReceipt,
  type ActionReceiptProps,
  addToContext,
  emptyContextDraft,
  tableRef,
  emptyIngestDraft,
  useOptionalDiscovery,
  useOptionalAlerts,
  useOptionalLineage,
  type LineageColumnRef,
  type LineageEdgeSpec,
  type LineageTableSpec,
  useOptionalPipelines,
  useOptionalTheme,
  SemanticModelEditor,
  type SemanticModelState,
  type SemanticProposal,
  applyProposal,
  emptyModel,
  modelChanges,
  proposalFrom,
  readValueMap,
  wordsOf,
  useSemanticModel,
  label as labelOf,
} from "@surfaces-ui/components";
import { isIconName } from "@surfaces-ui/icons";
import { CatalogIcon } from "./icon.js";
import { queryFailed, refreshing } from "./operations.js";
import { Unavailable } from "./unavailable.js";
import { fromJson } from "@bufbuild/protobuf";
import { type PipelineDraft, PipelineDraftSchema, type SemanticModel, SortDirection } from "@surfaces-ui/proto";
import { type Mode, type Theme, type ThemeRequest, applyThemeRequest } from "@surfaces-ui/tokens";
import { type CSSProperties, Fragment, type ReactNode, createContext, useContext, useEffect, useRef, useState } from "react";
import { safeUrl } from "@surfaces-ui/document";
import type { ComponentRenderer, RenderProps } from "./Surface.js";
import { withFilters } from "./renderers.js";
import { waitable } from "./forms.js";
import { ConversationView } from "./conversation.js";
import { useAppLinks } from "@surfaces-ui/runtime";
import { spaceAttributes } from "./layout.js";

const text = (value: unknown): string => (value == null ? "" : typeof value === "object" ? "" : String(value));

interface FlatRow {
  id: string;
  parent?: string;
  cells: Record<string, string | number>;
}

/** A metric tree's node as the catalog holds it: flat, naming its parent. */
export interface FlatNode extends Omit<MetricTreeNode, "children" | "filters"> {
  id: string;
  parent?: string;
  filters?: FilterSpec[];
}

/**
 * Nodes that each name their parent, as the one tree a `MetricTree` draws: the first node with no parent is the
 * headline. A node whose parent is missing, or is inside itself, is left out, since a tree has one top.
 */
export function nestNodes(nodes: FlatNode[]): MetricTreeNode | undefined {
  const head = nodes.find((node) => node.parent === undefined);
  if (!head) return undefined;
  const seen = new Set<string>();
  const build = (flat: FlatNode): MetricTreeNode => {
    seen.add(flat.id);
    const { parent: _parent, filters, ...rest } = flat;
    const under = nodes.filter((node) => node.parent === flat.id && !seen.has(node.id));
    return { ...rest, ...(filters ? { filters: filtersFromSpec(filters) } : {}), children: under.map(build) };
  };
  return build(head);
}

/** Rows that each name their parent, as the rows-inside-rows a `TreeTable` draws. A row whose parent is missing, or is inside itself, is a top row. */
export function nestRows(rows: FlatRow[]): TreeRow[] {
  const made = new Map<string, TreeRow & { children: TreeRow[] }>(rows.map((row) => [row.id, { id: row.id, cells: row.cells, children: [] }]));
  const parentOf = new Map(rows.map((row) => [row.id, row.parent]));
  const loops = (id: string) => {
    const seen = new Set<string>();
    for (let at: string | undefined = id; at !== undefined; at = parentOf.get(at)) {
      if (seen.has(at)) return true;
      seen.add(at);
    }
    return false;
  };
  const top: TreeRow[] = [];
  for (const row of rows) {
    const mine = made.get(row.id)!;
    const parent = row.parent !== undefined && row.parent !== row.id && !loops(row.id) ? made.get(row.parent) : undefined;
    (parent ? parent.children : top).push(mine);
  }
  for (const row of made.values()) if (row.children.length === 0) delete (row as TreeRow).children;
  return top;
}
/** Sorts as an agent writes them, as a query takes them. */
const sortInits = (sorts: SortSpec[]) => sorts.map((sort) => ({ column: sort.column, direction: sort.desc === true ? SortDirection.DESC : SortDirection.ASC }));

/**
 * Draws `draw` with the semantic model named in `name` once it is loaded,
 * and with nothing when there is no name. Saving goes through the page's
 * `SemanticsProvider`; a page without one says so in place of the component.
 */
/**
 * A StepFlow's steps with the status `current` gives the ones that have none: by number from 1 or by id, the steps
 * before it are done, it is in progress, later ones have not begun. A number past the last step means all are done,
 * and one that names nothing, none begun. A step's own status wins.
 */
export function flowSteps(steps: Partial<FlowStep>[], current: unknown): FlowStep[] {
  const wanted = typeof current === "string" && /^\d+$/.test(current.trim()) && !steps.some((step) => step.id === current) ? Number(current) : current;
  const at = typeof wanted === "number" ? (Number.isInteger(wanted) && wanted >= 1 ? wanted - 1 : -1) : typeof wanted === "string" ? steps.findIndex((step) => step.id === wanted) : -1;
  return steps.map((step, index) => ({ ...step, id: step.id ?? String(index), title: step.title ?? "", status: step.status ?? (at < 0 ? "pending" : index < at ? "done" : index === at ? "current" : "pending") }));
}

/** A semantic model still loading is a quiet "Loading…"; one that cannot be read is the plain line, and why goes to the agent. */
function ModelWaiting({ problem }: { problem: string | undefined }) {
  return problem ? <Unavailable detail={problem} /> : <p className="sf-surface-quiet">{labelOf("metric.loading")}</p>;
}

function WithModel({ name, draw }: { name: unknown; draw(model: SemanticModelState | undefined): ReactNode }) {
  const wanted = typeof name === "string" && name ? name : undefined;
  const state = useSemanticModel(wanted);
  if (!wanted) return <>{draw(undefined)}</>;
  if (!state.model)
    return (
      <ModelWaiting problem={state.problem} />
    );
  return <>{draw(state)}</>;
}

function SemanticModelView({ props, component, dispatch, reportControls, reportContext }: RenderProps) {
  const proposal = props.proposed && typeof props.proposed === "object" ? (props.proposed as SemanticProposal) : undefined;
  const making = props.create && typeof props.create === "object" ? (props.create as { label?: string; description?: string; sourceId?: string }) : undefined;
  const by = text(props.proposedBy) || "the agent";
  const name = typeof props.model === "string" ? props.model : "";
  const state = useSemanticModel(name || undefined);
  const key = JSON.stringify([proposal ?? null, making ?? null]);
  const shared = { proposal, by, component, dispatch, reportControls, reportContext };
  if (state.model) return <SemanticModelProposal key={`${key}:${state.model.version}`} state={state} model={state.model} {...shared} />;
  if (making && state.missing) {
    const start = emptyModel({ name, label: making.label ?? "", description: making.description ?? "", sourceId: making.sourceId ?? "" });
    return <SemanticModelProposal key={key} state={state} model={start} {...shared} />;
  }
  return (
    <ModelWaiting problem={state.problem} />
  );
}

/** The editor over a model, saved or new, starting from the agent's proposal as a draft. */
function SemanticModelProposal({
  state,
  model,
  proposal,
  by,
  component,
  dispatch,
  reportControls,
  reportContext,
}: { state: SemanticModelState; model: SemanticModel; proposal: SemanticProposal | undefined; by: string } & Pick<RenderProps, "component" | "dispatch" | "reportControls" | "reportContext">) {
  const isNew = model.version === 0;
  const [draft, setDraft] = useState(() => {
    if (!proposal) return isNew ? model : undefined;
    const next = applyProposal(model, proposal, by);
    return isNew || modelChanges(model, next).size > 0 ? next : undefined;
  });
  // What the person leaves in the draft goes back in the form the agent wrote it in.
  const report = (next: typeof draft) => reportControls({ proposed: next ? proposalFrom(model, next) : null });
  const ask = component.action != null ? (words: string) => dispatch(component.action, { text: words }) : undefined;
  return (
    <SemanticModelEditor
      model={model}
      draft={draft}
      proposedBy={draft && proposal ? by : undefined}
      problem={state.problem && !state.missing ? state.problem : undefined}
      building={isNew && !proposal?.rows}
      onDraftChange={(next) => {
        setDraft(next);
        report(next);
      }}
      onAsk={ask}
      onSave={async (next, note) => {
        const changes = Object.fromEntries(modelChanges(model, next));
        const saved = await state.save(next, note);
        if (saved && component.action != null) dispatch(component.action, { model: saved.name, version: saved.version, changes });
        return saved;
      }}
      onContext={reportContext}
    />
  );
}

/**
 * Opening a table from a catalog component: its name goes to the surface's
 * own data when the component has `opened`, so a detail bound to that path
 * follows with no agent, and the declared event is sent as well.
 */
function opener({ component, dispatch, setData }: Pick<RenderProps, "component" | "dispatch" | "setData">) {
  return (table: string, extra: Record<string, unknown> = {}) => {
    if (!table) return;
    if (component.opened != null) setData(component.opened, table);
    dispatch(component.action, { table, ...extra });
  };
}

/**
 * A workspace keeps its layout while a person arranges it, takes a new one
 * whenever the agent sends one, and reports how the person left it in the
 * shape of its `layout` prop, so the agent sees it on its next turn.
 */
/** A report from an agent's props, and a person's changes reported back in the same form. */
function ReportView({ props, component, dispatch, reportControls, reportContext }: RenderProps) {
  const given: ReportState = {
    ...(typeof props.title === "string" && props.title ? { title: props.title } : {}),
    fields: Array.isArray(props.fields) ? (props.fields as Pill[]).map((pill) => (pill.by ? pill : { ...pill, by: "the agent" })) : [],
    filters: Array.isArray(props.filters) ? (props.filters as FilterSpec[]) : [],
    tiles: Array.isArray(props.tiles) ? (props.tiles as ReportTile[]) : [],
    ...(props.draft && typeof props.draft === "object" ? { draft: props.draft as ReportState["draft"] } : {}),
  };
  const key = JSON.stringify(given);
  const [report, setReport] = useState(given);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `given`.
  useEffect(() => setReport(given), [key]);
  return (
    <WithModel
      name={props.model}
      draw={(semantic) => (
    <ReportBuilder
      sourceId={text(props.sourceId) || undefined}
      sql={text(props.sql) || undefined}
      model={semantic?.model}
      onPromote={semantic?.promote}
      value={report}
      mode={props.mode === "build" || props.mode === "view" ? props.mode : undefined}
      onContext={reportContext}
      onChange={(next) => {
        setReport(next);
        reportControls({ title: next.title ?? null, fields: next.fields, filters: next.filters, tiles: next.tiles, ...(next.draft ? { draft: next.draft } : {}) });
      }}
      onAsk={component.action != null ? (words) => dispatch(component.action, { text: words }) : undefined}
    />
      )}
    />
  );
}

/** The explorer's state from an agent's props: whatever is given, and nothing for what is not. */
function ExplorerView({ props, component, dispatch, reportControls, reportContext }: RenderProps) {
  const given: ExploreState = {
    // A pill that came with the surface and does not say who made it was written by whoever sent the surface.
    fields: Array.isArray(props.fields) ? (props.fields as Pill[]).map((pill) => (pill.by ? pill : { ...pill, by: "the agent" })) : [],
    rows: Array.isArray(props.rows) ? (props.rows as string[]) : [],
    ...(typeof props.split === "string" && props.split ? { split: props.split } : {}),
    values: Array.isArray(props.values) ? (props.values as string[]) : [],
    filters: Array.isArray(props.filters) ? (props.filters as FilterSpec[]) : [],
    ...(props.view === "chart" || props.view === "table" ? { view: props.view } : {}),
    ...(props.chart && typeof props.chart === "object" ? { chart: props.chart as ExploreState["chart"] } : {}),
  };
  // What an agent sends starts the state again; a person then changes it, and each change is reported in the props' own form.
  const key = JSON.stringify(given);
  const [state, setState] = useState(given);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `given`.
  useEffect(() => setState(given), [key]);
  return (
    <WithModel
      name={props.model}
      draw={(semantic) => (
        <Explorer
          sourceId={text(props.sourceId) || undefined}
          sql={text(props.sql) || undefined}
          model={semantic?.model}
          onPromote={semantic?.promote}
          value={state}
          onChange={(next) => {
            setState(next);
            reportControls({ fields: next.fields, rows: next.rows, split: next.split ?? null, values: next.values, filters: next.filters, ...(next.view ? { view: next.view } : {}), chart: next.chart ?? null });
          }}
          onContext={reportContext}
          onAsk={component.action != null ? (words) => dispatch(component.action, { text: words }) : undefined}
        />
      )}
    />
  );
}

function WorkspaceView({ props, child, reportControls }: RenderProps) {
  const panels = ((props.panels as { id: string; title: string; short?: string; icon?: WorkspaceIconName; child: unknown }[]) ?? []).map((panel) => ({
    id: panel.id,
    title: text(panel.title) || panel.id,
    ...(panel.short ? { shortTitle: text(panel.short) } : {}),
    ...(panel.icon ? { icon: panel.icon } : {}),
    content: child(panel.child),
  }));
  const sent = JSON.stringify(props.layout ?? null);
  const [layout, setLayout] = useState<WorkspaceLayout | undefined>(props.layout as WorkspaceLayout | undefined);
  const last = useRef(sent);
  useEffect(() => {
    if (last.current === sent) return;
    last.current = sent;
    setLayout(props.layout as WorkspaceLayout | undefined);
  }, [sent, props.layout]);
  return (
    <Workspace
      label={text(props.label) || "Panels"}
      panels={panels}
      layout={layout}
      rail={props.rail === "none" ? false : props.rail === "left" ? "left" : "right"}
      defaultRailLabels={props.railLabels === true}
      height={typeof props.height === "number" ? props.height : 520}
      onLayoutChange={(next) => {
        setLayout(next);
        reportControls({ layout: next });
      }}
    />
  );
}

/** Discovery components need a backend; without one they say so instead of failing. */
function WithDiscovery({ children }: { children: ReactNode }) {
  return useOptionalDiscovery() ? (
    <>{children}</>
  ) : (
    <Unavailable detail="This needs a discovery backend: wrap the page in DiscoveryProvider." />
  );
}

function DecisionCardView({ props, component, dispatch }: RenderProps) {
  const options = (props.options as { id: string; label: string; description?: string; recommended?: boolean }[]) ?? [];
  const [chosen, setChosen] = useState<string | undefined>();
  return (
    <section className="sf-a2-decision" aria-label={text(props.title)}>
      <p className="sf-a2-decision-title">{text(props.title)}</p>
      {props.detail != null && <p className="sf-a2-decision-detail">{text(props.detail)}</p>}
      <div className="sf-a2-decision-options">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className="sf-a2-decision-option"
            aria-pressed={chosen === option.id}
            disabled={chosen !== undefined}
            onClick={() => {
              setChosen(option.id);
              dispatch(component.action, { choice: option.id, label: option.label });
            }}
          >
            <span className="sf-a2-decision-label">
              {option.label}
              {option.recommended && <span className="sf-schema-tag">Recommended</span>}
            </span>
            {option.description && <span className="sf-a2-decision-description">{option.description}</span>}
          </button>
        ))}
      </div>
      {chosen !== undefined && (
        <p className="sf-a2-decision-detail" role="status">
          You chose {options.find((o) => o.id === chosen)?.label}.
        </p>
      )}
    </section>
  );
}

function SqlProposalView({ props, component, dispatch }: RenderProps) {
  const sql = text(props.sql);
  // The SQL runs only after a person presses Run, and then through the read-only DataSource.
  const [ran, setRan] = useState<string | undefined>();
  return (
    <section className="sf-a2-proposal" aria-label={text(props.title) || "Proposed SQL"}>
      {props.title != null && <p className="sf-a2-decision-title">{text(props.title)}</p>}
      <CodeBlock
        code={sql}
        language="sql"
        onRun={(code) => {
          setRan(new Date().toISOString());
          dispatch(component.action, { sql: code });
        }}
      />
      {ran ? <QueryResult sourceId={text(props.sourceId)} sql={sql} notBefore={ran} height={320} /> : <p className="sf-a2-decision-detail">Proposed by the agent. It has not been run.</p>}
    </section>
  );
}

function SqlEditorView({ props, component, dispatch }: RenderProps) {
  const [value, setValue] = useState(text(props.sql));
  const run = (sql: string) => dispatch(component.action, { sql });
  return (
    <div className="sf-a2-editor">
      <SqlEditor value={value} onChange={setValue} onRun={run} dialect={(text(props.dialect) || "standard") as SqlEditorDialect} minHeight={100} />
      {component.action != null && (
        <button type="button" className="sf-button" data-variant="primary" onClick={() => run(value)}>
          Run
        </button>
      )}
    </div>
  );
}

function ContextBuilderView({ props }: RenderProps) {
  const [draft, setDraft] = useState<ContextDraft>(() =>
    ((props.tables as { sourceId: string; table: string }[]) ?? []).reduce((current, item) => addToContext(current, item.sourceId, item.table), {
      ...emptyContextDraft,
      name: text(props.name),
    }),
  );
  return <ContextBuilder value={draft} onChange={setDraft} />;
}

/** Alert components need a backend; without one they say so instead of failing. */
function WithAlerts({ children }: { children: ReactNode }) {
  return useOptionalAlerts() ? (
    <>{children}</>
  ) : (
    <Unavailable detail="This needs an alerts backend: wrap the page in AlertsProvider." />
  );
}

/** Lineage read from a backend needs one; without it the component says so instead of failing. */
function WithLineage({ children }: { children: ReactNode }) {
  return useOptionalLineage() ? (
    <>{children}</>
  ) : (
    <Unavailable detail="This needs a lineage backend: wrap the page in LineageProvider." />
  );
}

const lineageWay = (value: unknown): "both" | "upstream" | "downstream" => (value === "upstream" || value === "downstream" ? value : "both");

/** What both lineage renderers share: the diagram's settings, and a choice told to the agent as a control and an event. */
function lineageProps({ props, component, dispatch, reportControls, reportContext }: RenderProps) {
  return {
    direction: lineageWay(props.direction),
    show: props.show === "path" ? ("path" as const) : ("all" as const),
    label: text(props.label) || undefined,
    height: typeof props.height === "number" ? props.height : undefined,
    onContext: reportContext,
    onChosen: (at: LineageColumnRef | undefined) => {
      reportControls({ selected: at ?? null });
      if (at && component.action != null) dispatch(component.action, { table: at.table, column: at.column });
    },
  };
}

function ColumnLineageSurface(renderProps: RenderProps) {
  const { props } = renderProps;
  const { onChosen, ...shared } = lineageProps(renderProps);
  const given = props.selected as LineageColumnRef | undefined;
  const [selected, setSelected] = useState(given);
  useEffect(() => setSelected(given), [given?.table, given?.column]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ColumnLineage
      {...shared}
      tables={(props.tables as LineageTableSpec[]) ?? []}
      edges={(props.edges as LineageEdgeSpec[]) ?? []}
      selected={selected}
      onSelect={(at) => {
        setSelected(at);
        onChosen(at);
      }}
    />
  );
}

function AlertEditorView({ props, component, dispatch, reportContext }: RenderProps) {
  // The draft is what the agent sent; the person's changes live in the editor until they save.
  const draft: AlertDraft = {
    sourceId: text(props.sourceId),
    sql: text(props.sql),
    column: text(props.column) || undefined,
    aggregate: (ALERT_AGGREGATES as readonly string[]).includes(text(props.aggregate)) ? (text(props.aggregate) as AlertAggregate) : undefined,
    name: text(props.name) || undefined,
    description: text(props.description) || undefined,
    comparison: props.comparison === "below" || props.comparison === "outside" ? props.comparison : "above",
    threshold: typeof props.threshold === "number" ? props.threshold : undefined,
    upper: typeof props.upper === "number" ? props.upper : undefined,
    every: text(props.every) || undefined,
    subscribers: Array.isArray(props.subscribers) ? props.subscribers.map(String) : undefined,
  };
  return (
    <AlertEditor
      key={JSON.stringify(draft)}
      draft={draft}
      proposedBy={text(props.proposedBy) || undefined}
      onSaved={component.action != null ? (rule) => dispatch(component.action, { alert: rule.id, name: rule.name, version: rule.version }) : undefined}
      onContext={reportContext}
    />
  );
}

/** Pipeline components need a backend; without one they say so instead of failing. */
function WithPipelines({ children }: { children: ReactNode }) {
  return useOptionalPipelines() ? (
    <>{children}</>
  ) : (
    <Unavailable detail="This needs a pipeline backend: wrap the page in PipelinesProvider." />
  );
}

function IngestWizardView({ props }: { props: Record<string, unknown> }) {
  const [draft, setDraft] = useState<IngestDraft>({ ...emptyIngestDraft, location: text(props.location), format: (text(props.format) || "parquet") as IngestDraft["format"] });
  return <IngestWizard sourceId={text(props.sourceId)} value={draft} onChange={setDraft} />;
}

/** A proposal as the agent sent it, in the contract's JSON form, checked before it is drawn. */
function DatasetReviewView({ props, component, dispatch, reportContext }: RenderProps) {
  const raw = JSON.stringify(props.pipeline ?? null);
  const [parsed, setParsed] = useState<{ draft?: PipelineDraft; problem?: string }>({});
  useEffect(() => {
    try {
      setParsed({ draft: fromJson(PipelineDraftSchema, JSON.parse(raw), { ignoreUnknownFields: false }) });
    } catch (error) {
      setParsed({ problem: `The proposed pipeline could not be read: ${error instanceof Error ? error.message : String(error)}` });
    }
  }, [raw]);
  if (parsed.problem)
    return (
      <Unavailable detail={parsed.problem} />
    );
  if (!parsed.draft) return null;
  return (
    <DatasetReview
      pipeline={parsed.draft}
      dataset={text(props.dataset)}
      expectedVersion={typeof props.expectedVersion === "number" ? props.expectedVersion : 0}
      digest={text(props.digest) || undefined}
      proposedBy={text(props.proposedBy) || undefined}
      onDecide={(decision) => dispatch(component.action, { ...decision })}
      onContext={reportContext}
    />
  );
}

function PipelineGraphView({ props, action, dispatch }: { props: Record<string, unknown>; action: unknown; dispatch: RenderProps["dispatch"] }) {
  const [selected, setSelected] = useState<string | undefined>();
  return (
    <PipelineGraph
      nodes={(props.nodes as PipelineNode[]) ?? []}
      edges={(props.edges as PipelineEdge[]) ?? []}
      height={typeof props.height === "number" ? props.height : 320}
      selected={selected}
      onSelect={(node) => {
        setSelected(node.id);
        dispatch(action, { id: node.id, name: node.name });
      }}
    />
  );
}

/**
 * Applies a theme request to the page it is on, once, and says what it did.
 * The change is the agent's, so it is visible and a person can undo it.
 */
function ThemeSwitchView({ props }: { props: Record<string, unknown> }) {
  const host = useOptionalTheme();
  const key = JSON.stringify(props);
  const [before, setBefore] = useState<{ theme: Theme; mode: Mode } | undefined>();
  const [outcome, setOutcome] = useState<{ text: string; problems: string[] } | undefined>();
  const apply = useRef(host);
  apply.current = host;
  useEffect(() => {
    const current = apply.current;
    if (!current) return;
    const { id: _, component: __, ...request } = props;
    const result = applyThemeRequest(request as ThemeRequest, current.theme, { themes: current.themes });
    setBefore({ theme: current.theme, mode: current.mode });
    current.setTheme(result.theme);
    if (result.mode) current.setMode(result.mode);
    setOutcome({ text: `The page now uses ${result.theme.name}${result.mode ? `, ${result.mode}` : ""}.`, problems: result.problems });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!host) {
    return (
      <Unavailable detail="The theme cannot be changed here: this page has no ThemeProvider." />
    );
  }
  return (
    <div className="sf-a2-theme-switch" role="status">
      <span>{outcome?.text ?? "Changing the theme…"}</span>
      {outcome?.problems.map((problem) => (
        <span key={problem} className="sf-object-muted">
          {problem}
        </span>
      ))}
      {before && (
        <button
          type="button"
          className="sf-button"
          onClick={() => {
            host.setTheme(before.theme);
            host.setMode(before.mode);
            setBefore(undefined);
            setOutcome({ text: "Theme change undone.", problems: [] });
          }}
        >
          Undo
        </button>
      )}
    </div>
  );
}

/** Where a Grid's children sit in the height of their row; the values are CSS `align-items` values as they are. */
const GRID_ALIGN = new Set(["start", "center", "end", "stretch"]);

/** Renderers for the conversation, discovery and modelling components of the analytics catalog. */
/**
 * A link. A web address opens in a new tab. Inside an app (`AppView`) a path of the app ("/orders") is a link too,
 * opened in place: a plain click goes there through the app, and the href still lets a person open it elsewhere.
 */
function LinkView({ props }: { props: Record<string, unknown> }) {
  const links = useAppLinks();
  const url = text(props.url);
  if (links && url.startsWith("/") && !url.startsWith("//")) {
    return (
      <a
        className="sf-a2-link"
        href={links.href(url)}
        onClick={(event) => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          links.go(url);
        }}
      >
        {text(props.text)}
      </a>
    );
  }
  const href = safeUrl(props.url);
  return href ? (
    <a className="sf-a2-link" href={href} target="_blank" rel="noreferrer noopener">
      {text(props.text)}
    </a>
  ) : (
    <span>{text(props.text)}</span>
  );
}

/**
 * Side navigation. An item's `href` is a web address (http and https only), or, inside an app (`AppView`), a path of
 * the app ("/orders"), opened in place like a `Link`'s. Outside an app a path is not a link: the item is a button
 * that sends the event, as one with no `href` does.
 */
function SideNavView({ props, component, dispatch }: RenderProps) {
  const links = useAppLinks();
  const routes = new Map<string, string>();
  type Item = { id: string; label: string; href?: string; icon?: string; count?: number; countOf?: string };
  const itemOf = (item: Item) => {
    const rest = {
      id: item.id,
      label: item.label,
      // With no icon the item shows its first letter.
      ...(isIconName(item.icon) ? { icon: <CatalogIcon name={item.icon} /> } : {}),
      ...(typeof item.count === "number" && item.count > 0 ? { count: item.count, ...(item.countOf ? { countOf: item.countOf } : {}) } : {}),
    };
    if (links && typeof item.href === "string" && item.href.startsWith("/") && !item.href.startsWith("//")) {
      routes.set(item.id, item.href);
      return { ...rest, href: links.href(item.href) };
    }
    // A link an agent wrote goes through the same check as any other: http and https only.
    const href = item.href ? safeUrl(item.href) : undefined;
    return { ...rest, ...(href ? { href } : {}) };
  };
  const groups = ((props.groups as { label?: string; items: Item[] }[]) ?? []).map((group) => ({
    ...(group.label ? { label: group.label } : {}),
    items: (group.items ?? []).map(itemOf),
  }));
  const footerItems = ((props.footerItems as Item[] | undefined) ?? []).map(itemOf);
  const all = [...groups.flatMap((group) => group.items), ...footerItems];
  return (
    <SideNav
      className="sf-a2-sidenav"
      label={text(props.label) || "Sections"}
      groups={groups}
      footerItems={footerItems}
      current={text(props.current) || undefined}
      defaultPinned={props.pinned !== false}
      onSelect={(id, event) => {
        const route = routes.get(id);
        if (route !== undefined) {
          // A route of the app is opened in place; a click meant for a new tab is the browser's.
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          links!.go(route);
          return;
        }
        // A link navigates by itself; only an item without one is an event.
        if (!all.some((item) => item.id === id && item.href)) dispatch(component.action, { id });
      }}
    />
  );
}

/** The choices a `values` map gives a FilterSelect: its keys, in its order, with its labels. Nothing when it has none, or cannot be read. */
function valueOptions(given: unknown, words?: boolean): FilterSelectOption[] | undefined {
  const map = readValueMap(given).map;
  return map ? Object.entries(map).map(([value, style]) => ({ label: style.label ?? (words ? wordsOf(value) : undefined) ?? value, value })) : undefined;
}

const RANGE_OPS = new Set(["since", "gte", "gt", "lt", "lte", "between"]);

/**
 * What a Metric's author should know about a `compare.previous` that cannot follow the page's date filter: its filters
 * hold a date range on another column than the one it reads. Nothing for no filters or a list with no range at all,
 * which is the page on "All time", where it reports the latest month against the one before. Told to the agent, never drawn for readers.
 */
export function metricAdvice(compare: { previous?: unknown; column?: unknown } | undefined, filters: unknown): string | undefined {
  if (typeof compare?.previous !== "string" || typeof compare.column !== "string") return undefined;
  const column = compare.column;
  const reads = `compare.previous reads the range on ${column}`;
  // No filters at all is a page on "All time" as far as the Metric can tell: it reports the latest month against the one before.
  if (!Array.isArray(filters)) return undefined;
  const ranged = (filters as FilterSpec[]).filter((spec) => RANGE_OPS.has(spec?.op));
  if (ranged.length === 0 || ranged.some((spec) => spec.column === column)) return undefined;
  const others = [...new Set(ranged.map((spec) => spec.column))].join(", ");
  return `${reads}, and this metric's filters have none (they have a range on ${others}): bind \`filters\` to the page's list or name the picker's column.`;
}

/**
 * The Metrics of one Row, Column or Grid that already show another's earlier figure: a Metric whose `compare.label` is
 * the label of a sibling Metric, or whose `compare.sql` is its `sql`, is drawn with the change line, so that figure is not shown twice.
 */
const Doubled = createContext<ReadonlySet<string>>(new Set());
export function withDoubled(component: object, peer: RenderProps["peer"], node: ReactNode): ReactNode {
  const ids = Array.isArray((component as { children?: unknown }).children) ? (component as { children: unknown[] }).children.filter((id): id is string => typeof id === "string") : [];
  const metrics = ids.map((id) => ({ id, c: peer?.(id) as Record<string, unknown> | undefined })).filter((m) => m.c?.component === "Metric");
  const twice = new Set<string>();
  for (const { id, c } of metrics) {
    const compare = c!.compare as { label?: string; sql?: string } | undefined;
    const same = (s?: unknown, t?: unknown) => typeof s === "string" && typeof t === "string" && s.trim().toLowerCase() === t.trim().toLowerCase();
    if (compare && metrics.some((o) => o.id !== id && (same(o.c!.label, compare.label) || same(o.c!.sql, compare.sql)))) twice.add(id);
  }
  return twice.size ? <Doubled.Provider value={twice}>{node}</Doubled.Provider> : node;
}

/** A Metric in a surface; a comparison with the range before is told to the agent when it can never show. */
function SurfaceMetric({ props, componentId, reportContext }: { props: Record<string, unknown>; componentId: string; reportContext: RenderProps["reportContext"] }) {
  const compare = props.compare as { filters?: unknown; sql?: string; label?: string; current?: string; better?: "up" | "down"; previous?: "period" | "year"; column?: string } | undefined;
  const advice = metricAdvice(compare, props.filters);
  const told = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Once for each thing said: a draw that finds the same fault again does not say it again.
    if (advice && told.current !== advice) {
      told.current = advice;
      reportContext({ kind: "advice.metric", summary: `Advice on metric "${componentId}", not an error (the surface is valid and the reader does not see it): ${advice}`, subject: { rules: ["compare.previous"] } });
    }
  }, [advice, componentId, reportContext]);
  const ranges = Array.isArray(props.filters) ? (props.filters as FilterSpec[]) : undefined;
  const earlierFigure = !useContext(Doubled).has(componentId);
  return withFilters(props.filters, (filters) =>
    withFilters(compare?.previous ? undefined : compare?.filters, (compared) => (
      <Metric
        earlierFigure={earlierFigure}
        line={props.line === true || undefined}
        filters={filters}
        ranges={ranges}
        compare={compare?.previous && compare.column ? { previous: compare.previous, column: compare.column, label: compare.label, current: compare.current, better: compare.better } : compare && (compared || compare.sql) ? { filters: compared ?? [], sql: compare.sql, label: compare.label ?? "", current: compare.current, better: compare.better } : undefined}
        sourceId={text(props.sourceId)}
        notBefore={text(props.notBefore) || undefined}
        sql={text(props.sql)}
        column={text(props.column) || undefined}
        aggregate={props.aggregate as MetricProps["aggregate"]}
        percentile={typeof props.percentile === "number" ? props.percentile : undefined}
        label={text(props.label)}
        format={(text(props.format) || undefined) as MetricProps["format"]}
        currency={text(props.currency) || undefined}
        emptyMessage={text(props.emptyMessage) || undefined}
        errorMessage={text(props.errorMessage) || undefined}
        onError={queryFailed(props)}
      />
    )),
  );
}

export const moreRenderers: Record<string, ComponentRenderer> = {
  Grid: ({ props, component, children, idle, peer }) => {
    const columns = typeof props.columns === "number" ? props.columns : 2;
    // A share per column, when there is exactly one for each; anything else leaves the columns equal.
    const given = Array.isArray(props.widths) && props.widths.length === columns && props.widths.every((w) => typeof w === "number" && w > 0) ? (props.widths as number[]) : undefined;
    // A row of columns where one holds nothing yet gives its share to the others: its track is left out, and it is not drawn.
    const idles = Array.isArray(component.children) && component.children.length === columns ? component.children.map((id) => idle?.(id) === true) : [];
    const widths = idles.some(Boolean) && idles.some((one) => !one) ? (given ?? idles.map(() => 1)).filter((_, i) => !idles[i]) : given;
    const align = typeof props.align === "string" && GRID_ALIGN.has(props.align) ? props.align : undefined;
    return withDoubled(
      component,
      peer,
      <div
        className="sf-a2-grid"
        data-align={align}
        data-arrange-container
        data-columns={columns}
        data-widths={widths ? true : undefined}
        {...spaceAttributes(props, { gap: true })}
        style={{ "--sf-grid-columns": columns, ...(align ? { alignItems: align } : {}), ...(widths ? { "--sf-grid-template": widths.map((w) => `minmax(0, ${w}fr)`).join(" ") } : {}) } as CSSProperties}
      >
        {children(component.children)}
      </div>,
    );
  },
  Metric: refreshing(({ props, component, reportContext }) => <SurfaceMetric props={props} componentId={component.id} reportContext={reportContext} />),
  Message: ({ props }) => (
    <div className="sf-a2-message" data-side={props.side === "end" || (text(props.you) !== "" && text(props.you) === text(props.speaker)) ? "end" : "start"}>
      <p className="sf-a2-message-who">
        <b>{text(props.speaker)}</b>
        {props.time != null && text(props.time) !== "" && <span>{text(props.time)}</span>}
      </p>
      <div className="sf-a2-message-body">
        <Markdown text={text(props.text)} />
      </div>
    </div>
  ),
  Conversation: (renderProps) => <ConversationView {...renderProps} />,
  RowList: waitable(refreshing(({ props, component, rows, reportContext, setData }) => {
    const rowKey = text(props.rowKey);
    // `select` without `rowKey` never gets here: the catalog refuses it (`refine`), since only a key can say which row.
    const selects = component.select != null;
    const chosen = props.select == null || typeof props.select === "object" ? null : String(props.select);
    return withFilters(props.filters, (filters) => (
      <RowList
        sourceId={text(props.sourceId)}
        notBefore={text(props.notBefore) || undefined}
        sql={text(props.sql)}
        label={text(props.label) || "Rows"}
        filters={filters}
        sorts={Array.isArray(props.sorts) ? sortInits(props.sorts as SortSpec[]) : undefined}
        pageSize={typeof props.pageSize === "number" ? props.pageSize : undefined}
        rowKey={rowKey || undefined}
        layout={props.layout === "grid" ? "grid" : "list"}
        selectedKey={selects ? chosen : undefined}
        onSelect={
          selects
            ? (key) => {
                setData(component.select, key);
                reportContext({
                  kind: "row.selected",
                  summary: key != null ? `Pressed the row where ${rowKey} is ${key}: it is chosen.` : `Pressed the chosen row again: the choice on ${rowKey} is cleared.`,
                  subject: { column: rowKey, value: key },
                });
              }
            : undefined
        }
        onContext={reportContext}
        // Each row is drawn by the surface itself, so the template is checked, traced and framed like any component.
        renderRow={(row, index) => rows(component.child, [row]).map((drawn) => <Fragment key={index}>{drawn}</Fragment>)}
        emptyMessage={text(props.emptyMessage) || undefined}
        errorMessage={text(props.errorMessage) || undefined}
        onError={queryFailed(props)}
      />
    ));
  }), "select"),
  Markdown: ({ props }) => <Markdown text={text(props.text)} />,
  // Drawn only through the host's resolver (`SurfaceView`'s `resolveImage`); without one, or when it knows nothing of `src`, the `alt` shows.
  Image: ({ props }) => (
    <Image
      src={text(props.src)}
      alt={text(props.alt)}
      caption={text(props.caption) || undefined}
      width={typeof props.width === "number" ? props.width : undefined}
      height={typeof props.height === "number" ? props.height : undefined}
      fit={props.fit === "cover" ? "cover" : "contain"}
      maxHeight={typeof props.maxHeight === "number" ? props.maxHeight : undefined}
    />
  ),
  CodeBlock: ({ props }) => <CodeBlock code={text(props.code)} language={text(props.language) || undefined} />,
  Table: ({ props }) => {
    const columns = (props.columns as string[]) ?? [];
    const rows = (props.rows as unknown[][]) ?? [];
    return (
      <div className="sf-markdown-table sf-a2-table">
        <table>
          {props.caption != null && <caption>{text(props.caption)}</caption>}
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th key={index} scope="col">
                  {text(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {columns.map((_, c) => (
                  <td key={c} data-numeric={typeof row[c] === "number" || undefined}>
                    {text(row[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  },
  Link: ({ props }) => <LinkView props={props} />,
  Checklist: ({ props }) => (
    <ul className="sf-a2-checklist">
      {((props.items as { label: unknown; done?: boolean }[]) ?? []).map((item, index) => (
        <li key={index} data-done={item.done || undefined}>
          <span aria-hidden="true">{item.done ? "✓" : "○"}</span>
          <span>
            {text(item.label)}
            <span className="sf-a2-visually-hidden">{item.done ? " (done)" : " (to do)"}</span>
          </span>
        </li>
      ))}
    </ul>
  ),
  Chips: waitable(({ props, component, dispatch, setData }) => {
    const items = ((props.items as (string | { label: string; value: string })[]) ?? []).map((item) => (typeof item === "string" ? { label: item, value: item } : item));
    // With `selected`, a press writes the value into the surface's own data, so whatever is bound to that path follows with no agent.
    const bound = component.selected != null;
    return (
      <div className="sf-a2-chips" role={bound ? "group" : undefined}>
        {items.map((item) => (
          <button
            key={`${item.label}\u0000${item.value}`}
            type="button"
            className="sf-button"
            aria-pressed={bound ? props.selected === item.value : undefined}
            onClick={() => {
              if (bound) setData(component.selected, item.value);
              dispatch(component.action, { value: item.value });
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    );
  }, "selected"),
  Workspace: (renderProps) => <WorkspaceView {...renderProps} />,
  SideNav: (renderProps) => <SideNavView {...renderProps} />,
  DecisionCard: (renderProps) => <DecisionCardView {...renderProps} />,
  SqlProposal: (renderProps) => <SqlProposalView {...renderProps} />,
  SqlEditor: (renderProps) => <SqlEditorView {...renderProps} />,
  ObjectBrowser: (args) => {
    const open = opener(args);
    return (
      <ObjectBrowser
        sourceId={text(args.props.sourceId)}
        height={typeof args.props.height === "number" ? args.props.height : 360}
        checkboxes={args.props.checkboxes === true}
        onSelect={(item) => (item.kind === "table" || item.kind === "column" || item.kind === "join") && open(item.table ?? "", { column: item.column ?? "" })}
      />
    );
  },
  Explorer: (args) => <ExplorerView {...args} />,
  SemanticModelEditor: (args) => <SemanticModelView {...args} />,
  ReportBuilder: (args) => <ReportView {...args} />,
  FilterBar: ({ props, component, setData, dispatch, reportControls, reportContext }) => (
    <QueryFilters
      sourceId={text(props.sourceId)}
      sql={text(props.sql)}
      // The binding is resolved to the list as it stands; anything else there is treated as no filters.
      filters={Array.isArray(props.filters) ? (props.filters as FilterSpec[]) : []}
      columns={Array.isArray(props.columns) ? (props.columns as string[]) : undefined}
      labels={props.labels !== null && typeof props.labels === "object" && !Array.isArray(props.labels) ? (props.labels as Record<string, string>) : undefined}
      onContext={reportContext}
      onChange={(next) => {
        setData(component.filters, next);
        reportControls({ filters: next });
        if (component.action != null) dispatch(component.action, { filters: next });
      }}
    />
  ),
  FileBrowser: ({ props, component, dispatch, reportContext }) => (
    <FileBrowser
      sourceId={text(props.sourceId) || undefined}
      local={props.local === true}
      onContext={reportContext}
      height={typeof props.height === "number" ? props.height : 360}
      checkboxes={props.checkboxes === true}
      onOpen={component.action != null ? (item, place) => dispatch(component.action, { path: item.path, name: item.name, place: place.id, format: item.format ?? "" }) : undefined}
    />
  ),
  ModelDiagram: ({ props, component, dispatch }) => (
    <ModelDiagram
      sourceId={text(props.sourceId)}
      tables={(props.tables as string[]) ?? []}
      joins={(props.joins as ModelJoin[]) ?? []}
      rowsFrom={props.rowsFrom === true}
      suggestJoins={props.suggest !== false}
      height={typeof props.height === "number" ? props.height : 360}
      onUseSql={component.action != null ? (sql, model) => dispatch(component.action, { sql, tables: model.tables, joins: model.joins }) : undefined}
    />
  ),
  DataSearch: (args) => {
    const open = opener(args);
    return (
      <WithDiscovery>
        <DataSearch sourceIds={text(args.props.sourceId) ? [text(args.props.sourceId)] : undefined} height={typeof args.props.height === "number" ? args.props.height : undefined} onOpen={(object) => open(object.ref?.table ?? "", { column: object.ref?.column ?? "" })} />
      </WithDiscovery>
    );
  },
  ObjectDetail: (args) => {
    const open = opener(args);
    const table = text(args.props.table);
    return (
      <WithDiscovery>
        {table ? (
          <ObjectDetail key={table} objectRef={tableRef(text(args.props.sourceId), table)} onOpen={(object) => open(object.ref?.table ?? "")} />
        ) : (
          <p className="sf-search-empty">Open a table to see what is known about it.</p>
        )}
      </WithDiscovery>
    );
  },
  RelationshipGraph: (args) => {
    const open = opener(args);
    const table = text(args.props.table);
    return (
      <WithDiscovery>
        {table ? <RelationshipGraph key={table} objectRef={tableRef(text(args.props.sourceId), table)} onOpen={(object) => open(object.ref?.table ?? "")} /> : null}
      </WithDiscovery>
    );
  },
  NodeGraph: ({ props, component, dispatch, setData, reportContext }) => {
    const levels = props.levels !== null && typeof props.levels === "object" ? (props.levels as Record<string, string>) : undefined;
    return (
      <NodeGraph
        label={text(props.label)}
        nodes={Array.isArray(props.nodes) ? (props.nodes as Parameters<typeof NodeGraph>[0]["nodes"]) : []}
        links={Array.isArray(props.links) ? (props.links as Parameters<typeof NodeGraph>[0]["links"]) : []}
        {...(text(props.selected) ? { selected: text(props.selected) } : {})}
        {...(Array.isArray(props.groups) ? { groups: props.groups as string[] } : {})}
        {...(levels ? { levels } : {})}
        {...(text(props.noun) ? { noun: text(props.noun) } : {})}
        {...(typeof props.height === "number" ? { height: props.height } : {})}
        onSelect={(node) => {
          // Bound to a path, the open node is written there, so anything else bound to it follows with no agent.
          if (component.selected !== null && typeof component.selected === "object") setData(component.selected, node);
          if (component.action != null) dispatch(component.action, { node });
        }}
        onContext={reportContext}
      />
    );
  },
  AskData: ({ props }) => (
    <WithDiscovery>
      <AskData sourceIds={text(props.sourceId) ? [text(props.sourceId)] : undefined} contextPackId={text(props.contextPackId) || undefined} />
    </WithDiscovery>
  ),
  Sparkline: refreshing(({ props }) => withFilters(props.filters, (filters) => (
    <Sparkline
      filters={filters}
      sourceId={text(props.sourceId)}
      notBefore={text(props.notBefore) || undefined}
      sql={text(props.sql)}
      x={text(props.x)}
      grain={props.grain as SparklineProps["grain"]}
      column={text(props.column) || undefined}
      aggregate={props.aggregate as SparklineProps["aggregate"]}
      label={text(props.label)}
      format={(text(props.format) || undefined) as SparklineProps["format"]}
      currency={text(props.currency) || undefined}
      points={typeof props.points === "number" ? props.points : undefined}
      emptyMessage={text(props.emptyMessage) || undefined}
      errorMessage={text(props.errorMessage) || undefined}
      onError={queryFailed(props)}
    />
  ))),
  BulletGraph: refreshing(({ props }) => withFilters(props.filters, (filters) => (
    <BulletGraph
      filters={filters}
      sourceId={text(props.sourceId)}
      notBefore={text(props.notBefore) || undefined}
      sql={text(props.sql)}
      column={text(props.column) || undefined}
      aggregate={props.aggregate as SparklineProps["aggregate"]}
      label={text(props.label)}
      target={typeof props.target === "number" ? props.target : undefined}
      ranges={(props.ranges as { to: number; label: string }[]) ?? []}
      format={(text(props.format) || undefined) as SparklineProps["format"]}
      currency={text(props.currency) || undefined}
      emptyMessage={text(props.emptyMessage) || undefined}
      errorMessage={text(props.errorMessage) || undefined}
      onError={queryFailed(props)}
    />
  ))),
  SmallMultiples: refreshing(({ props, component, dispatch, reportContext }) => withFilters(props.filters, (filters) => (
    <SmallMultiples
      filters={filters}
      sourceId={text(props.sourceId)}
      notBefore={text(props.notBefore) || undefined}
      sql={text(props.sql)}
      by={text(props.by)}
      type={(text(props.type) || undefined) as SmallMultiplesProps["type"]}
      x={text(props.x)}
      xGrain={(text(props.xGrain) || undefined) as SmallMultiplesProps["xGrain"]}
      y={props.y as SmallMultiplesProps["y"]}
      maxPanels={typeof props.maxPanels === "number" ? props.maxPanels : undefined}
      sharedScale={typeof props.sharedScale === "boolean" ? props.sharedScale : undefined}
      panelHeight={typeof props.panelHeight === "number" ? props.panelHeight : undefined}
      yFormat={(text(props.yFormat) || undefined) as SmallMultiplesProps["yFormat"]}
      label={text(props.label) || undefined}
      onContext={reportContext}
      onPointClick={component.action != null ? (point) => point.x != null && dispatch(component.action, { panel: point.panel, value: String(point.x) }) : undefined}
      emptyMessage={text(props.emptyMessage) || undefined}
      errorMessage={text(props.errorMessage) || undefined}
      onError={queryFailed(props)}
    />
  ))),
  CohortGrid: refreshing(({ props, component, dispatch, reportContext }) => withFilters(props.filters, (filters) => (
    <CohortGrid
      filters={filters}
      sourceId={text(props.sourceId)}
      notBefore={text(props.notBefore) || undefined}
      sql={text(props.sql)}
      cohort={text(props.cohort)}
      cohortGrain={(text(props.cohortGrain) || undefined) as CohortGridProps["cohortGrain"]}
      period={text(props.period)}
      column={text(props.column) || undefined}
      aggregate={(text(props.aggregate) || undefined) as CohortGridProps["aggregate"]}
      show={props.show === "value" ? "value" : undefined}
      periodLabel={text(props.periodLabel) || undefined}
      maxCohorts={typeof props.maxCohorts === "number" ? props.maxCohorts : undefined}
      maxPeriods={typeof props.maxPeriods === "number" ? props.maxPeriods : undefined}
      label={text(props.label) || undefined}
      onContext={reportContext}
      onCellClick={component.action != null ? (cell) => dispatch(component.action, { cohort: cell.cohort, period: cell.period, value: cell.value }) : undefined}
      emptyMessage={text(props.emptyMessage) || undefined}
      errorMessage={text(props.errorMessage) || undefined}
      onError={queryFailed(props)}
    />
  ))),
  MetricTree: refreshing(({ props, component, dispatch, reportContext }) => {
    const root = Array.isArray(props.nodes) ? nestNodes(props.nodes as FlatNode[]) : undefined;
    if (!root) return null;
    return withFilters(props.filters, (filters) => withFilters((props.compare as { filters?: unknown } | undefined)?.filters, (compared) => (
      <MetricTree
        filters={filters}
        sourceId={text(props.sourceId)}
        notBefore={text(props.notBefore) || undefined}
        sql={text(props.sql)}
        root={root}
        compare={compared && props.compare ? { label: (props.compare as { label: string }).label, filters: compared } : undefined}
        additive={props.additive === true}
        openDepth={typeof props.openDepth === "number" ? props.openDepth : undefined}
        label={text(props.label) || undefined}
        onContext={reportContext}
        onNodeClick={component.action != null ? (node) => dispatch(component.action, { id: node.id, label: node.label }) : undefined}
        emptyMessage={text(props.emptyMessage) || undefined}
        errorMessage={text(props.errorMessage) || undefined}
        onError={queryFailed(props)}
      />
    )));
  }),
  // The shapes are the host's (`MapShapesProvider`): an agent names a map and can never make the page load one.
  GeoMap: refreshing(({ props, component, dispatch, reportContext }) => withFilters(props.filters, (filters) => (
    <GeoMap
      filters={filters}
      sourceId={text(props.sourceId)}
      notBefore={text(props.notBefore) || undefined}
      sql={text(props.sql)}
      map={text(props.map)}
      region={text(props.region)}
      value={props.value as GeoMapProps["value"]}
      format={(text(props.format) || undefined) as GeoMapProps["format"]}
      height={typeof props.height === "number" ? props.height : undefined}
      label={text(props.label) || undefined}
      onContext={reportContext}
      onRegionClick={component.action != null ? (place) => dispatch(component.action, { region: place.name, value: place.value == null ? "" : String(place.value) }) : undefined}
      emptyMessage={text(props.emptyMessage) || undefined}
      errorMessage={text(props.errorMessage) || undefined}
      onError={queryFailed(props)}
    />
  ))),
  DateRangePicker: ({ props, component, setData, dispatch, reportControls, reportContext }) => {
    const column = text(props.column);
    // The binding is resolved to the list as it stands; anything else there is treated as no filters.
    const list = Array.isArray(props.filters) ? (props.filters as FilterSpec[]) : [];
    return (
      <DateRangePicker
        label={text(props.label)}
        value={dateRangeOfFilters(column, list)}
        presets={Array.isArray(props.presets) && props.presets.length > 0 ? (props.presets as DateRangePickerProps["presets"]) : undefined}
        required={props.required === true}
        min={text(props.min) || undefined}
        max={text(props.max) || undefined}
        onContext={reportContext}
        onChange={(range) => {
          const next = withDateRange(column, list, range);
          setData(component.filters, next);
          reportControls({ filters: next });
          if (component.action != null) dispatch(component.action, { filters: next });
        }}
      />
    );
  },
  FilterSearch: ({ props, component, setData, dispatch, reportControls, reportContext }) => (
    <FilterSearch
      label={text(props.label)}
      column={text(props.column)}
      // The binding is resolved to the list as it stands; anything else there is treated as no filters.
      filters={Array.isArray(props.filters) ? (props.filters as FilterSpec[]) : []}
      placeholder={typeof props.placeholder === "string" && props.placeholder !== "" ? props.placeholder : undefined}
      onContext={reportContext}
      onChange={(next) => {
        setData(component.filters, next);
        reportControls({ filters: next });
        if (component.action != null) dispatch(component.action, { filters: next });
      }}
    />
  ),
  FilterSelect: waitable(({ props, component, setData, dispatch, reportControls, reportContext }) => {
    const sourceId = text(props.sourceId);
    return (
      <FilterSelect
        label={text(props.label)}
        column={text(props.column)}
        // With a `filters` path the choice is read from the list there; with only a `value` path, from that.
        filters={component.filters !== undefined ? (Array.isArray(props.filters) ? (props.filters as FilterSpec[]) : []) : undefined}
        value={props.value as FilterValue | FilterValue[] | null | undefined}
        options={Array.isArray(props.options) ? (props.options as (string | FilterSelectOption)[]) : valueOptions(props.values, props.words === true)}
        words={props.words === true}
        sourceId={sourceId || undefined}
        sql={text(props.sql) || undefined}
        display={props.display === "segmented" ? "segmented" : undefined}
        multiple={props.multiple === true}
        required={props.required === true}
        onContext={reportContext}
        onChange={(change) => {
          if (component.filters !== undefined) setData(component.filters, change.filters);
          if (component.value !== undefined) setData(component.value, change.value);
          reportControls({ ...(component.filters !== undefined ? { filters: change.filters } : {}), ...(component.value !== undefined ? { value: change.value } : {}) });
          if (component.action != null) dispatch(component.action, { filters: change.filters, value: change.value });
        }}
      />
    );
  }, "value"),
  ExportButton: ({ props, reportContext }) => withFilters(props.filters, (filters) => (
    <ExportButton
      filters={filters}
      sourceId={text(props.sourceId)}
      sql={text(props.sql)}
      sorts={Array.isArray(props.sorts) ? (props.sorts as { column: string; desc?: boolean }[]) : undefined}
      columns={Array.isArray(props.columns) ? (props.columns as string[]) : undefined}
      name={text(props.name) || undefined}
      label={text(props.label) || undefined}
      onContext={reportContext}
    />
  )),
  TreeTable: ({ props, component, dispatch, reportContext, reportControls }) => (
    <TreeTable
      label={text(props.label)}
      columns={(props.columns as TreeColumn[]) ?? []}
      rows={nestRows((props.rows as FlatRow[]) ?? [])}
      defaultExpanded={Array.isArray(props.expanded) ? (props.expanded as string[]) : undefined}
      checkboxes={props.checkboxes === true}
      defaultSelected={Array.isArray(props.selected) ? (props.selected as string[]) : undefined}
      onSelectedChange={(selected) => reportControls({ selected })}
      height={typeof props.height === "number" ? props.height : undefined}
      onContext={reportContext}
      onRowClick={component.action != null ? (row) => dispatch(component.action, { id: row.id }) : undefined}
    />
  ),
  StepFlow: ({ props }) => <StepFlow label={text(props.label)} steps={flowSteps((props.steps as Partial<FlowStep>[]) ?? [], props.current)} />,
  AskCard: ({ props, component, dispatch, reportContext }) => {
    const asker = props.asker as { name: string } | undefined;
    const strings = (value: unknown) => (Array.isArray(value) ? (value as string[]) : undefined);
    return (
      <AskCard
        id={`sf-ask-${component.id}`}
        kind={props.kind as AskCardProps["kind"]}
        question={text(props.question)}
        asker={asker?.name ? { name: asker.name } : undefined}
        title={text(props.title) || undefined}
        step={text(props.step) || undefined}
        run={text(props.run) || undefined}
        placeholder={text(props.placeholder) || undefined}
        options={props.options as AskCardProps["options"]}
        allowOther={props.allowOther === true}
        types={strings(props.types)}
        maxSizeMb={typeof props.maxSizeMb === "number" ? props.maxSizeMb : undefined}
        multiple={props.multiple === true}
        workspaceFiles={props.workspaceFiles === true}
        connector={props.connector as AskCardProps["connector"]}
        sql={text(props.sql) || undefined}
        statements={typeof props.statements === "number" ? props.statements : undefined}
        engine={text(props.engine) || undefined}
        held={text(props.held) || undefined}
        truncated={props.truncated === true}
        summary={strings(props.summary)}
        busy={props.busy === true}
        error={text(props.error) || undefined}
        settled={props.settled as AskCardProps["settled"]}
        onContext={reportContext}
        onAnswer={(answer) => dispatch(component.action, { ...answer })}
      />
    );
  },
  AskPointer: ({ props }) => <AskPointer question={text(props.question)} target={`sf-ask-${text(props.target)}`} />,
  PlanReview: ({ props, component, dispatch }) => (
    <PlanReview
      title={text(props.title)}
      summary={text(props.summary) || undefined}
      proposedBy={text(props.proposedBy) || undefined}
      steps={(props.steps as PlanStep[]) ?? []}
      onDecide={(decision) => dispatch(component.action, { ...decision })}
    />
  ),
  ActionReceipt: ({ props, component, dispatch }) => (
    <ActionReceipt
      title={text(props.title)}
      outcome={(text(props.outcome) || "done") as ActionReceiptProps["outcome"]}
      summary={text(props.summary) || undefined}
      ranAt={text(props.ranAt) || undefined}
      ranBy={text(props.ranBy) || undefined}
      approvedBy={(props.approvedBy as ActionReceiptProps["approvedBy"]) ?? []}
      sql={text(props.sql) || undefined}
      changes={(props.changes as ActionReceiptProps["changes"]) ?? []}
      undo={props.undo as ActionReceiptProps["undo"]}
      onUndo={component.action ? () => dispatch(component.action, {}) : undefined}
    />
  ),
  PiiReview: ({ props, component, dispatch }) => (
    <PiiReview
      table={text(props.table)}
      purpose={text(props.purpose) || undefined}
      columns={(props.columns as PiiColumn[]) ?? []}
      onDecide={(decision) => dispatch(component.action, { ...decision })}
    />
  ),
  ThemeSwitch: ({ props }) => <ThemeSwitchView props={props} />,
  QueryPlan: ({ props }) => <QueryPlan sourceId={text(props.sourceId)} sql={text(props.sql)} />,
  SourceList: () => <SourceList />,
  PipelineGraph: ({ props, component, dispatch }) => <PipelineGraphView props={props} action={component.action} dispatch={dispatch} />,
  AlertList: ({ props, component, dispatch, reportContext }) => (
    <WithAlerts>
      <AlertList
        sourceId={text(props.sourceId) || undefined}
        subscriber={text(props.subscriber) || undefined}
        history={typeof props.history === "number" ? props.history : undefined}
        onEdit={component.action != null ? (rule) => dispatch(component.action, { alert: rule?.id ?? "", name: rule?.name ?? "" }) : undefined}
        onContext={reportContext}
      />
    </WithAlerts>
  ),
  AlertEditor: (renderProps) => (
    <WithAlerts>
      <AlertEditorView {...renderProps} />
    </WithAlerts>
  ),
  ColumnLineage: (renderProps) => <ColumnLineageSurface {...renderProps} />,
  ColumnLineageView: (renderProps) => {
    const { onChosen, ...shared } = lineageProps(renderProps);
    const { props } = renderProps;
    return (
      <WithLineage>
        <ColumnLineageView {...shared} sourceId={text(props.sourceId)} table={text(props.table)} column={text(props.column) || undefined} depth={typeof props.depth === "number" ? props.depth : undefined} onSelect={onChosen} />
      </WithLineage>
    );
  },
  PipelineView: ({ props, component, dispatch, reportContext }) => (
    <WithPipelines>
      <PipelineView
        pipelineId={text(props.pipelineId)}
        onRun={component.action != null ? ({ kind, ...event }) => dispatch(component.action, { ...event, event: kind }) : undefined}
        onContext={reportContext}
      />
    </WithPipelines>
  ),
  DatasetReview: (renderProps) => <DatasetReviewView {...renderProps} />,
  IngestWizard: ({ props }) => (
    <WithPipelines>
      <IngestWizardView props={props} />
    </WithPipelines>
  ),
  QualityScorecard: ({ props, component, dispatch, reportContext }) => (
    <QualityScorecard
      runs={(props.runs as QualityRun[]) ?? []}
      datasets={(props.datasets as QualityDataset[]) ?? []}
      label={text(props.label) || undefined}
      onOpenFailing={component.action != null ? (dataset, check) => dispatch(component.action, { dataset, check: check.name }) : undefined}
      onContext={reportContext}
    />
  ),
  PipelineQuality: ({ props, component, dispatch, reportContext }) => (
    <WithPipelines>
      <PipelineQuality
        pipelineId={text(props.pipelineId)}
        runs={typeof props.runs === "number" ? props.runs : undefined}
        onOpenSql={component.action != null ? (sql, dataset, check) => dispatch(component.action, { dataset, check, sql }) : undefined}
        onContext={reportContext}
      />
    </WithPipelines>
  ),
  RunHistory: ({ props }) => <RunHistory runs={(props.runs as PipelineRun[]) ?? []} />,
  ExpectationsPanel: ({ props }) => <ExpectationsPanel expectations={(props.expectations as Expectation[]) ?? []} />,
  SchemaDiff: ({ props }) => (
    <SchemaDiff changes={(props.changes as SchemaChange[]) ?? []} rescuedCount={typeof props.rescuedCount === "number" ? props.rescuedCount : undefined} mode={text(props.mode) || undefined} />
  ),
  StreamMetrics: ({ props }) => <StreamMetrics progress={(props.progress as StreamProgress[]) ?? []} />,
  ContextBuilder: (renderProps) => (
    <WithDiscovery>
      <ContextBuilderView {...renderProps} />
    </WithDiscovery>
  ),
};
