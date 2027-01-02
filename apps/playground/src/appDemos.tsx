import { create } from "@bufbuild/protobuf";
import { CanvasEditorDemo, DeckEditorDemo, ReportEditorDemo } from "./documentDemos.js";
import { AnalyticsChat, type AttachResult, Chat, type ChatProvider, type ChatSettings, type ChatThread, MiniChat, PageStudio, type ReplyActions, type ReplyContext, browserSpeech, memorySessions } from "@surfaces-ui/chat";
import {
  Accordion,
  AccordionItem,
  type AccordionProps,
  Avatar,
  AvatarGroup,
  type AvatarProps,
  BoxPlot,
  type BoxPlotProps,
  Breadcrumbs,
  type BreadcrumbsProps,
  CorrelationMatrix,
  type CorrelationMatrixProps,
  DataFreshness,
  type DataFreshnessProps,
  DataProfile,
  type DataProfileProps,
  QueryHistory,
  type QueryHistoryProps,
  QueryParameters,
  type QueryParametersProps,
  TableCompare,
  type TableCompareProps,
  Chart,
  DateRangePicker,
  type DateRangePickerProps,
  ExportButton,
  type ExportButtonProps,
  GeoMap,
  type GeoMapProps,
  type MapShapes,
  type NamedMap,
  SmallMultiples,
  type SmallMultiplesProps,
  TreeTable,
  type TreeRow,
  type TreeTableProps,
  dateRangeFilters,
  CertificationBadge,
  ChecksPanel,
  Combobox,
  type ComboboxOption,
  type ComboboxProps,
  ConfirmDialog,
  type ConfirmDialogProps,
  ConnectionBuilder,
  type ConnectionDraft,
  type DataTableColumn,
  type DataTableProps,
  type DataTableSort,
  DataTable,
  DataSourceProvider,
  ItemControls,
  Pagination,
  type PaginationProps,
  type SelectionAction,
  SelectionBar,
  type SelectionBarProps,
  StatusBadge,
  type StatusBadgeProps,
  ModelLineage,
  NavBar,
  type NavBarProps,
  ObjectInfo,
  Popover,
  type PopoverProps,
  ResizeHandle,
  type ResizeHandleProps,
  SegmentedControl,
  type SegmentedControlProps,
  Tabs,
  type TabsProps,
  ThemePicker,
  CodeEditor,
  type CodeEditorProps,
  standardControls,
} from "@surfaces-ui/components";
import {
  Button,
  type ButtonProps,
  Checkbox,
  type CheckboxProps,
  ChipGroup,
  type ChipOption,
  ChoiceCards,
  type ChoiceCardsProps,
  Dialog,
  type DialogProps,
  DiffView,
  type DiffViewProps,
  MenuButton,
  MenuGroup,
  type MenuButtonProps,
  MenuOption,
  Notice,
  type NoticeProps,
  PermissionPrompt,
  type PermissionPromptProps,
  Select,
  type SelectProps,
  Switch,
  type SwitchProps,
  TextField,
  type TextFieldProps,
  ToastProvider,
  type ToastProviderProps,
  Tooltip,
  type TooltipProps,
  useToast,
} from "@surfaces-ui/components";
import { ChartLoader, type ChartLoaderProps, DraftCard, type DraftCardProps, ErrorPage, type ErrorPageProps, Loading, type LoadingProps, WorkingLine, type WorkingLineProps } from "@surfaces-ui/components";
import { MovingMark, type MovingMarkProps } from "@surfaces-ui/components/brand";
import { type Pipelines, filtersFromSpec, memoryDataSource, semanticModelFromDataset } from "@surfaces-ui/data";
import { SurfacesDevTools } from "@surfaces-ui/devtools";
import { A2UI_VERSION, analyticsCatalog, catalogEditorSchema } from "@surfaces-ui/spec";
import { SurfaceView, lazyAnalyticsRenderers, useSurfaces } from "@surfaces-ui/spec/react";
import { createRecorder } from "@surfaces-ui/trace";
import { AgentInfoSchema, CertificationSchema, CheckKind, CheckSeverity, PipelineSchema, RunSchema, RunState } from "@surfaces-ui/proto";
import { memoryStorage } from "@surfaces-ui/state";
import { presets } from "@surfaces-ui/tokens";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { loadMaps } from "./maps.js";
import { demoAgent } from "./demoAgent.js";
import { demoEditorAssist } from "./demoEditorAssist.js";
import { demoGuide, guideStarters } from "./demoGuide.js";
import { demoPageAgent, demoPageStarters } from "./demoPageAgent.js";
import { pagesFor } from "./examples.js";
import { focusFor } from "./focus.js";
import { type ActiveSource, firstTable } from "./source.js";

/** The analytics catalog's components as a JSON Schema, made once: it is large. */
let editorSchema: Record<string, unknown> | undefined;
const demoEditorSchema = () => (editorSchema ??= catalogEditorSchema(analyticsCatalog, "components"));

/*
 * Working demos for the parts of each app component that take code: an
 * agent, saved conversations, a pipeline backend, a set of controls. The
 * Components area switches each on or off; what a component calls back is
 * written to the page's log.
 */

/** Rows for the demos of components that read data, the same whatever source is picked, so each demo shows what it is for. */
const demoOrders = Array.from({ length: 240 }, (_, i) => {
  const region = ["North", "South", "East", "West"][i % 4]!;
  const wave = Math.sin(i * 1.7) * 0.5 + 0.5;
  const units = 1 + Math.round(wave * 9 + (i % 5));
  const discount = Math.round((0.3 - units * 0.015 + Math.cos(i) * 0.03) * 100) / 100;
  const amount = Math.round(units * (40 + (i % 4) * 14) * (1 - discount) + Math.sin(i * 3.1) * 25);
  return { id: i + 1, region, channel: i % 3 === 0 ? "Store" : "Web", ordered_at: new Date(Date.UTC(2026, 6 + (i % 5), 1 + (i % 27))), units, discount, amount, days_to_ship: 1 + ((i * 7) % 6) + (region === "West" ? 3 : 0), note: i % 9 === 0 ? null : "ok" };
});
const demoData = memoryDataSource({
  tables: {
    orders: demoOrders,
    customers_before: [
      { id: 101, name: "Ada Lovelace", plan: "Free", seats: 1, region: "North" },
      { id: 102, name: "Bo Diaz", plan: "Team", seats: 8, region: "South" },
      { id: 103, name: "Cy Okafor", plan: "Team", seats: 12, region: "East" },
      { id: 104, name: "Di Marsh", plan: "Free", seats: 1, region: "West" },
    ],
    customers_after: [
      { id: 101, name: "Ada Lovelace", plan: "Team", seats: 5, region: "North" },
      { id: 102, name: "Bo Diaz", plan: "Team", seats: 8, region: "South" },
      { id: 103, name: "Cy Okafor", plan: "Team", seats: 20, region: "East" },
      { id: 105, name: "Eli Novak", plan: "Free", seats: 1, region: "North" },
    ],
  },
});

export interface DemoProps {
  props: Record<string, unknown>;
  /** The parts switched on. */
  parts: Set<string>;
  source: ActiveSource;
  /** Records a callback: which prop, and what it was given. */
  log(prop: string, value?: unknown): void;
  /** Writes a plain prop back to the page's props, for a component the host holds the value of. */
  setProp(prop: string, value: unknown): void;
}

const PROVIDERS: ChatProvider[] = [
  { id: "scripted", label: "Scripted demo", detail: "A fixed script in this page; not a model", models: [{ id: "script", label: "Demo script" }] },
  { id: "local", label: "This machine", detail: "Shown as an example; not connected here", models: [{ id: "qwen3:8b" }, { id: "llama3.2:3b" }] },
];
const AGENTS = [
  create(AgentInfoSchema, {
    id: "demo",
    name: "Demo analyst",
    isDefault: true,
    models: [{ id: "script", label: "Demo script" }],
    skills: [
      { id: "chart-standards", name: "Chart standards", description: "Tufte and Few's rules for every chart." },
      { id: "personal-data", name: "Personal data", description: "Asks before showing a column that may hold personal data." },
    ],
  }),
];

function useFocus(source: ActiveSource) {
  const table = firstTable(source);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the focus depends only on the source id and table.
  return useMemo(() => focusFor(source.sourceId, table), [source.sourceId, table]);
}

const on = <T,>(parts: Set<string>, prop: string, value: T): T | undefined => (parts.has(prop) ? value : undefined);

/**
 * A reply's toolbar for the parts switched on: every entry but help with `replyActions`, and help (the Chat page's
 * scripted guide, not a model) with `replyActions.help`, each callback written to the log. Neither on: no toolbar.
 */
function useReplyActions(parts: Set<string>, log: DemoProps["log"]): ReplyActions | undefined {
  const guide = useMemo(() => demoGuide(), []);
  const speech = useMemo(() => browserSpeech(), []);
  const toolbar = parts.has("replyActions");
  const help = parts.has("replyActions.help");
  if (!toolbar && !help) return undefined;
  return {
    ...(toolbar
      ? {
          onRate: (reply, rating) => log("replyActions.onRate", { messageId: reply.messageId, rating: rating ?? "none" }),
          onFeedback: (feedback) => log("replyActions.onFeedback", { reasons: feedback.reasons, comment: feedback.comment, includeContent: feedback.includeContent }),
          speech,
          copy: true,
        }
      : {}),
    ...(help ? { help: { agent: guide, starters: guideStarters } } : {}),
  };
}

function AnalyticsChatDemo({ props, parts, source, log }: DemoProps) {
  const focus = useFocus(source);
  const agent = useMemo(() => demoAgent(source.dataSource, focus), [source.dataSource, focus]);
  const sessions = useMemo(() => memorySessions(), []);
  const speech = useMemo(() => browserSpeech(), []);
  const [voice, setVoice] = useState(false);
  const [settings, setSettings] = useState<ChatSettings>(() => ({ sourceId: source.sourceId, ...(props.settings as object) }));
  const replyActions = useReplyActions(parts, log);
  const attachFiles = async (files: File[]): Promise<AttachResult[]> => {
    log("attachFiles", files.map((f) => f.name));
    return files.map((file) => ({ file, error: "Kept on this computer: this page only shows the chip." }));
  };
  return (
    <AnalyticsChat
      {...props}
      agent={agent}
      settings={settings}
      onSettingsChange={(next) => {
        setSettings(next);
        log("onSettingsChange", next);
      }}
      sessions={on(parts, "sessions", sessions)}
      artifacts={on(parts, "artifacts", true)}
      browse={on(parts, "browse", { sourceId: source.sourceId, sourceLabel: source.sourceId })}
      agents={on(parts, "agents", AGENTS)}
      providers={on(parts, "providers", PROVIDERS)}
      attachFiles={parts.has("attachFiles") ? attachFiles : undefined}
      speech={on(parts, "speech", speech)}
      speechConsent={{ given: voice, onGive: () => setVoice(true) }}
      replyActions={replyActions}
      onContext={(note) => log("onContext", note.summary)}
      onLayoutChange={(layout) => log("onLayoutChange", layout.columns)}
      onConnect={(connector) => log("onConnect", connector.id)}
    />
  );
}

function ChatDemo({ props, parts, source, log }: DemoProps) {
  const focus = useFocus(source);
  const agent = useMemo(() => demoAgent(source.dataSource, focus), [source.dataSource, focus]);
  const storage = useMemo(() => memoryStorage(), []);
  const [settings, setSettings] = useState<ChatSettings>(() => ({ sourceId: source.sourceId, ...(props.settings as object) }));
  const replyActions = useReplyActions(parts, log);
  const menus = parts.has("agents") || parts.has("providers");
  return (
    <Chat
      {...props}
      agent={agent}
      storage={on(parts, "storage", storage)}
      replyActions={replyActions}
      agents={on(parts, "agents", AGENTS)}
      providers={on(parts, "providers", PROVIDERS)}
      settings={settings}
      onSettingsChange={
        menus
          ? (next) => {
              setSettings(next);
              log("onSettingsChange", next);
            }
          : undefined
      }
      onThreadChange={(thread) => log("onThreadChange", `${thread.messages.length} messages`)}
      onContext={(note) => log("onContext", note.summary)}
    />
  );
}

/** A help chat opened from a button of the page's own, about one reply given as plain data, answered by the scripted guide. */
function MiniChatDemo({ props, parts, log }: DemoProps) {
  const guide = useMemo(() => demoGuide(), []);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState<ChatThread | undefined>();
  const given = props.about as Partial<ReplyContext> | undefined;
  const about = useMemo<ReplyContext | undefined>(
    () => (given ? { messageId: 0, question: "", text: "", generatedBy: "", steps: [], components: [], ...given } : undefined),
    [given],
  );
  return (
    <div className="app-demo-stack">
      <p className="hint">The help agent here is a script, not a model: the Chat page's guide. It explains the reply below and changes nothing.</p>
      {about && (
        <div className="app-demo-tile">
          <strong>{about.question}</strong>
          <p>{about.text}</p>
          <p className="hint">Answered by {about.generatedBy}</p>
        </div>
      )}
      <div className="app-demo-row">
        <button ref={button} type="button" className="sf-button" aria-expanded={open} onClick={() => setOpen((was) => !was)}>
          Ask for help
        </button>
      </div>
      {open && (
        <MiniChat
          help={{ agent: guide, starters: guideStarters }}
          about={about}
          catalog={analyticsCatalog}
          renderers={lazyAnalyticsRenderers}
          anchor={parts.has("anchor") ? button.current : undefined}
          replyActions={on(parts, "replyActions", { onRate: (reply, rating) => log("replyActions.onRate", { messageId: reply.messageId, rating: rating ?? "none" }), copy: true } satisfies ReplyActions)}
          initialThread={parts.has("initialThread") ? kept : undefined}
          onThreadChange={(thread) => {
            setKept(thread);
            log("onThreadChange", `${thread.messages.length} messages`);
          }}
          onContinue={(handoff) => log("onContinue", handoff.text)}
          onClose={() => {
            setOpen(false);
            log("onClose");
            button.current?.focus();
          }}
        />
      )}
    </div>
  );
}

function PageStudioDemo({ props, parts, source, log }: DemoProps) {
  const focus = useFocus(source);
  const agent = useMemo(() => demoPageAgent(source.dataSource, focus), [source.dataSource, focus]);
  const page = useMemo(() => pagesFor(focus)[0]!, [focus]);
  const [settings, setSettings] = useState({});
  return (
    <PageStudio
      starters={demoPageStarters(focus)}
      {...props}
      agent={agent}
      page={page}
      providers={on(parts, "providers", PROVIDERS)}
      settings={settings}
      onSettingsChange={(next) => {
        setSettings(next);
        log("onSettingsChange", next);
      }}
      onChange={(next) => log("onChange", `${next.components.length} components`)}
    />
  );
}

/** A small pipeline whose one dataset a model is built on, with a run whose checks passed but one warned. */
const pipeline = create(PipelineSchema, {
  summary: { id: "refunds", name: "Refunds", sourceId: "demo" },
  datasets: [
    {
      name: "lines_clean",
      description: "Order lines, cleaned.",
      grain: "One order line.",
      primaryKey: ["line_id"],
      inputs: ["lines"],
      inputsDeclared: true,
      columns: [
        { name: "line_id", type: "BIGINT" },
        { name: "region", type: "VARCHAR", description: "Sales region." },
        { name: "line_amount", type: "DOUBLE" },
      ],
      checks: [
        { name: "unique_line_id", kind: CheckKind.UNIQUE, columns: ["line_id"], implied: true },
        { name: "not_null_line_id", kind: CheckKind.NOT_NULL, columns: ["line_id"], implied: true },
        { name: "accepted_values_region", kind: CheckKind.ACCEPTED_VALUES, columns: ["region"], severity: CheckSeverity.WARN },
      ],
      state: RunState.COMPLETED,
      builtAt: "2026-11-14T08:30:00Z",
      lastRunId: "run-1",
    },
  ],
});
const run = create(RunSchema, {
  id: "run-1",
  pipelineId: "refunds",
  datasetRuns: [
    {
      name: "lines_clean",
      checks: [
        { name: "unique_line_id", failedRecords: 0n },
        { name: "not_null_line_id", failedRecords: 0n },
        { name: "accepted_values_region", severity: CheckSeverity.WARN, failedRecords: 2n, summary: "2 rows have a region not in the list." },
      ],
    },
  ],
});
/** Only what `ModelLineage` reads: the pipeline and its run. */
const lineagePipelines = {
  listPipelines: async () => ({ pipelines: [pipeline.summary] }),
  getPipeline: async () => ({ pipeline }),
  getRun: async () => ({ run }),
} as unknown as Pipelines;
const lineageModel = semanticModelFromDataset(pipeline, "lines_clean");

function ItemControlsDemo({ props, log }: DemoProps) {
  const act = (what: string) => () => log("onSelect", what);
  const controls = standardControls("Revenue by month", {
    edit: act("change"),
    wider: act("wider"),
    narrower: false,
    earlier: act("earlier"),
    later: act("later"),
    duplicate: act("duplicate"),
    remove: act("remove"),
  });
  return (
    <div className="app-demo-tile sf-controls-host" data-controls="corner">
      <ItemControls label="Item controls" {...props} controls={controls} />
      <p className="hint">A tile. Point at it or tab into it; Narrower is greyed because the tile is already as narrow as it goes.</p>
    </div>
  );
}

type DemoRow = Record<string, unknown> & { id: string };
const rowsOf = (value: unknown): DemoRow[] => (Array.isArray(value) ? value.filter((r): r is DemoRow => !!r && typeof r === "object" && typeof (r as DemoRow).id === "string") : []);

/** A table whose host sorts the rows it holds, as a server would, and keeps the selection. */
function DataTableDemo({ props, parts, log, setProp }: DemoProps) {
  const given = props as unknown as Partial<DataTableProps<DemoRow>>;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const columns: DataTableColumn<DemoRow>[] = (Array.isArray(given.columns) ? given.columns : [])
    .filter((c) => c && typeof c.id === "string" && typeof c.label === "string")
    .map((c) => (c.id === "status" ? { ...c, cell: (row: DemoRow) => <StatusBadge label={String(row.status)} tone={row.status === "On" ? "success" : "danger"} /> } : c));
  const sort = given.sort;
  // The host's server sorts; here the page stands in for it.
  const rows = [...rowsOf(given.rows)].sort((a, b) => {
    if (!sort) return 0;
    const [x, y] = [a[sort.column], b[sort.column]];
    const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return sort.desc ? -order : order;
  });
  return (
    <DataTable<DemoRow>
      label={given.label ?? "Rows"}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowName={(row) => String(row.name ?? row.id)}
      rowHeader={given.rowHeader}
      sort={sort}
      onSortChange={(next: DataTableSort) => {
        setProp("sort", next);
        log("onSortChange", next);
      }}
      selected={on(parts, "selected", selected)}
      onSelectedChange={(next) => {
        setSelected(next);
        log("onSelectedChange", [...next]);
      }}
      allSelected={given.allSelected}
      selectable={on(parts, "selectable", (row: DemoRow) => row.id !== "u1")}
      rowControls={on(parts, "rowControls", (row: DemoRow) => [
        row.status === "On"
          ? { id: "turn-off", label: `Turn off ${row.name}`, icon: "power" as const, onSelect: () => log("turn off", row.id) }
          : { id: "turn-on", label: `Turn on ${row.name}`, icon: "power" as const, onSelect: () => log("turn on", row.id) },
        { id: "sign-out", label: `Sign ${row.name} out everywhere`, icon: "sign-out" as const, onSelect: () => log("sign out", row.id), disabled: row.status !== "On" },
        { id: "open", label: `Open ${row.name}'s page`, icon: "more" as const, onSelect: () => log("open", row.id) },
      ])}
      controlsShow={given.controlsShow}
      rowMenu={on(parts, "rowMenu", (row: DemoRow) => [
        { label: "Copy email", onSelect: () => log("copy email", row.email) },
        { label: "Open their page", onSelect: () => log("open", row.id) },
      ])}
      rowState={on(parts, "rowState", (row: DemoRow) => (row.status === "On" ? undefined : "off"))}
      loading={given.loading}
      empty={on(parts, "empty", <span>No one matches. Try another search.</span>)}
    />
  );
}

function SelectionBarDemo({ props, parts, log, setProp }: DemoProps) {
  const given = props as unknown as Partial<SelectionBarProps>;
  const [handing, setHanding] = useState(false);
  const actions: SelectionAction[] = (Array.isArray(given.actions) ? given.actions : [])
    .filter((a) => a && typeof a.id === "string" && typeof a.label === "string")
    .map((a) => ({ ...a, onSelect: () => log("onSelect", a.id) }));
  if (parts.has("children")) actions.push({ id: "hand-over", label: "Hand over their work…", expanded: handing, onSelect: () => setHanding(!handing) });
  return (
    <SelectionBar
      {...given}
      count={typeof given.count === "number" ? given.count : 0}
      actions={actions}
      onClear={() => {
        setProp("count", 0);
        log("onClear");
      }}
      onAllMatchingChange={(all) => {
        setProp("allMatching", all);
        if (all && typeof given.total === "number") setProp("count", given.total);
        log("onAllMatchingChange", all);
      }}
    >
      {handing && parts.has("children") ? (
        <form className="app-demo-row" onSubmit={(event) => (event.preventDefault(), log("hand over"))}>
          <label>
            Hand everything they own to <input className="sf-input" type="email" required />
          </label>
          <button type="submit" className="sf-button" data-variant="primary">
            Hand over
          </button>
        </form>
      ) : null}
    </SelectionBar>
  );
}

function ConfirmDialogDemo({ props, parts, log, setProp }: DemoProps) {
  const given = props as unknown as Partial<ConfirmDialogProps>;
  const title = given.title ?? "Go ahead?";
  return (
    <div>
      <button type="button" className="sf-button" data-variant={given.danger ? "danger" : undefined} onClick={() => setProp("open", true)}>
        {given.confirmLabel ?? "Confirm"}…
      </button>
      <ConfirmDialog
        {...given}
        open={given.open === true}
        title={title}
        body={on(parts, "body", <p>They are signed out everywhere now and cannot sign in until turned back on. What they own stays theirs.</p>)}
        onConfirm={() => {
          setProp("open", false);
          log("onConfirm");
        }}
        onCancel={() => {
          setProp("open", false);
          log("onCancel");
        }}
      />
    </div>
  );
}

function ComboboxDemo({ props, log, setProp }: DemoProps) {
  const given = props as unknown as Partial<ComboboxProps>;
  const all: ComboboxOption[] = Array.isArray(given.options) ? given.options.filter((o) => o && typeof o.value === "string" && typeof o.label === "string") : [];
  const value = typeof given.value === "string" ? given.value : "";
  // The host searches, as its server would; the box shows what comes back.
  const words = value.trim().toLowerCase();
  const options = words ? all.filter((o) => `${o.label} ${o.value} ${o.detail ?? ""}`.toLowerCase().includes(words)) : all;
  return (
    <div className="app-demo-narrow">
      <Combobox
        {...given}
        label={given.label ?? "Choose"}
        value={value}
        options={options}
        onChange={(next) => {
          setProp("value", next);
          log("onChange", next);
        }}
        onPick={(option) => log("onPick", option.value)}
      />
    </div>
  );
}

/** Two panes side by side, the handle on the first one's right edge: the page holds the share, as a host would. */
function ResizeHandleDemo({ props, parts, log, setProp }: DemoProps) {
  const given = props as unknown as Partial<ResizeHandleProps>;
  const share = typeof given.value === "number" ? given.value : 0.5;
  const words = (value: number) => `${Math.round(value * 100)}% and ${Math.round((1 - value) * 100)}%`;
  const move = (value: number) => {
    setProp("value", value);
    setProp("valueText", words(value));
  };
  return (
    <div className="app-demo-split" style={{ gridTemplateColumns: `minmax(0, ${share}fr) minmax(0, ${1 - share}fr)` }}>
      <div className="app-demo-pane">
        <strong>Map</strong>
        <p className="hint">Drag the line at this pane's right edge, or tab to it and use the arrow keys, Home and End.</p>
        <ResizeHandle
          edge="right"
          label="Resize the map and the list"
          {...given}
          value={given.value}
          // One unit is the whole width of the two panes, so a share moves with the pointer.
          unitPixels={(handle) => handle.closest(".app-demo-split")?.getBoundingClientRect().width ?? 1}
          {...(on(parts, "startFrom", true) ? { startFrom: () => 0.5 } : {})}
          {...(on(parts, "onReset", true) ? {
                onReset: () => {
                  move(0.5);
                  log("onReset");
                },
              } : {})}
          onChange={move}
          onChangeEnd={(value, end) => log("onChangeEnd", { value: Math.round(value * 1000) / 1000, ...end })}
        />
      </div>
      <div className="app-demo-pane">
        <strong>List</strong>
        <p className="hint">{words(share)}</p>
      </div>
    </div>
  );
}

/** What the dev tools wrap in their demo: a small surface built from messages, with buttons that send more, one of them wrong. */
function TracedSurface({ source }: { source: ActiveSource }) {
  const table = firstTable(source);
  const { surfaces, apply, reset } = useSurfaces(analyticsCatalog);
  const draw = () => {
    reset();
    apply([
      { version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id } },
      {
        version: A2UI_VERSION,
        updateComponents: {
          surfaceId: "main",
          components: [
            { id: "root", component: "Column", children: ["title", "rows"] },
            { id: "title", component: "Text", text: `Rows of ${table}`, variant: "h3" },
            { id: "rows", component: "DataGrid", sourceId: source.sourceId, sql: `SELECT * FROM ${table}`, height: 220 },
          ],
        },
      },
    ]);
  };
  return (
    <div className="app-demo-stack">
      <div className="app-demo-row">
        <button type="button" className="sf-button" data-variant="primary" onClick={draw}>
          Draw a surface
        </button>
        <button type="button" className="sf-button" disabled={!surfaces.main} onClick={() => apply({ version: A2UI_VERSION, updateComponents: { surfaceId: "main", components: [{ id: "title", component: "Text", text: `Rows of ${table}, sent again at ${new Date().toLocaleTimeString()}`, variant: "h3" }] } })}>
          Send a change
        </button>
        <button type="button" className="sf-button" disabled={!surfaces.main} onClick={() => apply({ version: A2UI_VERSION, updateComponents: { surfaceId: "main", components: [{ id: "title", component: "Stat", label: 4 } as never] } })}>
          Send a component the catalog refuses
        </button>
      </div>
      {surfaces.main ? <SurfaceView surface={surfaces.main} catalog={analyticsCatalog} renderers={lazyAnalyticsRenderers} /> : <p className="hint">Nothing drawn yet. Draw a surface, then open the dev tools below and step back through what was sent.</p>}
    </div>
  );
}

function DevToolsDemo({ props, parts, source, log }: DemoProps) {
  const recorder = useMemo(() => createRecorder(), []);
  return (
    <SurfacesDevTools {...props} recorder={on(parts, "recorder", recorder)} catalog={on(parts, "catalog", analyticsCatalog)} onOpenChange={(open) => log("onOpenChange", open)}>
      <DataSourceProvider dataSource={source.dataSource}>
        <TracedSurface source={source} />
      </DataSourceProvider>
    </SurfacesDevTools>
  );
}

const WIDTHS = [
  { value: "Fit", label: "Fit to the window" },
  { value: "Phone", label: "Phone" },
  { value: "Tablet", label: "Tablet" },
  { value: "Desktop", label: "Desktop" },
];
const ZOOMS = ["50%", "75%", "100%", "125%"];
const DATA_STATES = [
  { value: "Real data", label: "Real" },
  { value: "Empty", label: "Empty" },
  { value: "Loading", label: "Loading" },
];

/** A toolbar's View button: three settings behind one button, its summary kept up to date as a host would. */
function PopoverDemo({ props, log, setProp }: DemoProps) {
  const given = props as unknown as Partial<PopoverProps>;
  const [width, setWidth] = useState("Fit");
  const [zoom, setZoom] = useState("100%");
  const [data, setData] = useState("Real data");
  const choose = (next: { width?: string; zoom?: string; data?: string }) => {
    const all = { width, zoom, data, ...next };
    setWidth(all.width);
    setZoom(all.zoom);
    setData(all.data);
    setProp("summary", `${all.width} · ${all.zoom} · ${all.data}`);
  };
  const held = typeof given.open === "boolean";
  return (
    <div className="app-demo-row">
      <Popover
        label={typeof given.label === "string" && given.label ? given.label : "View"}
        summary={typeof given.summary === "string" ? given.summary : undefined}
        align={given.align}
        disabled={given.disabled}
        defaultOpen={given.defaultOpen}
        open={held ? given.open : undefined}
        onOpenChange={(open) => {
          if (held) setProp("open", open);
          log("onOpenChange", open);
        }}
      >
        <label className="sf-form-field">
          <span className="sf-form-label">Width</span>
          <select className="sf-input" value={width} onChange={(event) => choose({ width: event.target.value })}>
            {WIDTHS.map((w) => (
              <option key={w.value} value={w.value}>
                {w.label}
              </option>
            ))}
          </select>
        </label>
        <label className="sf-form-field">
          <span className="sf-form-label">Zoom</span>
          <select className="sf-input" value={zoom} onChange={(event) => choose({ zoom: event.target.value })}>
            {ZOOMS.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <SegmentedControl label="Data" fit="fill" options={DATA_STATES} value={data} onChange={(value) => choose({ data: value })} />
      </Popover>
    </div>
  );
}

/** The component, drawn live with the parts switched on. */
export function AppDemo({ name, ...demo }: DemoProps & { name: string }): ReactNode {
  const { props, parts, source, log, setProp } = demo;
  switch (name) {
    case "AnalyticsChat":
      return <AnalyticsChatDemo {...demo} />;
    case "SurfacesDevTools":
      return <DevToolsDemo {...demo} />;
    case "Chat":
      return <ChatDemo {...demo} />;
    case "PageStudio":
      return <PageStudioDemo {...demo} />;
    case "DeckEditor":
      return <DeckEditorDemo {...demo} />;
    case "ReportEditor":
      return <ReportEditorDemo {...demo} />;
    case "CanvasEditor":
      return <CanvasEditorDemo {...demo} />;
    case "MiniChat":
      return <MiniChatDemo {...demo} />;
    case "CodeEditor":
      return (
        <CodeEditor
          {...(props as unknown as CodeEditorProps)}
          onChange={(next) => setProp("value", next)}
          onRun={(code) => log("onRun", `${code.length} characters`)}
          format={on(parts, "format", (code: string) => code.split("\n").map((line) => line.trimEnd()).join("\n"))}
          assist={on(parts, "assist", demoEditorAssist)}
          schema={on(parts, "schema", demoEditorSchema())}
        />
      );
    case "ThemePicker":
      return <ThemePicker {...props} presets={on(parts, "presets", presets.filter((p) => ["Aurora", "Ink", "Berry"].includes(p.name)))} />;
    case "ConnectionBuilder":
      return (
        <ConnectionBuilder
          value={props.value as ConnectionDraft}
          onChange={(next) => {
            setProp("value", next);
            log("onChange", { storage: next.storage, scope: next.scope, tables: next.tables.length });
          }}
        />
      );
    case "ModelLineage":
      return (
        <ModelLineage
          {...props}
          model={lineageModel}
          pipelines={on(parts, "pipelines", lineagePipelines)}
          onOpenDataset={(pipelineId, dataset) => log("onOpenDataset", { pipelineId, dataset })}
          onUseDataset={(standing) => log("onUseDataset", standing.dataset)}
        />
      );
    case "ChecksPanel":
      return <ChecksPanel checks={(props.checks as never) ?? []} onOpenFailing={(check) => log("onOpenFailing", check.name)} />;
    case "ObjectInfo":
      return <ObjectInfo sourceId={source.sourceId} table={firstTable(source)} {...props} onClose={() => log("onClose")} />;
    case "CertificationBadge":
      return (
        <p>
          orders <CertificationBadge certification={props.certification ? create(CertificationSchema, props.certification as never) : undefined} />
        </p>
      );
    case "ItemControls":
      return <ItemControlsDemo {...demo} />;
    case "ResizeHandle":
      return <ResizeHandleDemo {...demo} />;
    case "Tabs": {
      const given = props as unknown as Partial<TabsProps>;
      const tabs = Array.isArray(given.tabs) ? given.tabs.filter((tab) => tab && typeof tab.id === "string" && typeof tab.label === "string") : [];
      return (
        // Remounted when the tabs or the form asked for change, since the form is decided when first drawn.
        <Tabs key={`${given.overflow}:${given.menuFrom}:${tabs.length}`} label={given.label} overflow={given.overflow} menuFrom={given.menuFrom} tabs={tabs} defaultValue={given.defaultValue} onChange={(id) => log("onChange", id)}>
          {(id) => <p className="sf-muted">The content of {tabs.find((tab) => tab.id === id)?.label ?? id}.</p>}
        </Tabs>
      );
    }
    case "SegmentedControl": {
      const given = props as unknown as Partial<SegmentedControlProps>;
      const options = Array.isArray(given.options) ? given.options.filter((o) => o && typeof o.value === "string" && typeof o.label === "string") : [];
      return (
        <SegmentedControl
          label={given.label ?? "Choose"}
          fit={given.fit}
          options={options}
          value={given.value ?? ""}
          onChange={(value) => {
            demo.setProp("value", value);
            log("onChange", value);
          }}
        />
      );
    }
    case "DataTable":
      return <DataTableDemo {...demo} />;
    case "SelectionBar":
      return <SelectionBarDemo {...demo} />;
    case "Pagination": {
      const given = props as unknown as Partial<PaginationProps>;
      return (
        <Pagination
          {...given}
          offset={typeof given.offset === "number" ? given.offset : 0}
          pageSize={typeof given.pageSize === "number" ? given.pageSize : 50}
          total={typeof given.total === "number" ? given.total : 0}
          onChange={(offset) => {
            setProp("offset", offset);
            log("onChange", offset);
          }}
        />
      );
    }
    case "ConfirmDialog":
      return <ConfirmDialogDemo {...demo} />;
    case "Loading": {
      const given = props as unknown as Partial<LoadingProps>;
      return <Loading {...given} label={given.label ?? "Loading…"} picture={on(parts, "picture", <MovingMark motion="stack" size={given.size === "page" ? 132 : 32} />)} />;
    }
    case "ChartLoader":
      return <ChartLoader {...(props as unknown as ChartLoaderProps)} />;
    case "DraftCard":
      return <DraftCard {...(props as unknown as DraftCardProps)} />;
    case "WorkingLine": {
      const given = props as unknown as Partial<WorkingLineProps>;
      return <WorkingLine {...given} label={given.label ?? "Working…"} />;
    }
    case "ErrorPage": {
      const given = props as unknown as Partial<ErrorPageProps>;
      return <ErrorPage {...given} title={given.title ?? "Something went wrong"} message={given.message ?? ""} actions={Array.isArray(given.actions) ? given.actions : []} picture={on(parts, "picture", <MovingMark motion="spin" once />)} onAction={(id) => log("onAction", id)} />;
    }
    case "MovingMark": {
      const given = props as unknown as Partial<MovingMarkProps>;
      return <MovingMark {...given} motion={given.motion ?? "spin"} />;
    }
    case "StatusBadge": {
      const given = props as unknown as Partial<StatusBadgeProps>;
      return (
        <p>
          Ben Brook <StatusBadge {...given} label={given.label ?? "Status"} />
        </p>
      );
    }
    case "Combobox":
      return <ComboboxDemo {...demo} />;
    case "Popover":
      return <PopoverDemo {...demo} />;
    case "NavBar":
      return (
        <div className="app-demo-navbar">
          <NavBar
            {...(props as unknown as NavBarProps)}
            brand={on(parts, "brand", <strong>Acme</strong>)}
            actions={on(parts, "actions", <span className="hint">Signed in</span>)}
            onSelect={(id) => {
              setProp("current", id);
              log("onSelect", id);
            }}
          />
        </div>
      );
    case "Button": {
      const given = props as unknown as Partial<ButtonProps> & { children?: string };
      return (
        <Button {...(given as ButtonProps)} icon={on(parts, "icon", <PlusIcon />)} label={given.label ?? (given.iconOnly ? "Add" : undefined)} onClick={() => log("onClick")}>
          {given.children ?? "Save changes"}
        </Button>
      );
    }
    case "Dialog": {
      const given = props as unknown as Partial<DialogProps>;
      return (
        <div>
          <Button onClick={() => setProp("open", true)}>{given.title ?? "Open"}…</Button>
          <Dialog
            {...given}
            open={given.open === true}
            title={given.title ?? "Dialog"}
            onClose={() => {
              setProp("open", false);
              log("onClose");
            }}
            actions={on(
              parts,
              "actions",
              <>
                <Button onClick={() => setProp("open", false)}>Cancel</Button>
                <Button variant="primary" onClick={() => setProp("open", false)}>
                  Add
                </Button>
              </>,
            )}
          >
            {on(parts, "children", <DialogFormDemo />)}
          </Dialog>
        </div>
      );
    }
    case "TextField": {
      const given = props as unknown as Partial<TextFieldProps>;
      return (
        <TextField
          {...given}
          label={given.label ?? "Label"}
          value={given.value ?? ""}
          onChange={(value) => {
            setProp("value", value);
            log("onChange", value);
          }}
        />
      );
    }
    case "Select": {
      const given = props as unknown as Partial<SelectProps>;
      return (
        <Select
          {...given}
          label={given.label ?? "Label"}
          value={given.value ?? ""}
          options={Array.isArray(given.options) ? given.options : []}
          onChange={(value) => {
            setProp("value", value);
            log("onChange", value);
          }}
        />
      );
    }
    case "Checkbox": {
      const given = props as unknown as Partial<CheckboxProps>;
      return (
        <Checkbox
          {...given}
          label={given.label ?? "Label"}
          checked={given.checked === true}
          onChange={(checked) => {
            setProp("checked", checked);
            log("onChange", checked);
          }}
        />
      );
    }
    case "Switch": {
      const given = props as unknown as Partial<SwitchProps>;
      return (
        <div style={{ maxWidth: "28rem" }}>
          <Switch
            {...given}
            label={given.label ?? "Label"}
            checked={given.checked === true}
            onChange={(checked) => {
              setProp("checked", checked);
              log("onChange", checked);
            }}
          />
        </div>
      );
    }
    case "MenuButton":
      return <MenuButtonDemo {...demo} />;
    case "Notice": {
      const given = props as unknown as Partial<NoticeProps>;
      return (
        <Notice {...given} actions={on(parts, "actions", <Button size="sm" onClick={() => log("Wake it")}>Wake it</Button>)} onDismiss={() => log("onDismiss")}>
          {on(parts, "children", "Your assistant answers again once it wakes.")}
        </Notice>
      );
    }
    case "Tooltip": {
      const given = props as unknown as Partial<TooltipProps>;
      return (
        <Tooltip {...given} text={given.text ?? "More about this"}>
          <Button>Copy link</Button>
        </Tooltip>
      );
    }
    case "ChoiceCards": {
      const given = props as unknown as Partial<ChoiceCardsProps>;
      return (
        <ChoiceCards
          {...given}
          label={given.label ?? "Choose"}
          options={Array.isArray(given.options) ? given.options : []}
          value={given.value ?? ""}
          onChange={(value) => {
            setProp("value", value);
            log("onChange", value);
          }}
        />
      );
    }
    case "ChipGroup":
      return <ChipGroupDemo {...demo} />;
    case "PermissionPrompt": {
      const given = props as unknown as Partial<PermissionPromptProps>;
      return (
        <div style={{ maxWidth: "28rem" }}>
          <PermissionPrompt {...given} title={given.title ?? "Go ahead?"} onAllow={() => log("onAllow")} onDeny={() => log("onDeny")}>
            {on(parts, "children", <DiffView label="shopping.txt" lines={[{ kind: "removed", text: "white bread" }, { kind: "added", text: "brown bread" }]} />)}
          </PermissionPrompt>
        </div>
      );
    }
    case "ToastProvider":
      return (
        <ToastProvider {...(props as unknown as Partial<ToastProviderProps>)}>
          <ToastDemo log={log} />
        </ToastProvider>
      );
    case "DiffView": {
      const given = props as unknown as Partial<DiffViewProps>;
      return <DiffView {...given} label={given.label ?? "Change"} lines={Array.isArray(given.lines) ? given.lines : []} />;
    }
    case "Breadcrumbs": {
      const given = props as unknown as Partial<BreadcrumbsProps>;
      return (
        <Breadcrumbs
          {...given}
          items={Array.isArray(given.items) ? given.items : []}
          onNavigate={(item, event) => {
            event.preventDefault();
            log("onNavigate", item.id);
          }}
          onPick={(item, option) => {
            log("onPick", { level: item.id, value: option.value });
            setProp("items", (given.items ?? []).map((one) => (one.id === item.id ? { ...one, label: option.label, value: option.value } : one)));
          }}
        />
      );
    }
    case "Accordion":
      return (
        <div style={{ maxWidth: "36rem" }}>
          <Accordion {...(props as unknown as Partial<AccordionProps>)} onOpenChange={(open) => log("onOpenChange", open)}>
            <AccordionItem id="source" title="Source" summary="Warehouse · sales.orders">
              <p>Reads the orders table from the warehouse, one row for each order line.</p>
            </AccordionItem>
            <AccordionItem id="schedule" title="Schedule" summary="Every day at 02:00">
              <p>Runs every night after the billing export lands. A run that fails is tried again once, an hour later.</p>
            </AccordionItem>
            <AccordionItem id="alerts" title="Alerts" summary="2 people">
              <p>Ada Lovelace and Bo Diaz are told when a run fails or the data is late.</p>
            </AccordionItem>
            <AccordionItem id="retention" title="Retention" disabled>
              <p>Set by the workspace.</p>
            </AccordionItem>
          </Accordion>
        </div>
      );
    case "Avatar": {
      const given = props as unknown as Partial<AvatarProps>;
      return (
        <div style={{ display: "grid", gap: "var(--sf-space-4)", justifyItems: "start" }}>
          <Avatar {...given} name={given.name ?? "Ada Lovelace"} />
          <AvatarGroup label="Owners" size={given.size} people={["Ada Lovelace", "Bo Diaz", "Cy Okafor", "Di Marsh", "Eli Novak", "Fay Wong"].map((person) => ({ name: person }))} />
        </div>
      );
    }
    case "DataProfile":
      return <DataProfile {...(props as unknown as DataProfileProps)} sourceId="memory" dataSource={demoData} onPickValue={(column, value) => log("onPickValue", { column, value })} />;
    case "SmallMultiples":
      return <SmallMultiples {...(props as unknown as SmallMultiplesProps)} sourceId="memory" dataSource={demoData} onPointClick={(point) => log("onPointClick", point)} />;
    case "GeoMap":
      return <GeoMapDemo {...demo} />;
    case "DateRangePicker":
      return <DateRangeDemo {...demo} />;
    case "ExportButton":
      return <ExportButton {...(props as unknown as ExportButtonProps)} sourceId="memory" dataSource={demoData} onExported={(result) => log("onExported", result)} />;
    case "TreeTable":
      return <TreeTableDemo {...demo} />;
    case "BoxPlot":
      return <BoxPlot {...(props as unknown as BoxPlotProps)} sourceId="memory" dataSource={demoData} />;
    case "CorrelationMatrix":
      return <CorrelationMatrix {...(props as unknown as CorrelationMatrixProps)} sourceId="memory" dataSource={demoData} onPickPair={(a, b, r) => log("onPickPair", { a, b, r: Math.round(r * 100) / 100 })} />;
    case "TableCompare":
      return <TableCompare {...(props as unknown as TableCompareProps)} sourceId="memory" dataSource={demoData} />;
    case "DataFreshness": {
      const given = props as unknown as Partial<DataFreshnessProps>;
      return <DataFreshness {...given} now={new Date("2026-12-12T14:00:00Z")} source={on(parts, "source", "Nightly load from billing")} />;
    }
    case "QueryHistory": {
      const given = props as unknown as Partial<QueryHistoryProps>;
      const runs = Array.isArray(given.runs) ? given.runs : [];
      return (
        <div style={{ maxWidth: "44rem" }}>
          <QueryHistory
            {...given}
            runs={runs}
            now={new Date("2026-12-12T14:00:00Z")}
            onOpen={(run) => log("onOpen", run.id)}
            onRunAgain={(run) => log("onRunAgain", run.id)}
            onSave={(run, saved) => {
              log("onSave", { id: run.id, saved });
              setProp("runs", runs.map((one) => (one.id === run.id ? { ...one, saved } : one)));
            }}
            onRemove={(run) => {
              log("onRemove", run.id);
              setProp("runs", runs.filter((one) => one.id !== run.id));
            }}
          />
        </div>
      );
    }
    case "QueryParameters": {
      const given = props as unknown as Partial<QueryParametersProps>;
      return (
        <div style={{ maxWidth: "44rem" }}>
          <QueryParameters {...given} sql={given.sql ?? ""} values={given.values ?? {}} onChange={(values) => setProp("values", values)} onRun={(bound) => log("onRun", bound)} />
        </div>
      );
    }
    default:
      return <p className="hint">No demo for {name}.</p>;
  }
}

/** A number that is always the same for a name, so the demo's map does not change between visits. */
const steady = (name: string, scale: number) => {
  let seed = 7;
  for (const letter of name) seed = (seed * 31 + letter.charCodeAt(0)) % 9973;
  return Math.round((0.15 + (seed % 1000) / 1000) * scale);
};

interface DemoMaps {
  maps: Record<string, NamedMap>;
  data: ReturnType<typeof memoryDataSource>;
}
let demoMaps: Promise<DemoMaps> | undefined;

/** The playground's real shapes (`maps.tsx`) with numbers made up for every one of them, the same on every visit. */
function loadDemoMaps(): Promise<DemoMaps> {
  demoMaps ??= loadMaps().then((maps) => {
    const names = (shapes: MapShapes) => shapes.features.map((feature) => String(feature.properties?.name ?? "")).filter(Boolean);
    // Two rows a place, so the engine has something to add up.
    const rows = (key: string, all: string[], scale: number) => all.flatMap((name) => ["Store", "Web"].map((channel) => ({ [key]: name, channel, sales: steady(name + channel, scale), orders: steady(channel + name, scale / 40) })));
    return {
      maps,
      // A few countries are left out, as real data leaves some out; the map says how many shapes have no value.
      data: memoryDataSource({ tables: { state_sales: rows("state", names(maps["us-states"]!.shapes), 90_000), country_sales: rows("country", names(maps.world!.shapes).filter((_, i) => i % 9 !== 4), 400_000) } }),
    };
  });
  return demoMaps;
}

/** The map over the shapes its `region` asks for: `state` or `country`. */
function GeoMapDemo({ props, log }: DemoProps) {
  const [loaded, setLoaded] = useState<DemoMaps | undefined>();
  const [failed, setFailed] = useState("");
  const [world, setWorld] = useState<boolean | undefined>();
  useEffect(() => {
    let live = true;
    loadDemoMaps().then(
      (maps) => live && setLoaded(maps),
      (error: unknown) => live && setFailed(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      live = false;
    };
  }, []);
  const given = props as unknown as GeoMapProps;
  if (failed) return <p role="alert">The demo's map shapes could not be loaded: {failed}</p>;
  if (!loaded) return <p role="status">Loading the map shapes…</p>;
  // Both maps are a press away, so the world is seen without editing the props.
  const which = world ?? given.region === "country" ? "world" : "us-states";
  const map = loaded.maps[which]!;
  return (
    <div style={{ display: "grid", gap: "var(--sf-space-3)" }}>
      <SegmentedControl label="Map" value={which} onChange={(next) => setWorld(next === "world")} options={[{ value: "us-states", label: "US states" }, { value: "world", label: "World" }]} />
      <GeoMap
        {...given}
        {...(which === "world" ? { sql: "SELECT * FROM country_sales", region: "country" } : { sql: "SELECT * FROM state_sales", region: "state" })}
        sourceId="memory"
        dataSource={loaded.data}
        shapes={map.shapes}
        projected={map.projected}
        onRegionClick={(place) => log("onRegionClick", place)}
      />
    </div>
  );
}

/** The picker with a chart that follows it, so the range is seen to do something. */
function DateRangeDemo({ props, log, setProp }: DemoProps) {
  const given = props as unknown as Partial<DateRangePickerProps>;
  return (
    <div style={{ display: "grid", gap: "var(--sf-space-4)" }}>
      <div>
        <DateRangePicker
          {...given}
          label={given.label ?? "Order date"}
          value={given.value}
          onChange={(value) => {
            setProp("value", value);
            log("onChange", value ?? "all time");
          }}
        />
      </div>
      <Chart dataSource={demoData} sourceId="memory" sql="SELECT * FROM orders" type="bar" x="ordered_at" xGrain="week" y={[{ column: "amount", aggregate: "sum", label: "Sales" }]} yFormat="currency" height={220} advice={false} filters={filtersFromSpec(dateRangeFilters("ordered_at", given.value))} emptyMessage="No orders in this range." />
    </div>
  );
}

/** The rows a host would fetch when "Hosting" is opened, after a moment, as a server would answer. */
function TreeTableDemo({ props, parts, log }: DemoProps) {
  const given = props as unknown as Partial<TreeTableProps>;
  const [fetched, setFetched] = useState<Record<string, TreeRow[]>>({});
  const withFetched = (rows: TreeRow[]): TreeRow[] => rows.map((row) => ({ ...row, children: fetched[row.id] ?? (row.children ? withFetched(row.children) : undefined) }));
  const rows = Array.isArray(given.rows) ? withFetched(given.rows as TreeRow[]) : [];
  return (
    <TreeTable
      label={given.label ?? "Rows"}
      columns={Array.isArray(given.columns) ? given.columns : []}
      rows={rows}
      defaultExpanded={given.defaultExpanded}
      expanded={given.expanded}
      height={given.height}
      rowHeight={given.rowHeight}
      empty={on(parts, "empty", "No accounts yet.")}
      onExpandedChange={(expanded) => log("onExpandedChange", expanded)}
      onRowClick={(row) => log("onRowClick", row.id)}
      onLoadChildren={(row) => {
        log("onLoadChildren", row.id);
        return new Promise<void>((resolve) =>
          setTimeout(() => {
            setFetched((all) => ({
              ...all,
              [row.id]:
                row.id === "products"
                  ? // Enough rows to show that only those in view are drawn.
                    Array.from({ length: 5000 }, (_, i) => ({ id: `sku-${i}`, cells: { name: `SKU ${String(i + 1).padStart(4, "0")}`, actual: `$${(120 + ((i * 37) % 400)).toLocaleString("en-US")}`, budget: `$${(110 + ((i * 53) % 400)).toLocaleString("en-US")}` } }))
                  : [
                      { id: `${row.id}-compute`, cells: { name: "Compute", actual: "$150,000", budget: "$160,000" } },
                      { id: `${row.id}-storage`, cells: { name: "Storage", actual: "$90,000", budget: "$100,000" } },
                    ],
            }));
            resolve();
          }, 700),
        );
      }}
    />
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M8 3v10M3 8h10" />
    </svg>
  );
}

function DialogFormDemo() {
  const [name, setName] = useState("");
  const [awake, setAwake] = useState(true);
  return (
    <div style={{ display: "grid", gap: "var(--sf-space-3)" }}>
      <TextField label="Name" value={name} onChange={setName} placeholder="Ana's phone" />
      <Switch label="Send notifications" description="When your assistant finishes something." checked={awake} onChange={setAwake} />
    </div>
  );
}

function MenuButtonDemo({ props, parts, log }: DemoProps) {
  const given = props as unknown as Partial<MenuButtonProps>;
  const [sort, setSort] = useState("newest");
  const [shown, setShown] = useState(["names"]);
  const sorts = [
    { id: "newest", label: "Newest first" },
    { id: "name", label: "Name" },
  ];
  return (
    <MenuButton {...given} label={given.label ?? "Menu"} summary={given.summary === undefined ? undefined : sorts.find((s) => s.id === sort)?.label} icon={on(parts, "icon", <PlusIcon />)}>
      <MenuGroup label="Sort by">
        {sorts.map((s) => (
          <MenuOption
            key={s.id}
            role="radio"
            checked={sort === s.id}
            onSelect={() => {
              setSort(s.id);
              log("onSelect", s.id);
            }}
          >
            {s.label}
          </MenuOption>
        ))}
      </MenuGroup>
      <MenuGroup label="Show">
        <MenuOption role="checkbox" keepOpen checked={shown.includes("names")} detail="Stays open: a check list" onSelect={() => setShown(shown.includes("names") ? [] : ["names"])}>
          Names
        </MenuOption>
        <MenuOption danger onSelect={() => log("onSelect", "remove")}>
          Remove all
        </MenuOption>
      </MenuGroup>
    </MenuButton>
  );
}

function ChipGroupDemo({ props, log }: DemoProps) {
  const given = props as { label?: string; options?: ChipOption[]; multiple?: boolean; scroll?: boolean };
  const options = Array.isArray(given.options) ? given.options : [];
  const [one, setOne] = useState(options[0]?.value ?? "");
  const [many, setMany] = useState<string[]>([]);
  return given.multiple ? (
    <ChipGroup
      label={given.label ?? "Choose"}
      options={options}
      scroll={given.scroll}
      multiple
      value={many}
      onChange={(value) => {
        setMany(value);
        log("onChange", value);
      }}
    />
  ) : (
    <ChipGroup
      label={given.label ?? "Choose"}
      options={options}
      scroll={given.scroll}
      value={one}
      onChange={(value) => {
        setOne(value);
        log("onChange", value);
      }}
    />
  );
}

function ToastDemo({ log }: { log(prop: string, value?: unknown): void }) {
  const toast = useToast();
  return (
    <div className="app-demo-row">
      <Button onClick={() => toast("Copied")}>Copy</Button>
      <Button onClick={() => toast("Removed “Pizza night”", { action: { label: "Undo", onSelect: () => log("Undo") } })}>Remove</Button>
      <Button onClick={() => toast("Your computer did not answer.", { tone: "danger" })}>Fail</Button>
    </div>
  );
}
