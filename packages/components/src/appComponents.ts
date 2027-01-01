import type { CertificationBadge } from "./discovery/shared.js";
import type { ConnectionBuilderProps } from "./source/ConnectionBuilder.js";
import type { ItemControlsProps } from "./controls/ItemControls.js";
import type { ResizeHandleProps } from "./controls/ResizeHandle.js";
import type { SegmentedControlProps } from "./controls/SegmentedControl.js";
import type { TabsProps } from "./controls/Tabs.js";
import type { ComboboxProps } from "./controls/Combobox.js";
import type { ConfirmDialogProps } from "./controls/ConfirmDialog.js";
import type { PopoverProps } from "./controls/Popover.js";
import type { ButtonProps } from "./controls/Button.js";
import type { ChipGroupProps, ChoiceCardsProps } from "./controls/Choices.js";
import type { DialogProps } from "./controls/Dialog.js";
import type { CheckboxProps, SelectProps, SwitchProps, TextFieldProps } from "./controls/Fields.js";
import type { MenuButtonProps } from "./controls/Menu.js";
import type { NoticeProps } from "./controls/Notice.js";
import type { PermissionPromptProps } from "./controls/PermissionPrompt.js";
import type { ToastProviderProps } from "./controls/Toast.js";
import type { TooltipProps } from "./controls/Tooltip.js";
import type { DiffViewProps } from "./text/DiffView.js";
import type { MovingMarkProps } from "./brand/MovingMark.js";
import type { ErrorPageProps } from "./feedback/ErrorPage.js";
import type { DraftCardProps } from "./loading/DraftCard.js";
import type { ChartLoaderProps, LoadingProps, WorkingLineProps } from "./loading/Loading.js";
import type { StatusBadgeProps } from "./controls/StatusBadge.js";
import type { DataTableProps } from "./table/DataTable.js";
import type { PaginationProps } from "./table/Pagination.js";
import type { SelectionBarProps } from "./table/SelectionBar.js";
import type { ModelLineageProps } from "./explore/ModelLineage.js";
import type { ObjectInfoProps } from "./schema/ObjectInfo.js";
import type { ChecksPanelProps } from "./pipeline/Pipeline.js";
import type { ThemePickerProps } from "./theme/ThemePicker.js";
import type { CodeEditorProps } from "./editor/CodeEditor.js";
import { CODE_LANGUAGES } from "./editor/languageNames.js";
import type { NavBarProps } from "./workspace/NavBar.js";
import type { AccordionProps } from "./controls/Accordion.js";
import type { AvatarProps } from "./controls/Avatar.js";
import type { BreadcrumbsProps } from "./controls/Breadcrumbs.js";
import type { QueryHistoryProps } from "./history/QueryHistory.js";
import type { QueryParametersProps } from "./history/QueryParameters.js";
import type { BoxPlotProps } from "./profile/BoxPlot.js";
import type { CorrelationMatrixProps } from "./profile/Correlation.js";
import type { DataProfileProps } from "./profile/DataProfile.js";
import type { DataFreshnessProps } from "./profile/Freshness.js";
import type { TableCompareProps } from "./profile/TableCompare.js";
import type { SmallMultiplesProps } from "./chart/SmallMultiples.js";
import type { DateRangePickerProps } from "./controls/DateRangePicker.js";
import type { GeoMapProps } from "./map/GeoMap.js";
import type { ExportButtonProps } from "./result/ExportButton.js";
import type { TreeTableProps } from "./table/TreeTable.js";

/*
 * Components an app places itself, as opposed to the catalog's, which an
 * agent draws. Each is described once here, as data: what it is for, its
 * props that are plain data (as JSON Schema), the props that take code (a
 * backend, a store, a callback the host must write) and an example. The
 * playground draws a page for each from this, and `pnpm docs:gen` writes
 * docs/components. `describeAppComponent<Props>()` checks every prop named
 * here against the component's own props type, so neither can name a prop
 * the component does not have.
 *
 * Nothing here imports React or a component, so a script can read it.
 */

/** One prop that is plain data, as JSON Schema. */
export interface PropSchema {
  type?: "string" | "number" | "integer" | "boolean" | "object" | "array";
  description?: string;
  enum?: readonly unknown[];
  items?: PropSchema;
  properties?: Record<string, PropSchema>;
  required?: string[];
  minimum?: number;
  maximum?: number;
  default?: unknown;
}

/**
 * A prop that takes code the host writes: switched on or off on the component's page, where the playground fills it
 * with a working demo. `prop` may name one entry of an object prop (`replyActions.help`), switched on alone; its JSX
 * puts the entry into that prop (`replyActions={{ help }}`, or `{{ ...replyActions, help }}` with the whole prop on).
 */
export interface AppComponentPart {
  prop: string;
  label: string;
  description: string;
  /** Required by the component, so always on. */
  required?: boolean;
  /** On when the page opens. */
  on?: boolean;
}

export interface AppComponentDoc {
  name: string;
  /** The package it is imported from. */
  from: string;
  /** The heading it is listed under. "App components" when it has none. */
  group?: string;
  description: string;
  /** Its props that are plain data. */
  props: { type: "object"; properties: Record<string, PropSchema>; required?: string[] };
  parts: AppComponentPart[];
  /** Callbacks a host passes to hear what happens. */
  callbacks: { prop: string; description: string }[];
  /** Plain-data props to start from. */
  example: Record<string, unknown>;
}

type Keys<P> = Extract<keyof P, string>;

/** Checks a description against the component's props type `P`: every prop it names must be one of `P`'s. */
export function describeAppComponent<P>() {
  return (doc: {
    name: string;
    from: string;
    group?: string;
    description: string;
    props: { type: "object"; properties: Partial<Record<Keys<P>, PropSchema>>; required?: Keys<P>[] };
    parts: (AppComponentPart & { prop: Keys<P> | `${Keys<P>}.${string}` })[];
    callbacks: { prop: Keys<P>; description: string }[];
    example: Partial<Record<Keys<P>, unknown>>;
  }): AppComponentDoc => doc as AppComponentDoc;
}

const COMPONENTS = "@surfaces-ui/components";
const PRESET_HIDE = ["mode", "presets", "accent", "charts", "radius", "font", "density", "display", "dataFace", "chrome", "chartTone"] as const;

export const themePickerDoc = describeAppComponent<ThemePickerProps>()({
  name: "ThemePicker",
  from: COMPONENTS,
  description:
    "Lets a person choose how everything looks: a preset, light or dark, the accent, chart colours, corner radius, font and density. It changes the theme held by the `ThemeProvider` above it, which keeps the choice. Hide the controls a product does not want to offer.",
  props: {
    type: "object",
    properties: {
      hide: { type: "array", description: "Controls to leave out.", items: { type: "string", enum: PRESET_HIDE } },
    },
  },
  parts: [{ prop: "presets", label: "Your own presets", description: "Themes offered as one-click choices in place of the built-in presets." }],
  callbacks: [],
  example: { hide: [] },
});

export const connectionBuilderDoc = describeAppComponent<ConnectionBuilderProps>()({
  name: "ConnectionBuilder",
  from: COMPONENTS,
  description:
    "Sets up Parquet, Delta or Iceberg data on S3, GCS, Azure, https or disk, and writes the configuration for the server with the names of the environment variables to set. It holds the name of a secret, never a credential.",
  props: {
    type: "object",
    properties: {
      value: {
        type: "object",
        description: "The connection being set up.",
        properties: {
          sourceId: { type: "string", description: "The source's id." },
          storage: { type: "string", enum: ["s3", "gcs", "azure", "http", "local"], description: "Where the files are." },
          scope: { type: "string", description: "The bucket or prefix the connection covers, e.g. s3://acme-lake/sales." },
          credentials: { type: "string", enum: ["secret", "ambient", "public"], description: "A named secret, the machine's own role, or public data with none." },
          secret: { type: "string", description: "The name of the server-side secret, e.g. LAKE." },
          region: { type: "string" },
          endpoint: { type: "string", description: "For S3-compatible stores such as MinIO." },
        },
      },
    },
    required: ["value"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "Every change to the connection, as the whole draft. Required: the host holds the draft." }],
  example: { value: { sourceId: "lake", storage: "s3", scope: "s3://acme-lake/sales", credentials: "secret", secret: "LAKE", region: "eu-west-1", endpoint: "", tables: [{ name: "orders", format: "delta", path: "s3://acme-lake/sales/orders" }], catalogUri: "", catalogWarehouse: "" } },
});

export const modelLineageDoc = describeAppComponent<ModelLineageProps>()({
  name: "ModelLineage",
  from: COMPONENTS,
  description:
    "Where a semantic model's rows come from when a pipeline builds them: the dataset, when it was last built, the latest run's checks, whether its key was checked and what it reads. One line over an explorer or a report, or a panel. Display only: it queries nothing.",
  props: {
    type: "object",
    properties: {
      model: {
        type: "object",
        description: "A model whose rows are a pipeline's dataset (`dataset`); anything else draws nothing.",
        properties: {
          sourceId: { type: "string" },
          sql: { type: "string" },
          grain: { type: "string" },
          primaryKey: { type: "array", items: { type: "string" } },
          dataset: { type: "object", properties: { pipelineId: { type: "string" }, dataset: { type: "string" } } },
        },
      },
      compact: { type: "boolean", description: "One line, for above an explorer or a report." },
    },
    required: ["model"],
  },
  parts: [{ prop: "pipelines", label: "Pipelines backend", description: "Where the dataset's definition and runs come from. Without it (or a PipelinesProvider) only the dataset's name is shown.", on: true }],
  callbacks: [
    { prop: "onUseDataset", description: "Offered when the model's grain or key differs from the dataset's." },
    { prop: "onOpenDataset", description: "Opens the dataset in the host's pipeline view." },
  ],
  example: { compact: false },
});

export const checksPanelDoc = describeAppComponent<ChecksPanelProps>()({
  name: "ChecksPanel",
  from: COMPONENTS,
  description: "A dataset's checks (unique, not null, relationships, accepted values, row count) with their latest results, failures first. Display only: the counts come from the engine.",
  props: {
    type: "object",
    properties: {
      checks: {
        type: "array",
        description: "Each check with its latest outcome.",
        items: { type: "object", properties: { name: { type: "string" }, description: { type: "string", description: "The check in words." }, severity: { type: "string", enum: ["fail", "warn"] }, failedRecords: { type: "integer", description: "Rows that break it; absent when not run since it was added." }, summary: { type: "string" } }, required: ["name", "description", "severity"] },
      },
    },
    required: ["checks"],
  },
  parts: [],
  callbacks: [{ prop: "onOpenFailing", description: "Look at what breaks a check. Nothing runs unless the host runs it." }],
  example: {
    checks: [
      { name: "order_id_unique", description: "order_id never repeats", severity: "fail", failedRecords: 0, fromKey: true },
      { name: "status_values", description: "status is one of placed, shipped, returned", severity: "warn", failedRecords: 12, summary: "12 rows have another status." },
    ],
  },
});

export const objectInfoDoc = describeAppComponent<ObjectInfoProps>()({
  name: "ObjectInfo",
  from: COMPONENTS,
  description: "What the backend knows about a database, schema or table: its kind, format, size, columns and keys. Names only, never values.",
  props: {
    type: "object",
    properties: {
      sourceId: { type: "string", description: "The source to ask." },
      catalog: { type: "string", description: "A catalog (database)." },
      schema: { type: "string" },
      table: { type: "string", description: "With a table, it describes the table; without, the schema or catalog." },
    },
    required: ["sourceId"],
  },
  parts: [{ prop: "dataSource", label: "Its own data source", description: "Left out, the one from `DataSourceProvider`." }],
  callbacks: [{ prop: "onClose", description: "Shows a close button." }],
  example: {},
});

export const certificationBadgeDoc = describeAppComponent<Parameters<typeof CertificationBadge>[0]>()({
  name: "CertificationBadge",
  from: COMPONENTS,
  description: "Marks certified or deprecated data wherever an object is shown, with a symbol and words as well as colour. Who certified it, when and why show on hover and focus.",
  props: {
    type: "object",
    properties: {
      certification: {
        type: "object",
        description: "The verdict a person recorded with `setCertification`; none draws nothing.",
        properties: {
          status: { type: "integer", enum: [1, 2], description: "1 certified, 2 deprecated." },
          setBy: { type: "string" },
          setAt: { type: "string" },
          note: { type: "string" },
        },
      },
    },
  },
  parts: [],
  callbacks: [],
  example: { certification: { status: 1, setBy: "Ada Lovelace", setAt: "2026-11-01T10:00:00Z", note: "Reconciled with finance." } },
});

export const itemControlsDoc = describeAppComponent<ItemControlsProps>()({
  name: "ItemControls",
  from: COMPONENTS,
  description:
    "The controls of one item (a tile, a framed component) as a row of icons: quiet until the item is pointed at or focused, each named at once in a tooltip, one tab stop with arrows between them. Build the shared actions with `standardControls(name, actions)` so their order, wording and icons are the same everywhere.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'Names the group: "Refund rate by category controls".' },
      show: { type: "string", enum: ["hover", "always"], description: "Shown on hover and focus (and always on touch), or always." },
      quietable: { type: "boolean", description: "Whether an outer layer of controls can hide these." },
    },
    required: ["label"],
  },
  parts: [{ prop: "controls", label: "Controls", description: "The actions, from `standardControls`. On the page: change, wider, narrower, earlier, later, duplicate and remove.", required: true }],
  callbacks: [],
  example: { label: "Revenue by month controls", show: "always" },
});

export const navBarDoc = describeAppComponent<NavBarProps>()({
  name: "NavBar",
  from: COMPONENTS,
  description:
    "Navigation across the top of a site, after Apple's: the sections on a glass bar that stays at the top, and beneath it the current section's name and its pages. Content scrolls under both and an edge appears once it does. On a narrow screen the sections fold into a menu that covers the screen as a dialog. It takes the same groups as `SideNav`, so a site can move between the two.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What the navigation is for, for assistive technology: "Surfaces UI".' },
      groups: {
        type: "array",
        description: "The sections, each with its pages. A section goes to its first page.",
        items: {
          type: "object",
          properties: {
            label: { type: "string", description: "The section's name in the bar." },
            items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, label: { type: "string" }, href: { type: "string" } }, required: ["id", "label"] } },
          },
          required: ["items"],
        },
      },
      current: { type: "string", description: "The id of the page being shown." },
    },
    required: ["label", "groups"],
  },
  parts: [
    { prop: "brand", label: "Brand", description: "A name or mark at the bar's start.", on: true },
    { prop: "actions", label: "Actions", description: "A status or a picker at the bar's end; it moves into the menu on a narrow screen." },
  ],
  callbacks: [{ prop: "onSelect", description: "The id of the page a person chose." }],
  example: {
    label: "Acme analytics",
    current: "revenue",
    groups: [
      { label: "Reports", items: [{ id: "revenue", label: "Revenue" }, { id: "refunds", label: "Refunds" }, { id: "stores", label: "Stores" }] },
      { label: "Data", items: [{ id: "tables", label: "Tables" }, { id: "models", label: "Models" }] },
      { label: "Settings", items: [{ id: "people", label: "People" }] },
    ],
  },
});

export const resizeHandleDoc = describeAppComponent<ResizeHandleProps>()({
  name: "ResizeHandle",
  from: COMPONENTS,
  description:
    "A handle on the right or bottom edge of something, dragged to change its width or height: the same handle Arrange draws between a Grid's columns and under a component, for an app to place between two panes of its own. A focusable separator that says its value and bounds; dragged with pointer events, so a mouse, a pen and a finger all work; moved by the arrow keys (Shift for bigger steps), Home and End; put back by Enter or a double click. It holds no size of its own: the host keeps `value`, draws each change from `onChange` and keeps the size on `onChangeEnd`. Its parent must be positioned, since it sits on that parent's edge.",
  props: {
    type: "object",
    properties: {
      edge: { type: "string", enum: ["right", "bottom"], description: '"right" sizes a width, dragged left and right; "bottom" a height, dragged up and down.' },
      value: { type: "number", description: "The size it stands for, in any unit: pixels, a share, a percentage. Left out when no size is set yet." },
      min: { type: "number", description: "The least it can be." },
      max: { type: "number", description: "The most it can be." },
      snap: { type: "number", description: "Values land on multiples of this (10 rounds to ten pixels)." },
      step: { type: "number", description: "How far an arrow key moves it; Shift moves five steps. A twentieth of the range by default." },
      unitPixels: { type: "number", description: "How many pixels on screen one unit is: 1 for pixels, a pane's width for a share of it. A function of the handle is read when a drag starts." },
      label: { type: "string", description: 'What it resizes, for assistive technology: "Resize the map and the list".' },
      valueText: { type: "string", description: 'The value in words, when a number alone does not say it: "40% and 60%".' },
      always: { type: "boolean", description: "Shown all the time, rather than when its parent is pointed at or it has focus (it always shows on touch)." },
    },
    required: ["edge", "label"],
  },
  parts: [
    { prop: "onReset", label: "Reset", description: "Enter or a double click puts the size back. On the page: back to half and half.", on: true },
    { prop: "startFrom", label: "Start from what is drawn", description: "Where a drag starts when no `value` is set, such as the height drawn now." },
  ],
  callbacks: [
    { prop: "onChange", description: "Each new value while it is dragged, and after each key." },
    { prop: "onChangeEnd", description: "When a drag ends (committed, or cancelled by Escape back where it started) and after each key: where to keep the size." },
  ],
  example: { edge: "right", value: 0.5, min: 0.25, max: 0.75, step: 0.05, label: "Resize the map and the list", valueText: "50% and 50%" },
});

export const segmentedControlDoc = describeAppComponent<SegmentedControlProps>()({
  name: "SegmentedControl",
  from: COMPONENTS,
  description:
    "A few equal choices of which exactly one holds, as one bar: build or view, chart or table, light or dark. It is the bar `ReportBuilder` switches modes with. A radio group, so it is one tab stop and the arrow keys move the choice; the chosen segment is one thumb that slides between the options. It holds no choice of its own: the host keeps `value` and sets it from `onChange`. Use it to switch what is shown in place, for two to eight short options; for actions use buttons, and for many or long options a select.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What is being chosen, for assistive technology: "Mode", "Preview mode".' },
      options: {
        type: "array",
        description: "The choices, in order. They share the width equally.",
        items: {
          type: "object",
          properties: {
            value: { type: "string", description: "What `onChange` reports." },
            label: { type: "string", description: "The words on the segment." },
            disabled: { type: "boolean", description: "Greyed and still reachable, for a choice that makes no sense right now." },
          },
          required: ["value", "label"],
        },
      },
      value: { type: "string", description: "The chosen option's value." },
      fit: { type: "string", enum: ["content", "fill"], description: '"content" is as wide as its options need; "fill" takes its parent\'s width.' },
      name: { type: "string", description: "The radio group's name, when a form reads it. Made up otherwise." },
    },
    required: ["label", "options", "value"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "The value of the option a person chose." }],
  example: {
    label: "Preview mode",
    value: "page",
    fit: "content",
    options: [
      { value: "page", label: "As the page" },
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
    ],
  },
});

const PEOPLE_EXAMPLE = [
  { id: "u1", name: "Ana Admin", email: "ana@example.com", status: "On", owns: 4, signedIn: "Today" },
  { id: "u2", name: "Ben Brook", email: "ben@example.com", status: "Turned off", owns: 0, signedIn: "3 May" },
  { id: "u3", name: "Cleo Chen", email: "cleo@example.com", status: "On", owns: 12, signedIn: "Yesterday" },
  { id: "u4", name: "Dev Diaz", email: "dev@example.com", status: "On", owns: 1, signedIn: "Never" },
];

export const dataTableDoc = describeAppComponent<DataTableProps<Record<string, unknown>>>()({
  name: "DataTable",
  from: COMPONENTS,
  description:
    "The rows an app holds, as a table: people, invitations, jobs, keys. Headings ask the host to sort; check boxes say which rows are chosen (with `SelectionBar` for what to do with them); each row can carry its everyday actions as `ItemControls` and a menu on a right click. It sorts, filters and pages nothing itself: the host asks its own server and hands over one page, with `Pagination` beneath. Columns marked `medium` or `wide` give way as the table, not the window, narrows. For the rows of a query use `DataGrid`, which asks the engine.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What the rows are, for assistive technology: "People".' },
      columns: {
        type: "array",
        description: "The columns, in order. A column's `cell` function draws it; without one the row's value under `id` is shown as text.",
        items: {
          type: "object",
          properties: {
            id: { type: "string", description: "Tells columns apart, and names the sort the table reports." },
            label: { type: "string", description: "The heading." },
            sortable: { type: "boolean", description: "Whether a press on the heading asks the host to sort by it." },
            align: { type: "string", enum: ["start", "end"], description: '"end" for numbers.' },
            show: { type: "string", enum: ["always", "medium", "wide"], description: "From what width of the table the column is shown: always, 36rem, or 52rem." },
          },
          required: ["id", "label"],
        },
      },
      rows: { type: "array", description: "One page of rows, already sorted and filtered by the host, shown in the order given.", items: { type: "object" } },
      rowHeader: { type: "string", description: "The column that names each row, drawn as its header. Defaults to the first." },
      sort: {
        type: "object",
        description: "How the host has sorted the rows.",
        properties: { column: { type: "string" }, desc: { type: "boolean" } },
        required: ["column", "desc"],
      },
      allSelected: { type: "boolean", description: "Every row that matches is chosen, past this page too (see `SelectionBar`)." },
      controlsShow: { type: "string", enum: ["always", "hover"], description: "Whether a row's controls are always shown (the default) or on hover and focus." },
      loading: { type: "boolean", description: "The rows are being fetched." },
    },
    required: ["label", "columns", "rows"],
  },
  parts: [
    { prop: "rowKey", label: "Row key", description: "A function giving each row a value that tells it apart: an id.", required: true },
    { prop: "rowName", label: "Row name", description: 'A function giving the row\'s name, for its check box and controls: "Select Ana Admin". Defaults to the first column\'s text.' },
    { prop: "selected", label: "Selection", description: "The keys of the rows ticked, with `onSelectedChange`: adds a check box to each row and the heading.", on: true },
    { prop: "selectable", label: "Who can be chosen", description: "A function saying whether a row can be ticked: one that cannot shows no box." },
    { prop: "rowControls", label: "Row controls", description: "A function giving a row's everyday actions, drawn with `ItemControls`.", on: true },
    { prop: "rowMenu", label: "Row menu", description: "A function giving a row's menu, opened by a right click, a long press or the Menu key." },
    { prop: "rowState", label: "Row state", description: 'A function giving a word put on the row as `data-state` for the host\'s own styling: "off".' },
    { prop: "empty", label: "When empty", description: "What to show in place of rows when there are none." },
  ],
  callbacks: [
    { prop: "onSortChange", description: "The column and direction a person asked to sort by. Fetch the rows in that order and pass them back." },
    { prop: "onSelectedChange", description: "The keys now ticked." },
  ],
  example: {
    label: "People",
    rowHeader: "name",
    sort: { column: "name", desc: false },
    columns: [
      { id: "name", label: "Name", sortable: true },
      { id: "email", label: "Email", sortable: true, show: "medium" },
      { id: "status", label: "Status" },
      { id: "signedIn", label: "Last signed in", show: "wide" },
      { id: "owns", label: "Owns", sortable: true, align: "end", show: "wide" },
    ],
    rows: PEOPLE_EXAMPLE,
  },
});

export const selectionBarDoc = describeAppComponent<SelectionBarProps>()({
  name: "SelectionBar",
  from: COMPONENTS,
  description:
    "What to do with the rows a person chose in a `DataTable`: how many, the actions, and Clear. When the whole page is ticked and more rows match, it offers to take every row that matches, so an action can reach rows on pages never opened; the host then acts on its search and filters, not on a list of keys. An action that takes something away comes last, after a gap. It runs nothing itself: ask first for anything hard to undo with `useConfirm`, and report what happened, and whom it left alone, with `ActionReceipt`. Nothing is drawn with nothing chosen.",
  props: {
    type: "object",
    properties: {
      count: { type: "integer", minimum: 0, description: "How many rows are chosen: those ticked, or all that match when `allMatching`." },
      actions: {
        type: "array",
        description: "What can be done to them, in order; one with `danger` is moved last.",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            label: { type: "string", description: 'The button\'s words: "Turn off".' },
            danger: { type: "boolean", description: "For an action that takes something away." },
            disabled: { type: "boolean" },
            expanded: { type: "boolean", description: "For an action that opens a form below the bar: whether it is open." },
          },
          required: ["id", "label"],
        },
      },
      label: { type: "string", description: 'Names the bar for assistive technology. Defaults to "With the selected rows".' },
      pageSelected: { type: "boolean", description: "Every row on this page is ticked." },
      total: { type: "integer", minimum: 0, description: "How many rows match in all, across every page." },
      allMatching: { type: "boolean", description: "Every row that matches is chosen, not only those ticked." },
      busy: { type: "boolean", description: "An action is running: every button waits." },
    },
    required: ["count", "actions"],
  },
  parts: [{ prop: "children", label: "Form below", description: "Drawn under the actions: a form an action opened, such as who to hand the rows to." }],
  callbacks: [
    { prop: "onClear", description: "Untick everything." },
    { prop: "onAllMatchingChange", description: "True when a person chooses every row that matches; false to go back to this page. Without it nothing is offered past the page." },
  ],
  example: {
    count: 50,
    total: 126,
    pageSelected: true,
    actions: [
      { id: "turn-off", label: "Turn off", danger: true },
      { id: "turn-on", label: "Turn back on" },
      { id: "sign-out", label: "Sign out everywhere" },
    ],
  },
});

export const paginationDoc = describeAppComponent<PaginationProps>()({
  name: "Pagination",
  from: COMPONENTS,
  description:
    'Which rows are shown, "51–100 of 126", with Previous and Next, under a `DataTable` a host pages on its server. It holds no page of its own: the host keeps `offset` and fetches the page `onChange` asks for. Nothing is drawn when every row fits on one page.',
  props: {
    type: "object",
    properties: {
      offset: { type: "integer", minimum: 0, description: "Where this page starts, counting from 0." },
      pageSize: { type: "integer", minimum: 1, description: "How many rows a page holds." },
      total: { type: "integer", minimum: 0, description: "How many rows there are in all." },
      label: { type: "string", description: 'Names the navigation. Defaults to "Pages".' },
      busy: { type: "boolean", description: "A page is being fetched." },
    },
    required: ["offset", "pageSize", "total"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "The offset of the page a person moved to." }],
  example: { offset: 50, pageSize: 50, total: 126 },
});

export const confirmDialogDoc = describeAppComponent<ConfirmDialogProps>()({
  name: "ConfirmDialog",
  from: COMPONENTS,
  description:
    'Asks a person to confirm one action before it runs, as a modal dialog: the page behind cannot be used, focus starts inside (on Cancel for something that takes away) and returns where it was, and Escape or a press outside cancels. Name the button for the action ("Turn off"), never "OK", and say what cannot be undone. From an event handler, `useConfirm()` gives `confirm({ title, body, confirmLabel, danger })`, which resolves true or false. For something that can be undone, prefer doing it and offering Undo with `ActionReceipt`.',
  props: {
    type: "object",
    properties: {
      open: { type: "boolean", description: "Whether the dialog is showing." },
      title: { type: "string", description: 'The question: "Turn off 5 accounts?"' },
      confirmLabel: { type: "string", description: 'The button that goes ahead, named for what it does. Defaults to "Confirm".' },
      cancelLabel: { type: "string", description: 'Defaults to "Cancel".' },
      danger: { type: "boolean", description: "For something that takes away or cannot be undone." },
    },
    required: ["open", "title"],
  },
  parts: [{ prop: "body", label: "What will happen", description: "A sentence or two on what the action does and what cannot be undone.", on: true }],
  callbacks: [
    { prop: "onConfirm", description: "The person went ahead." },
    { prop: "onCancel", description: "Cancel, Escape, or a press outside the dialog." },
  ],
  example: { open: false, title: "Turn off 5 accounts?", confirmLabel: "Turn off", danger: true },
});

export const statusBadgeDoc = describeAppComponent<StatusBadgeProps>()({
  name: "StatusBadge",
  from: COMPONENTS,
  description:
    "A short status beside the thing it describes: an account on or turned off, a job running or failed, an invitation waiting. Its words carry the meaning; the tone backs them up with a colour and a shape (a ring, a dot, a diamond, a square), so it reads the same without colour. For data that is certified or deprecated use `CertificationBadge`.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'The status in a word or two: "Turned off".' },
      tone: { type: "string", enum: ["neutral", "info", "success", "warning", "danger"], description: "How it should strike a person. Defaults to neutral." },
      description: { type: "string", description: 'A sentence more, shown on hover and read after the label: "by Ana on 3 May".' },
    },
    required: ["label"],
  },
  parts: [],
  callbacks: [],
  example: { label: "Turned off", tone: "danger", description: "by Ana on 3 May" },
});

export const comboboxDoc = describeAppComponent<ComboboxProps>()({
  name: "Combobox",
  from: COMPONENTS,
  description:
    "A text box that suggests as a person types: a person to hand work to, a table, a tag. Anything may be typed; a suggestion is a shortcut. The host searches (on its server, for a long list) and passes the matches back as `options`; the box filters nothing. The ARIA 1.2 combobox: Down and Up move through the suggestions with focus kept in the box, Enter chooses (and with none highlighted, leaves Enter to the form), Escape closes the list and then clears the box. How many suggestions there are is announced.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: "The field's name, shown above it." },
      value: { type: "string", description: "The text in the box." },
      options: {
        type: "array",
        description: "The suggestions for the text as it is now, best first.",
        items: {
          type: "object",
          properties: {
            value: { type: "string", description: "What choosing it puts in the box: an email, an id." },
            label: { type: "string", description: "The words shown for it: a name." },
            detail: { type: "string", description: "A second line." },
          },
          required: ["value", "label"],
        },
      },
      loading: { type: "boolean", description: "Suggestions are being fetched." },
      type: { type: "string", enum: ["text", "email", "search"], description: "The input's type." },
      placeholder: { type: "string" },
      required: { type: "boolean" },
      disabled: { type: "boolean" },
      name: { type: "string", description: "The input's name, when a form reads it." },
      help: { type: "string", description: "A sentence under the field." },
    },
    required: ["label", "value", "options"],
  },
  parts: [],
  callbacks: [
    { prop: "onChange", description: "Every change to the text, typed or chosen. Search with it." },
    { prop: "onPick", description: "The suggestion a person chose." },
  ],
  example: {
    label: "Hand their work to",
    type: "email",
    value: "",
    placeholder: "Their name or email",
    options: [
      { value: "ana@example.com", label: "Ana Admin", detail: "ana@example.com" },
      { value: "cleo@example.com", label: "Cleo Chen", detail: "cleo@example.com" },
    ],
  },
});

/** Every app component of `@surfaces-ui/components`. */
export const popoverDoc = describeAppComponent<PopoverProps>()({
  name: "Popover",
  from: COMPONENTS,
  description:
    "A button that opens a small panel of controls beneath it: a view's width, zoom and data state behind one View button on a crowded toolbar. The button carries its label and, optionally, a short summary of what is set now. The panel is a non-modal dialog opened by a disclosure button (`aria-expanded`, `aria-controls`): opening moves focus to its first control, Tab moves through it and on past it (which closes it), Escape closes it and puts focus back on the button, and a press or focus anywhere else closes it. It sits below the button, lined up with its start or end edge, moves along to stay inside the window and goes above the button only when there is no room below. It holds its own open state unless the host passes `open`. For a list of actions use `useContextMenu`; for a question that must be answered first, `ConfirmDialog`.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What the button says, and the panel\'s name for assistive technology: "View".' },
      summary: { type: "string", description: 'A few words after the label saying what is set now: "Fit · 100% · Real data". Part of the button\'s name.' },
      align: { type: "string", enum: ["start", "end"], description: "Line the panel up with the button's start edge (the default) or its end edge." },
      iconOnly: { type: "boolean", description: "Draw only the `icon` on the button; the label is still its name and tooltip." },
      quiet: { type: "boolean", description: "A button with no fill until it is pointed at." },
      open: { type: "boolean", description: "Open, when the host holds it. Leave out to let the popover hold it." },
      defaultOpen: { type: "boolean", description: "Open at first, when the popover holds it. Being open when first drawn takes no focus from the page." },
      disabled: { type: "boolean" },
    },
    required: ["label"],
  },
  parts: [{ prop: "children", label: "The panel's controls", description: "What the panel holds: selects, a `SegmentedControl`, check boxes. On the page: width, zoom and data state.", required: true }],
  callbacks: [{ prop: "onOpenChange", description: "Every change asked for: the button, Escape, a press or focus outside. Set `open` from it when the host holds it." }],
  example: { label: "View", summary: "Fit · 100% · Real data", align: "end" },
});

const CHARTS = ["stacked", "scatter", "gantt", "line", "heatmap", "histogram", "funnel", "combo", "rows", "sankey", "area", "confusion", "bars", "table", "pareto"] as const;

export const loadingDoc = describeAppComponent<LoadingProps>()({
  name: "Loading",
  from: COMPONENTS,
  group: "Loading",
  description:
    "Says what is being waited for, with something that moves while it is: a small chart beside the words, or above them a card that sketches a page. A live region, so the words are read out; a wait under a fifth of a second shows nothing. The motion is decoration and stands still where the system asks for less of it. Put `aria-busy` on what is being loaded.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What is being waited for: "Opening the report…".' },
      size: { type: "string", enum: ["inline", "page"], description: "A small chart beside the words, or a card sketching itself above them. Defaults to inline." },
      cards: { type: "integer", minimum: 1, maximum: 3, description: "With size page: how many cards, fanned out when there is more than one. Defaults to 1." },
      chart: { type: "string", enum: CHARTS, description: "With size inline: the chart to draw. Picked when left out." },
    },
    required: ["label"],
  },
  parts: [{ prop: "picture", label: "Your own picture", description: "Drawn in place of the chart or the card, such as `MovingMark` or a product's own." }],
  callbacks: [],
  example: { label: "Opening the report…", size: "page" },
});

export const chartLoaderDoc = describeAppComponent<ChartLoaderProps>()({
  name: "ChartLoader",
  from: COMPONENTS,
  group: "Loading",
  description:
    "A small chart that draws itself and keeps moving, the same one for as long as the wait lasts: one of fifteen. Decoration beside words that say what is waited for, so it is hidden from assistive technology; use `Loading` or `WorkingLine` for the two together.",
  props: {
    type: "object",
    properties: {
      chart: { type: "string", enum: CHARTS, description: "The chart to draw. Picked when left out." },
      seed: { type: "string", description: "Picks the chart: the same words always pick the same one." },
      size: { type: "number", description: "Its width, in px (or any CSS length). Defaults to 2.5rem." },
    },
  },
  parts: [],
  callbacks: [],
  example: { chart: "sankey", size: 160 },
});

export const draftCardDoc = describeAppComponent<DraftCardProps>()({
  name: "DraftCard",
  from: COMPONENTS,
  group: "Loading",
  description:
    "A page sketching itself on a card, part by part under a pen, then thrown aside for another layout: for while a page is made or opened. Up to three fan out, for several drafts made at once. Decoration: `Loading` with size page puts it with the words that say what is waited for.",
  props: { type: "object", properties: { cards: { type: "integer", minimum: 1, maximum: 3, description: "How many cards. Defaults to 1." } } },
  parts: [],
  callbacks: [],
  example: { cards: 3 },
});

export const workingLineDoc = describeAppComponent<WorkingLineProps>()({
  name: "WorkingLine",
  from: COMPONENTS,
  group: "Loading",
  description:
    "What an agent or a long job is doing now, in words, with a chart that keeps moving and how long it has been. Give it only what is known to be happening. A change of words is read out; the time is not. The chat shows one while a reply is on its way.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What is being done now: "Reading the orders table…".' },
      since: { type: "number", description: "When it began, in ms since 1970 (`Date.now()`). Without it no time is shown." },
      seed: { type: "string", description: "Picks the chart, so the same turn keeps the same one." },
      announce: { type: "boolean", description: "Reads a change of words out. Defaults to true; false inside something that is itself read out." },
    },
    required: ["label"],
  },
  parts: [],
  callbacks: [],
  example: { label: "Reading the orders table…", seed: "turn 1" },
});

export const errorPageDoc = describeAppComponent<ErrorPageProps>()({
  name: "ErrorPage",
  from: COMPONENTS,
  group: "Feedback",
  description:
    "Shown in place of a page that could not be: not found, no longer shared, the server not answering, a failure to draw. Says what happened and the way on. Its words are an alert; it is no landmark, so it goes in the page's `main`. For not found, say the same whether or not the thing exists for someone else.",
  props: {
    type: "object",
    properties: {
      title: { type: "string", description: "What happened, short." },
      message: { type: "string", description: "Why, as far as it may be said, and what can be done. Never a server's own text." },
      code: { type: "string", description: 'A short code above the title, such as "404".' },
      actions: { type: "array", description: "The ways on, the one to take first.", items: { type: "object", properties: { id: { type: "string" }, label: { type: "string" } }, required: ["id", "label"] } },
      level: { type: "integer", enum: [1, 2, 3], description: "The title's heading level. Defaults to 1." },
    },
    required: ["title", "message"],
  },
  parts: [{ prop: "picture", label: "Picture", description: "Above the words: the host's own mark or drawing.", on: true }],
  callbacks: [{ prop: "onAction", description: "Called with the id of the way on that was pressed." }],
  example: { code: "404", title: "This page isn't here", message: "The address may have a typo in it, or what it led to was moved or deleted.", actions: [{ id: "home", label: "Go to Home" }], level: 2 },
});

export const movingMarkDoc = describeAppComponent<MovingMarkProps>()({
  name: "MovingMark",
  from: `${COMPONENTS}/brand`,
  group: "Brand",
  description:
    "The Surfaces UI mark in motion, for a product that shows it: hand it to `Loading` or `ErrorPage` as their picture. It is in an entry of its own (`@surfaces-ui/components/brand`), so an app that does not ask for it neither shows nor ships it.",
  props: {
    type: "object",
    properties: {
      motion: { type: "string", enum: ["spin", "stack", "fan", "wave"], description: "Spin: each layer spins on its point and lands on the last. Stack: one lands after another, without end. Fan: they slide apart and back. Wave: a ripple runs up them." },
      size: { type: "number", description: "Its width in px. Defaults to 132." },
      once: { type: "boolean", description: "Goes through once and comes to rest, for a page that stays up." },
    },
    required: ["motion"],
  },
  parts: [],
  callbacks: [],
  example: { motion: "spin", size: 160 },
});

export const codeEditorDoc = describeAppComponent<CodeEditorProps>()({
  name: "CodeEditor",
  from: COMPONENTS,
  description:
    "Edits code in SQL, Python, Go, JavaScript, TypeScript, JSX, TSX, HTML, CSS, JSON, Markdown or YAML, each loaded only when used: highlighting in the theme's code colours, completion, folding, search and replace (Cmd/Ctrl+F), run on Cmd/Ctrl+Enter, and format on Shift+Alt+F. SQL and JSON format themselves; for another language pass your own formatter. JSON is checked as it is typed, and problems you pass are marked where they are. For SQL with a dialect and a schema, use `SqlEditor`.",
  props: {
    type: "object",
    properties: {
      value: { type: "string", description: "The code. The host holds it." },
      language: { type: "string", enum: [...CODE_LANGUAGES], description: "Highlighting, folding and completion. Defaults to text." },
      readOnly: { type: "boolean" },
      placeholder: { type: "string" },
      lineNumbers: { type: "boolean", description: "Line numbers and fold markers. Defaults to true." },
      label: { type: "string", description: 'Accessible name. Defaults to "Code editor".' },
      minHeight: { type: "number", description: "In px; defaults to 120. It grows with its content up to maxHeight." },
      maxHeight: { type: "number", description: "In px; defaults to 480." },
      resizable: { type: "boolean", description: "A handle on the bottom edge to drag it taller or shorter. Defaults to true; a height a person gave it wins over maxHeight." },
      problems: {
        type: "array",
        description: "Marked in the text, each with its message on hover.",
        items: { type: "object", properties: { message: { type: "string" }, line: { type: "number" }, column: { type: "number" }, severity: { type: "string", enum: ["error", "warning", "info"] } }, required: ["message"] },
      },
    },
    required: ["value"],
  },
  parts: [
    { prop: "format", label: "Your own formatter", description: "Formats a language the editor has no formatter for (Prettier, or gofmt or Black behind your own route)." },
    {
      prop: "assist",
      label: "Agent help",
      description:
        "An `EditorAssist`: suggestions shown greyed after a pause in typing (Tab takes one, Escape leaves it), a box to describe what to write or change, a Fix on each marked problem, and Explain. `agentEditorAssist(backend)` from `@surfaces-ui/chat` makes one from any agent. Nothing is put in the text until a person takes it, and each answer says who gave it.",
    },
    {
      prop: "schema",
      label: "A JSON Schema",
      description:
        "For JSON: keys and values offered as you type with their types and descriptions, a key's description on hover, and what does not fit marked with the name probably meant. `catalogEditorSchema(catalog, \"page\" | \"components\" | \"component\")` from `@surfaces-ui/document` gives one for a catalog. Make it once and keep it.",
    },
  ],
  callbacks: [
    { prop: "onChange", description: "Every change, as the whole text. Required: the host holds the value." },
    { prop: "onRun", description: "Cmd/Ctrl+Enter, with the selected text or all of it." },
  ],
  example: { value: "def total(rows):\n    return sum(row[\"amount\"] for row in rows)\n", language: "python", label: "Script", problems: [] },
});

const TONES = ["info", "success", "warning", "danger"];

export const buttonDoc = describeAppComponent<ButtonProps>()({
  name: "Button",
  from: COMPONENTS,
  description:
    'A button: something a person does, named for what happens ("Save changes", never "OK"). One or two a view are `primary`; `danger` is for something that takes away; `quiet` has no fill until pointed at, for a row of small actions. `busy` says the action is running and takes no second press, without dropping focus as a disabled button would. With `href` it is a link drawn as a button. `iconOnly` needs a `label`, which is its name and tooltip.',
  props: {
    type: "object",
    properties: {
      children: { type: "string", description: "What the button says." },
      variant: { type: "string", enum: ["default", "primary", "danger", "quiet"], description: "How much it asks for attention. Defaults to a plain fill." },
      size: { type: "string", enum: ["sm", "md"], description: '"sm" for a dense row of controls.' },
      label: { type: "string", description: "The button's name where its words are not drawn (`iconOnly`) or are not enough." },
      iconOnly: { type: "boolean", description: "Draw only the icon. Give `label`." },
      busy: { type: "boolean", description: "The action is running: no second press is taken." },
      fill: { type: "boolean", description: "As wide as what holds it." },
    },
  },
  parts: [{ prop: "icon", label: "Icon", description: "A picture before the words: an icon from `@surfaces-ui/icons`." }],
  callbacks: [],
  example: { children: "Save changes", variant: "primary" },
});

export const dialogDoc = describeAppComponent<DialogProps>()({
  name: "Dialog",
  from: COMPONENTS,
  description:
    "A modal dialog for something done without leaving the page: a short form, a setting, a preview. The page behind cannot be used, focus starts on the first control inside and returns where it was, and the close button, Escape or a press outside ask to close through `onClose` (the host decides). Its heading and buttons stay in view while the body scrolls. To ask yes or no before an action use `ConfirmDialog`; for a few controls beside a button, `Popover`.",
  props: {
    type: "object",
    properties: {
      open: { type: "boolean", description: "Whether it is showing. Keep it mounted and change this." },
      title: { type: "string", description: 'What the dialog is, as its heading: "Add a phone".' },
      description: { type: "string", description: "A sentence under the heading." },
      size: { type: "string", enum: ["sm", "md", "lg"], description: "sm for a question, md for a form, lg for something to read." },
      hideClose: { type: "boolean", description: "Leave out the close button in the corner." },
    },
    required: ["open", "title"],
  },
  parts: [
    { prop: "children", label: "Contents", description: "The form, list or picture inside.", on: true },
    { prop: "actions", label: "Buttons", description: "The buttons along the bottom, the main one last.", on: true },
  ],
  callbacks: [{ prop: "onClose", description: "Asked to close: the close button, Escape, or a press outside." }],
  example: { open: false, title: "Add a phone", description: "Scan this code with the phone you want to add." },
});

export const textFieldDoc = describeAppComponent<TextFieldProps>()({
  name: "TextField",
  from: COMPONENTS,
  description:
    "A text box with its label: one line, or several with `rows`. The label is always there (a placeholder is not one); `help` and `error` are tied to the box so they are read with it, and an error is announced when it appears. Takes an input's own attributes (`type`, `placeholder`, `autoComplete`, `inputMode`). For a box that suggests as a person types use `Combobox`.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: "What the field is for." },
      value: { type: "string", description: "The text in the box." },
      help: { type: "string", description: "A line of help under the box." },
      error: { type: "string", description: "What is wrong and how to put it right." },
      hideLabel: { type: "boolean", description: "Keep the label for assistive technology only." },
      rows: { type: "number", description: "Several lines: a textarea of this many rows." },
      placeholder: { type: "string", description: "An example of what to write, shown while the box is empty." },
      required: { type: "boolean", description: "Must be filled in." },
      disabled: { type: "boolean" },
    },
    required: ["label", "value"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "The new text, on every keystroke." }],
  example: { label: "Name", value: "", help: "As it should appear to others.", placeholder: "Ana Brook" },
});

export const selectDoc = describeAppComponent<SelectProps>()({
  name: "Select",
  from: COMPONENTS,
  description:
    "A choice of one from a list, as the platform's own select with a label, help and an error: a wheel on a phone, a list on a computer. For two to eight choices that should all be in view use `SegmentedControl`, `ChipGroup` or `ChoiceCards`; for a list searched as a person types, `Combobox`.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: "What is being chosen." },
      value: { type: "string", description: "The chosen option's value; empty for none." },
      options: { type: "array", items: { type: "object" }, description: "`{ value, label, disabled }` for each choice." },
      placeholder: { type: "string", description: 'Words for nothing chosen yet: "Choose a folder".' },
      help: { type: "string", description: "A line of help under it." },
      error: { type: "string", description: "What is wrong and how to put it right." },
      hideLabel: { type: "boolean", description: "Keep the label for assistive technology only." },
      disabled: { type: "boolean" },
    },
    required: ["label", "value", "options"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "The value of the option chosen." }],
  example: { label: "Folder", value: "", placeholder: "Choose a folder", options: [{ value: "bills", label: "Bills" }, { value: "photos", label: "Photos" }] },
});

export const checkboxDoc = describeAppComponent<CheckboxProps>()({
  name: "Checkbox",
  from: COMPONENTS,
  description:
    "A check box with its label and an optional line of explanation, read after the label: something agreed to or included, which takes effect when the form around it is saved. `indeterminate` is for a select-all over a part-chosen list. For a setting that takes effect at once use `Switch`.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: "What is agreed to or included." },
      description: { type: "string", description: "A line under the label saying what it does." },
      checked: { type: "boolean" },
      indeterminate: { type: "boolean", description: "Some but not all of what it stands for is chosen." },
      disabled: { type: "boolean" },
    },
    required: ["label", "checked"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "Whether it is checked now." }],
  example: { label: "Include photos", description: "They take longer to copy.", checked: true },
});

export const switchDoc = describeAppComponent<SwitchProps>()({
  name: "Switch",
  from: COMPONENTS,
  description:
    "A switch with its label and an optional line of explanation: a setting that is on or off and takes effect at once. As a `row` (the default) the words sit at the start and the switch at the end of a full-width row, which is a settings list's row; `inline` puts the switch first. A press anywhere on the words switches it. For something that waits for a Save button use `Checkbox`.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What is switched on: "Keep the computer awake".' },
      description: { type: "string", description: "A line under the label saying what it does." },
      checked: { type: "boolean" },
      layout: { type: "string", enum: ["row", "inline"], description: "Words first and the switch at the end of the row, or the switch first." },
      disabled: { type: "boolean" },
    },
    required: ["label", "checked"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "Whether it is on now." }],
  example: { label: "Keep the computer awake", description: "While it is plugged in, so your assistant can always answer.", checked: true },
});

export const menuButtonDoc = describeAppComponent<MenuButtonProps>()({
  name: "MenuButton",
  from: COMPONENTS,
  description:
    'A button that opens a short list of things to do or choose: a row\'s other actions ("more"), a sort order, a check list of what to show. Its entries are `MenuOption`s (`onSelect`, and with `role` and `checked` a radio or check box; `danger`; `keepOpen` for a check list), grouped under headings with `MenuGroup`. Down and Up move between entries, Home and End go to the ends, Escape closes with focus back on the button, and a choice closes it. Built on `Popover`, so it stays inside the window. For a right click use `useContextMenu`.',
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What the button says and the menu\'s name: "Sort".' },
      summary: { type: "string", description: 'What is chosen now, after the label: "Newest first".' },
      iconOnly: { type: "boolean", description: "Draw only the icon; the label is still its name and tooltip." },
      quiet: { type: "boolean", description: "No fill until pointed at." },
      align: { type: "string", enum: ["start", "end"], description: "Which edge of the button the menu lines up with." },
      disabled: { type: "boolean" },
    },
    required: ["label"],
  },
  parts: [
    { prop: "children", label: "Entries", description: "`MenuOption`s, in `MenuGroup`s where they fall into kinds.", required: true },
    { prop: "icon", label: "Icon", description: "A picture before the label: an icon from `@surfaces-ui/icons`." },
  ],
  callbacks: [],
  example: { label: "Sort", summary: "Newest first" },
});

export const noticeDoc = describeAppComponent<NoticeProps>()({
  name: "Notice",
  from: COMPONENTS,
  description:
    "A message in the page where it applies: something went wrong, something needs doing, something worked. It says what happened in words and offers the way to put it right; the tone adds a colour and a mark of its own shape. A warning or danger notice is announced at once when it appears (`alert`), the others when there is a pause (`status`); `announce=\"none\"` for one that is part of the page from the start. For a passing word that something just worked use a toast (`useToast`); for a whole page that failed, `ErrorPage`.",
  props: {
    type: "object",
    properties: {
      tone: { type: "string", enum: TONES, description: "Defaults to info." },
      title: { type: "string", description: 'The notice in a few words: "Your computer is asleep".' },
      announce: { type: "string", enum: ["status", "alert", "none"], description: "How it is announced when it appears." },
    },
  },
  parts: [
    { prop: "children", label: "What happened", description: "What happened and what to do, in a sentence or two.", on: true },
    { prop: "actions", label: "Actions", description: "Buttons or links that put it right.", on: true },
  ],
  callbacks: [{ prop: "onDismiss", description: "The close button was pressed. Leave out for a notice that stays until its cause is gone." }],
  example: { tone: "warning", title: "Your computer is asleep" },
});

export const tooltipDoc = describeAppComponent<TooltipProps>()({
  name: "Tooltip",
  from: COMPONENTS,
  description:
    "A few words shown beside one control while it is pointed at or has focus. It describes the control (`aria-describedby`), so it is read after the control's own name and never replaces it: a button with only an icon still needs a label. It stays while the pointer is on it, goes on Escape, and holds nothing to press (use `Popover` for that). Never put anything a person must read in one: touch has no hover.",
  props: {
    type: "object",
    properties: {
      text: { type: "string", description: "A few words about the control." },
      delay: { type: "number", description: "Milliseconds to wait after the pointer arrives. Focus shows it at once. Defaults to 400." },
    },
    required: ["text"],
  },
  parts: [{ prop: "children", label: "The control", description: "The one button, link or input it describes.", required: true }],
  callbacks: [],
  example: { text: "Copies a link anyone can open" },
});

export const choiceCardsDoc = describeAppComponent<ChoiceCardsProps>()({
  name: "ChoiceCards",
  from: COMPONENTS,
  description:
    "A choice of one from a few, each drawn as a card with room for a line of explanation or a picture: which look, which plan, which kind of thing to make. A radio group of real radio buttons: one tab stop, the arrow keys move the choice, and it sends its value with a form. The chosen card has a filled ring as well as a tint. For short labels with nothing to explain use `SegmentedControl`; for many choices, `Select`.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: "What is being chosen." },
      hideLabel: { type: "boolean", description: "Keep the label for assistive technology only." },
      options: { type: "array", items: { type: "object" }, description: "`{ value, label, description, media, disabled }` for each card." },
      value: { type: "string", description: "The chosen option's value; empty for none." },
      columns: { type: "number", enum: [1, 2, 3, 4], description: "Cards a row where there is room. Defaults to as many as fit." },
    },
    required: ["label", "options", "value"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "The value of the card chosen." }],
  example: {
    label: "Look",
    value: "auto",
    options: [
      { value: "auto", label: "Match the computer", description: "Light by day, dark at night." },
      { value: "light", label: "Light", description: "Always bright." },
      { value: "dark", label: "Dark", description: "Always dim." },
    ],
  },
});

export const chipGroupDoc = describeAppComponent<ChipGroupProps>()({
  name: "ChipGroup",
  from: COMPONENTS,
  description:
    "A row of pills to filter or pick with one press: a time range, categories, people. One of them (radio buttons: one tab stop, arrows move the choice) or, with `multiple`, any number (check boxes; `value` is then a list). A chosen chip is filled and carries a check mark. `scroll` keeps the row on one line that scrolls sideways, as a phone's filter row does. It filters nothing itself: the host holds `value`. For filters over a query's own columns use `FilterBar`.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: 'What the chips choose: "Time range".' },
      options: { type: "array", items: { type: "object" }, description: "`{ value, label, disabled }` for each chip." },
      multiple: { type: "boolean", description: "Any number of chips may be on; `value` is a list." },
      scroll: { type: "boolean", description: "One line that scrolls sideways instead of wrapping." },
    },
    required: ["label", "options"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "The chosen value, or the list of them with `multiple`." }],
  example: { label: "Time range", options: [{ value: "week", label: "This week" }, { value: "month", label: "This month" }, { value: "year", label: "This year" }, { value: "all", label: "All" }] },
});

export const permissionPromptDoc = describeAppComponent<PermissionPromptProps>()({
  name: "PermissionPrompt",
  from: COMPONENTS,
  description:
    'A question waiting for a yes or no before something is done on a person\'s behalf: an assistant about to change a file, an app asking to use the calendar. It sits in the page where the work is, never takes focus by itself, says exactly what will happen (`details`, and anything more as children, such as a `DiffView`), and its no is as easy to reach as its yes. While an answer is on its way (`answering`) neither button takes another press. For a question about a person\'s own action use `ConfirmDialog`; for an agent\'s request in a chat thread, the chat package\'s `ApprovalCard`.',
  props: {
    type: "object",
    properties: {
      asker: { type: "string", description: 'Who is asking: "Your assistant is asking".' },
      title: { type: "string", description: "What is asked, as a question with a yes or no answer." },
      details: { type: "array", items: { type: "string" }, description: "What exactly will happen, as short lines." },
      allowLabel: { type: "string", description: 'The yes button, named for what happens. Defaults to "Allow".' },
      denyLabel: { type: "string", description: 'The no button. Defaults to "Not now".' },
      danger: { type: "boolean", description: "For something that takes away or cannot be undone." },
      answering: { type: "string", enum: ["allow", "deny"], description: "An answer is on its way." },
      error: { type: "string", description: "What went wrong sending the answer." },
    },
    required: ["title"],
  },
  parts: [{ prop: "children", label: "More to see", description: "The change itself, or a preview, before deciding." }],
  callbacks: [
    { prop: "onAllow", description: "The person said yes." },
    { prop: "onDeny", description: "The person said no. Nothing should have happened." },
  ],
  example: { asker: "Your assistant is asking", title: "Add “Dentist” to your calendar?", details: ["Tuesday at 3 pm", "A reminder an hour before"], allowLabel: "Add it" },
});

export const toastProviderDoc = describeAppComponent<ToastProviderProps>()({
  name: "ToastProvider",
  from: COMPONENTS,
  description:
    'Holds an app\'s toasts: put it once around the app, and anything inside calls `const toast = useToast()` then `toast("Copied")` or `toast("Removed", { action: { label: "Undo", onSelect } })`. A toast is a passing word that something a person just did has worked. Each is announced from one live region without moving focus, waits while pointed at or focused, stays four seconds (ten with an action) and has a button that takes it away. Not for anything that must be read or acted on: that is a `Notice`, which stays.',
  props: {
    type: "object",
    properties: {
      limit: { type: "number", description: "How many may show at once. Defaults to 3." },
      placement: { type: "string", enum: ["bottom", "bottom-end", "top", "top-end"], description: "Where they sit in the window. Defaults to the bottom centre." },
    },
  },
  parts: [{ prop: "children", label: "The app", description: "Everything that may show a toast.", required: true }],
  callbacks: [],
  example: { placement: "bottom" },
});

export const diffViewDoc = describeAppComponent<DiffViewProps>()({
  name: "DiffView",
  from: COMPONENTS,
  description:
    "A change to text, line by line: what was added and what was taken out. Each changed line carries a plus or a minus as well as its colour and is read as added or removed, and a count of each comes first. It scrolls sideways instead of wrapping, so indentation stays true, and can be scrolled by keyboard. `diffLines(before, after)` makes the lines from two texts (with a gap where unchanged lines are left out) and `parseUnifiedDiff(patch)` from a patch.",
  props: {
    type: "object",
    properties: {
      label: { type: "string", description: "What changed: the file's name." },
      lines: { type: "array", items: { type: "object" }, description: '`{ kind: "same" | "added" | "removed" | "gap", text }` for each line.' },
      numbers: { type: "boolean", description: "Number the lines." },
      clipped: { type: "boolean", description: "The lines were cut short; says so beneath them." },
      maxHeight: { type: "number", description: "The most it grows to, in pixels, before it scrolls." },
    },
    required: ["label", "lines"],
  },
  parts: [],
  callbacks: [],
  example: {
    label: "shopping.txt",
    numbers: true,
    lines: [
      { kind: "same", text: "milk" },
      { kind: "removed", text: "white bread" },
      { kind: "added", text: "brown bread" },
      { kind: "added", text: "eggs" },
      { kind: "same", text: "apples" },
    ],
  },
});

export const breadcrumbsDoc = describeAppComponent<BreadcrumbsProps>()({
  name: "Breadcrumbs",
  from: COMPONENTS,
  description: "Where a page sits, as the trail of levels above it: each level a link, the last the page itself. A level with `options` gets a small menu beside it to switch to one of its siblings (another schema, another table) without going up first; a long trail folds its middle into a menu.",
  props: {
    type: "object",
    properties: {
      label: {"type": "string", "description": "What the trail is, for assistive technology. Defaults to \"Breadcrumb\"."},
      items: {"type": "array", "items": {"type": "object"}, "description": "`{ id, label, href, options, value, disabled }` for each level, from the top down. Every level but the last is a link back to it, unless `disabled` or it has neither an `href` nor `onNavigate`: then its label is plain text. `options` (`{ value, label, href }`) are its siblings and `value` the one chosen."},
      maxItems: {"type": "number", "description": "The most levels shown before the middle ones fold into a menu."},
    },
    required: ["items"],
  },
  parts: [],
  callbacks: [{"prop": "onNavigate", "description": "A level was pressed, with the level and the event (call `preventDefault` to route it yourself)."}, {"prop": "onPick", "description": "A sibling was chosen from a level's menu, with the level and the option."}],
  example: {"items": [{"id": "sources", "label": "Sources", "href": "#sources"}, {"id": "db", "label": "Warehouse", "href": "#warehouse", "value": "warehouse", "options": [{"value": "warehouse", "label": "Warehouse"}, {"value": "lake", "label": "Lake"}]}, {"id": "schema", "label": "sales", "href": "#sales", "value": "sales", "options": [{"value": "sales", "label": "sales"}, {"value": "finance", "label": "finance"}, {"value": "support", "label": "support"}]}, {"id": "table", "label": "orders"}]},
});

export const tabsDoc = describeAppComponent<TabsProps>()({
  name: "Tabs",
  from: COMPONENTS,
  description:
    "Switches between several views, one shown at a time. A few tabs are one bar with a thumb under the chosen one (a tab list: one tab stop, Left and Right choose, Home and End go to the ends); where the bar is too narrow it scrolls sideways, with the edge that has more faded and the chosen tab kept in sight. Many tabs (seven or more, or a bar more than twice as wide as its room) are one button that names the chosen tab and its place, \"Revenue · 2 of 9\", and opens the whole list. Which form is decided when the tabs are first drawn, never while a person is using them. It is what the catalog's `Tabs` draws.",
  props: {
    type: "object",
    properties: {
      tabs: {
        type: "array",
        description: "The tabs, in order.",
        items: { type: "object", properties: { id: { type: "string", description: "What `onChange` reports." }, label: { type: "string", description: "The words on the tab." } }, required: ["id", "label"] },
      },
      value: { type: "string", description: "The chosen tab's id, when the host holds it." },
      defaultValue: { type: "string", description: "Chosen at first, when the tabs hold it. Defaults to the first tab." },
      label: { type: "string", description: 'What the tabs switch between, for assistive technology and on the menu\'s button: "Section", "View".' },
      overflow: { type: "string", enum: ["auto", "scroll", "menu"], description: 'What happens when the tabs do not fit: "scroll" keeps the bar and scrolls it, "menu" is always the button and list, "auto" (the default) chooses by count and width.' },
      menuFrom: { type: "number", description: 'With `overflow` "auto", this many tabs or more are the button and list. Defaults to 7.' },
    },
    required: ["tabs"],
  },
  parts: [{ prop: "children", label: "The chosen tab's content", description: "What the chosen tab shows, or a function of its id.", required: true }],
  callbacks: [
    { prop: "onChange", description: "Another tab was chosen, with its id." },
    { prop: "positionText", description: 'Returns the chosen tab\'s place as the button says it, from its place (counted from 1) and the number of tabs. Defaults to "2 of 9"; pass your own for another language.' },
  ],
  example: {
    label: "Section",
    tabs: ["Overview", "Revenue", "Customers", "Products", "Regions", "Channels", "Returns", "Forecast", "Data quality"].map((label) => ({ id: label.toLowerCase().replace(" ", "-"), label })),
    defaultValue: "revenue",
  },
});

export const accordionDoc = describeAppComponent<AccordionProps>()({
  name: "Accordion",
  from: COMPONENTS,
  description: "Sections that open and close under their own headings, for settings, a long form or details most people skip. Each title is a real heading holding a button (`aria-expanded`); arrow keys, Home and End move between titles; a closed section's content is not drawn.",
  props: {
    type: "object",
    properties: {
      multiple: {"type": "boolean", "description": "Any number of sections open at once (the default). False: opening one closes the others."},
      open: {"type": "array", "items": {"type": "string"}, "description": "The ids of the open sections, when the host holds them."},
      defaultOpen: {"type": "array", "items": {"type": "string"}, "description": "The ids open at first."},
      headingLevel: {"type": "number", "description": "The heading level of each title, 2 to 6. Defaults to 3."},
      variant: {"type": "string", "enum": ["plain", "boxed"], "description": "Divided by lines, or inside one bordered box."},
    },
    required: [],
  },
  parts: [{ prop: "children", label: "The sections", description: "`AccordionItem`s: each has an `id`, a `title`, an optional `summary` shown beside the title, and its content as children.", required: true }],
  callbacks: [{"prop": "onOpenChange", "description": "The ids that would now be open."}],
  example: {"defaultOpen": ["schedule"], "variant": "boxed"},
});

export const avatarDoc = describeAppComponent<AvatarProps>()({
  name: "Avatar",
  from: COMPONENTS,
  description: "A person or a team as a small picture, or their initials on a tint that is always the same for the same name. Named for assistive technology unless `decorative` (when the name is written beside it). `AvatarGroup` overlaps a few and counts the rest.",
  props: {
    type: "object",
    properties: {
      name: {"type": "string", "description": "Whose it is. Read out, and the source of the initials and the tint."},
      src: {"type": "string", "description": "A picture's address. Without one, or if it fails to load, the initials are shown."},
      size: {"type": "string", "enum": ["sm", "md", "lg"], "description": "Defaults to md."},
      shape: {"type": "string", "enum": ["circle", "square"], "description": "A circle for a person, a square for a team or a thing."},
      decorative: {"type": "boolean", "description": "Hidden from assistive technology, for when the name is written beside it."},
    },
    required: ["name"],
  },
  parts: [],
  callbacks: [],
  example: {"name": "Ada Lovelace", "size": "lg"},
});

export const dataProfileDoc = describeAppComponent<DataProfileProps>()({
  name: "DataProfile",
  from: COMPONENTS,
  description: "What is in every column of a query's result before anyone charts it: how full it is, how many different values, its range and median, and its distribution (bars for numbers and times, the most common values for text). The engine does the counting; no rows are read into the page.",
  props: {
    type: "object",
    properties: {
      sourceId: {"type": "string", "description": "The source to ask."},
      sql: {"type": "string", "description": "Any query: a table, or the SQL a person just ran."},
      columns: {"type": "array", "items": {"type": "string"}, "description": "Profile only these columns, in this order."},
      bins: {"type": "number", "description": "About how many bars a number's range is cut into. Defaults to 12."},
      top: {"type": "number", "description": "How many of a text column's most common values are shown. Defaults to 5."},
      maxColumns: {"type": "number", "description": "The most columns profiled. Defaults to 40."},
      label: {"type": "string", "description": "The table's name for assistive technology."},
      emptyMessage: {"type": "string", "description": "Shown in place of the profile when the query answers with no rows."},
      errorMessage: {"type": "string", "description": "Shown in place of the engine's error text."},
    },
    required: ["sourceId", "sql"],
  },
  parts: [],
  callbacks: [{"prop": "onPickValue", "description": "One of a column's most common values was pressed, with the column and the value. With it the values are buttons."}],
  example: {"sourceId": "demo", "sql": "SELECT * FROM orders"},
});

export const boxPlotDoc = describeAppComponent<BoxPlotProps>()({
  name: "BoxPlot",
  from: COMPONENTS,
  description: "The spread of a number, as a box for each group on one scale: a line from the least value to the greatest, a box over the middle half, a mark at the median. The engine works out the five numbers, and the same table gives them to read.",
  props: {
    type: "object",
    properties: {
      sourceId: {"type": "string", "description": "The source to ask."},
      sql: {"type": "string", "description": "A single read-only SELECT statement."},
      column: {"type": "string", "description": "The number whose spread is shown."},
      groupBy: {"type": "string", "description": "One box for each value of this column, highest median first. Leave out for one box."},
      maxGroups: {"type": "number", "description": "The most groups drawn. Defaults to 20."},
      label: {"type": "string", "description": "What the plot shows. Defaults to \"Spread of {column}\"."},
      emptyMessage: {"type": "string", "description": "Shown when there is nothing to draw."},
      errorMessage: {"type": "string", "description": "Shown in place of the engine's error text."},
    },
    required: ["sourceId", "sql", "column"],
  },
  parts: [],
  callbacks: [],
  example: {"sourceId": "demo", "sql": "SELECT * FROM orders", "column": "amount", "groupBy": "region"},
});

export const correlationMatrixDoc = describeAppComponent<CorrelationMatrixProps>()({
  name: "CorrelationMatrix",
  from: COMPONENTS,
  description: "How the number columns of a result move together: Pearson's r for every pair, each cell holding the number and tinted by its strength. It reads a random sample the engine picks and says how many rows that was.",
  props: {
    type: "object",
    properties: {
      sourceId: {"type": "string", "description": "The source to ask."},
      sql: {"type": "string", "description": "A single read-only SELECT statement."},
      columns: {"type": "array", "items": {"type": "string"}, "description": "The number columns to compare, in this order. Leave out for all of them."},
      sampleRows: {"type": "number", "description": "How many rows the engine is asked to pick at random. Defaults to 5,000."},
      maxColumns: {"type": "number", "description": "The most columns compared. Defaults to 12."},
      label: {"type": "string", "description": "The table's caption."},
      emptyMessage: {"type": "string", "description": "Shown when there are fewer than two number columns, or no rows."},
      errorMessage: {"type": "string", "description": "Shown in place of the engine's error text."},
    },
    required: ["sourceId", "sql"],
  },
  parts: [],
  callbacks: [{"prop": "onPickPair", "description": "A pair was pressed, with the two columns and r. With it the cells are buttons."}],
  example: {"sourceId": "demo", "sql": "SELECT * FROM orders", "columns": ["amount", "units", "discount", "days_to_ship"]},
});

export const tableCompareDoc = describeAppComponent<TableCompareProps>()({
  name: "TableCompare",
  from: COMPONENTS,
  description: "What changed between two sets of rows: which were added, which removed, and for those that changed, each value as it was and as it is. Rows are matched on `keys`. It reads up to `limit` rows from each side in key order, so it is for a reviewable change, not a whole warehouse table.",
  props: {
    type: "object",
    properties: {
      sourceId: {"type": "string", "description": "The source to ask."},
      before: {"type": "string", "description": "The rows as they were: a query."},
      after: {"type": "string", "description": "The rows as they are now."},
      keys: {"type": "array", "items": {"type": "string"}, "description": "The columns that say which row is which."},
      columns: {"type": "array", "items": {"type": "string"}, "description": "Compare only these columns."},
      limit: {"type": "number", "description": "The most rows read from each side. Defaults to 500."},
      showSame: {"type": "boolean", "description": "Show the rows that did not change as well."},
      label: {"type": "string", "description": "The region's name for assistive technology."},
      emptyMessage: {"type": "string", "description": "Shown when nothing changed."},
      errorMessage: {"type": "string", "description": "Shown in place of the engine's error text."},
    },
    required: ["sourceId", "before", "after", "keys"],
  },
  parts: [],
  callbacks: [],
  example: {"sourceId": "demo", "before": "SELECT * FROM customers_before", "after": "SELECT * FROM customers_after", "keys": ["id"]},
});

export const dataFreshnessDoc = describeAppComponent<DataFreshnessProps>()({
  name: "DataFreshness",
  from: COMPONENTS,
  description: "When data was last updated, whether that is on time, and who answers for it: the line under a dataset's or a dashboard's title. It takes what the host knows as plain props and asks no backend. The state is said in words and backed by a shape, never colour alone.",
  props: {
    type: "object",
    properties: {
      updatedAt: {"type": "string", "description": "When the data was last updated, as an ISO time."},
      expectedEvery: {"type": "string", "description": "How often it is meant to arrive: \"15m\", \"6h\", \"1d\", \"2w\". With it the line says on time, late (up to twice that) or stale."},
      owners: {"type": "array", "items": {"type": "object"}, "description": "`{ name, src }` for each person who answers for the data."},
      variant: {"type": "string", "enum": ["line", "card"], "description": "A line under a title, or a bordered card of its own."},
    },
    required: [],
  },
  parts: [{ prop: "source", label: "Where it comes from", description: "A few words or a link: \"Nightly load from billing\".", on: true }],
  callbacks: [],
  example: {"updatedAt": "2026-12-12T02:00:00Z", "expectedEvery": "1d", "owners": [{"name": "Ada Lovelace"}, {"name": "Bo Diaz"}, {"name": "Cy Okafor"}], "variant": "card"},
});

export const queryHistoryDoc = describeAppComponent<QueryHistoryProps>()({
  name: "QueryHistory",
  from: COMPONENTS,
  description: "The queries a person has run, newest first and grouped by day, to find one again, open it or run it again; saved ones can be shown alone. It shows the runs it is given and never runs SQL itself.",
  props: {
    type: "object",
    properties: {
      runs: {"type": "array", "items": {"type": "object"}, "description": "`{ id, sql, ranAt, status, durationMs, rowCount, error, source, by, name, saved }` for each run."},
      search: {"type": "boolean", "description": "A box to search the SQL and names. On by default."},
      label: {"type": "string", "description": "The region's name."},
      emptyMessage: {"type": "string", "description": "Shown when there are no runs."},
    },
    required: ["runs"],
  },
  parts: [],
  callbacks: [{"prop": "onOpen", "description": "A run was pressed: put its SQL back in the editor."}, {"prop": "onRunAgain", "description": "Run this one again."}, {"prop": "onSave", "description": "Save or unsave a run, with the run and the new state."}, {"prop": "onRemove", "description": "Remove a run from the history."}],
  example: {"runs": [{"id": "1", "sql": "SELECT region, sum(amount) AS revenue FROM orders GROUP BY region ORDER BY revenue DESC", "ranAt": "2026-12-12T09:30:00Z", "status": "done", "durationMs": 420, "rowCount": 4, "source": "Warehouse", "name": "Revenue by region", "saved": true}, {"id": "2", "sql": "SELECT * FROM orders WHERE amount > 500 ORDER BY ordered_at DESC", "ranAt": "2026-12-12T08:10:00Z", "status": "done", "durationMs": 1830, "rowCount": 212, "source": "Warehouse"}, {"id": "3", "sql": "SELECT customer, count(*) FROM order GROUP BY customer", "ranAt": "2026-12-11T16:45:00Z", "status": "failed", "error": "Table order does not exist", "source": "Warehouse"}]},
});

export const queryParametersDoc = describeAppComponent<QueryParametersProps>()({
  name: "QueryParameters",
  from: COMPONENTS,
  description: "Inputs for the named values in a saved query (`:region`, `{{ since }}`), so a person fills them in without editing SQL. Values never go into the SQL text: `bindParameters` rewrites the markers to `?` and hands the values over beside the statement.",
  props: {
    type: "object",
    properties: {
      sql: {"type": "string", "description": "The query. Its named markers become the inputs."},
      parameters: {"type": "array", "items": {"type": "object"}, "description": "What is known about a marker: `{ name, label, type, options, optional, help }`. A marker with none is a text box named for itself."},
      values: {"type": "object", "description": "The values now, by marker name."},
      runLabel: {"type": "string", "description": "The button's words. Defaults to \"Run\"."},
      label: {"type": "string", "description": "The form's name."},
    },
    required: ["sql", "values"],
  },
  parts: [],
  callbacks: [{"prop": "onChange", "description": "The values after a change."}, {"prop": "onRun", "description": "Run was pressed with everything filled in: `{ sql, values, missing }`, the SQL with `?` markers."}],
  example: {"sql": "SELECT * FROM orders WHERE region = :region AND ordered_at >= :since AND amount >= :min_amount", "parameters": [{"name": "region", "label": "Region", "options": [{"value": "North"}, {"value": "South"}, {"value": "East"}, {"value": "West"}]}, {"name": "since", "label": "Since", "type": "date"}, {"name": "min_amount", "label": "Least amount", "type": "number", "optional": true}], "values": {"region": "North", "since": "2026-11-01"}},
});

export const smallMultiplesDoc = describeAppComponent<SmallMultiplesProps>()({
  name: "SmallMultiples",
  from: COMPONENTS,
  description: "One measure drawn once for each value of a column, as a grid of small charts with the same axes: a line per region where one chart with a line each would be a tangle. Panels are in order of size and share one y scale unless told otherwise, so a tall panel is a large value. The engine summarises each panel.",
  props: {
    type: "object",
    properties: {
      sourceId: {"type": "string", "description": "The source to ask."},
      sql: {"type": "string", "description": "A single read-only SELECT statement."},
      by: {"type": "string", "description": "One small chart for each value of this column, the largest first."},
      type: {"type": "string", "enum": ["line", "bar", "area", "scatter"], "description": "How each one is drawn: lines, bars, filled areas or points. Defaults to \"line\"."},
      x: {"type": "string", "description": "The column along the bottom of every panel."},
      xGrain: {"type": "string", "enum": ["minute", "hour", "day", "week", "month", "quarter", "year"], "description": "Group a date or time x column into buckets of this size."},
      y: {"type": "object", "description": "The one measure every panel shows.", "properties": {"column": {"type": "string"}, "aggregate": {"type": "string", "enum": ["sum", "avg", "min", "max", "count", "count_distinct", "median"]}, "label": {"type": "string"}}, "required": ["aggregate"]},
      maxPanels: {"type": "number", "description": "The most panels drawn. Defaults to 12; the component says when there were more."},
      sharedScale: {"type": "boolean", "description": "Every panel on one y scale (the default). `false` gives each its own, for comparing shapes only; the component then says heights do not compare."},
      panelHeight: {"type": "number", "description": "Each panel's height in pixels. Defaults to 140."},
      yFormat: {"type": "string", "enum": ["number", "percent", "currency"], "description": "How the y axis writes its numbers."},
      label: {"type": "string", "description": "What the set shows. Defaults to \"{measure} by {by}\"."},
      emptyMessage: {"type": "string", "description": "Shown when there is nothing to draw."},
      errorMessage: {"type": "string", "description": "Shown in place of the engine's error text."},
    },
    required: ["sourceId", "sql", "by", "x", "y"],
  },
  parts: [],
  callbacks: [{ prop: "onPointClick", description: "A point in a panel was pressed: the panel, its x and its value." }],
  example: {"sourceId": "demo", "sql": "SELECT * FROM orders", "by": "region", "x": "ordered_at", "xGrain": "month", "y": {"column": "amount", "aggregate": "sum", "label": "Sales"}, "yFormat": "currency"},
});

export const geoMapDoc = describeAppComponent<GeoMapProps>()({
  name: "GeoMap",
  from: COMPONENTS,
  description: "A measure by place: each shape of a map shaded by its value, from zero, on the theme's sequential ramp. The host brings the shapes as GeoJSON (countries, states, its own territories); the component ships no geography and fetches none. The engine groups and sums, the same numbers are in a table under the map, and values with no shape are named, never dropped silently.",
  props: {
    type: "object",
    properties: {
      sourceId: {"type": "string", "description": "The source to ask."},
      sql: {"type": "string", "description": "A single read-only SELECT statement."},
      nameProperty: {"type": "string", "description": "The feature property that names a shape, matched against the `region` column. Defaults to \"name\"."},
      region: {"type": "string", "description": "The column that says which shape a row belongs to."},
      map: {"type": "string", "description": "In place of `shapes`: the name of a map the host offers through `MapShapesProvider`."},
      projected: {"type": "boolean", "description": "The shapes are already drawn flat, x across and y down, as the Albers files of `us-atlas` are. Without it coordinates are longitude and latitude."},
      value: {"type": "object", "description": "What each shape is shaded by.", "properties": {"column": {"type": "string"}, "aggregate": {"type": "string", "enum": ["sum", "avg", "min", "max", "count", "count_distinct", "median"]}, "label": {"type": "string"}}, "required": ["aggregate"]},
      format: {"type": "string", "enum": ["number", "percent", "currency"], "description": "How values are written."},
      height: {"type": "number", "description": "The map's height in pixels. Defaults to 360."},
      label: {"type": "string", "description": "What the map shows, for assistive technology."},
      emptyMessage: {"type": "string", "description": "Shown when no row matches a shape."},
      errorMessage: {"type": "string", "description": "Shown in place of the engine's error text."},
    },
    required: ["sourceId", "sql", "region", "value"],
  },
  parts: [{ prop: "shapes", label: "The shapes", description: "A GeoJSON `FeatureCollection`: the host's own territories, or countries or states from a source it may use (the demo here uses `us-atlas` and `world-atlas`; in the playground set `region` to `country` and the query to `SELECT * FROM country_sales` for the world). Each feature is named by `nameProperty`.", required: true }],
  callbacks: [{ prop: "onRegionClick", description: "A place was pressed, on the map or in its table: its name and value." }],
  example: {"sourceId": "demo", "sql": "SELECT * FROM state_sales", "region": "state", "value": {"column": "sales", "aggregate": "sum", "label": "Sales"}, "format": "currency", "height": 420},
});

export const dateRangePickerDoc = describeAppComponent<DateRangePickerProps>()({
  name: "DateRangePicker",
  from: COMPONENTS,
  description: "A button that says the range in force and opens the ways to change it: the usual relative ranges, and \"Custom\", which shows a calendar drawn with the theme to press a first and a last day on, with the two days beside it to type. A relative range stays relative in a saved page. `dateRangeFilters(column, range)` turns the value into the filters every data component takes, with the whole last day included.",
  props: {
    type: "object",
    properties: {
      label: {"type": "string", "description": "What the range is of: \"Order date\"."},
      value: {"type": "object", "description": "A `preset`, or fixed days as ISO dates; neither means all time.", "properties": {"preset": {"type": "string", "enum": ["7d", "30d", "90d", "12m", "month", "quarter", "year"]}, "from": {"type": "string"}, "to": {"type": "string"}}},
      presets: {"type": "array", "items": {"type": "string"}, "description": "The presets offered, in this order. Defaults to all of them."},
      min: {"type": "string", "description": "The earliest day that may be picked, as an ISO date."},
      max: {"type": "string", "description": "The latest day that may be picked."},
      required: {"type": "boolean", "description": "Leave out \"All time\", for a view that must always have a range."},
      align: {"type": "string", "enum": ["start", "end"], "description": "Which edge of the button the panel lines up with."},
      disabled: {"type": "boolean"},
    },
    required: ["label"],
  },
  parts: [],
  callbacks: [{ prop: "onChange", description: "The range chosen: a preset, fixed days, or undefined for all time. Never called with days in the wrong order." }],
  example: {"label": "Order date", "value": {"preset": "30d"}},
});

export const exportButtonDoc = describeAppComponent<ExportButtonProps>()({
  name: "ExportButton",
  from: COMPONENTS,
  description: "Saves a query's whole result as a CSV file, with the filters, order and columns of the view it sits beside. The rows are streamed from the backend, so the file is not limited to what a grid has loaded; the backend's own row limit is the only one, and the button says when it was reached. While it runs it counts the rows and becomes Stop.",
  props: {
    type: "object",
    properties: {
      sourceId: {"type": "string", "description": "The source to ask."},
      sql: {"type": "string", "description": "A single read-only SELECT statement."},
      sorts: {"type": "array", "items": {"type": "object", "properties": {"column": {"type": "string"}, "desc": {"type": "boolean"}}}, "description": "The order of the rows in the file."},
      columns: {"type": "array", "items": {"type": "string"}, "description": "Only these columns, in this order."},
      name: {"type": "string", "description": "The file's name without its ending. Defaults to \"export\"."},
      label: {"type": "string", "description": "The button's words. Defaults to \"Download CSV\"."},
      variant: {"type": "string", "enum": ["default", "primary", "quiet"]},
      size: {"type": "string", "enum": ["sm", "md"]},
    },
    required: ["sourceId", "sql"],
  },
  parts: [],
  callbacks: [{ prop: "onExported", description: "The file was saved: how many rows it holds, whether the server's row limit cut it short, and its name." }],
  example: {"sourceId": "demo", "sql": "SELECT * FROM orders", "columns": ["id", "region", "channel", "amount"], "sorts": [{"column": "amount", "desc": true}], "name": "orders"},
});

export const treeTableDoc = describeAppComponent<TreeTableProps>()({
  name: "TreeTable",
  from: COMPONENTS,
  description: "Rows that hold other rows, to any depth: a chart of accounts, an organisation, a bill of materials. A tree grid: Right opens a row or steps into it, Left closes it or steps out to its parent, Up and Down move between rows. A row whose children the host has not fetched asks for them when opened. Past its `height` it scrolls under its headings and only the rows in view are in the page, so thousands of open rows cost what a screenful does. It sums and sorts nothing itself: a parent's totals are the host's to give.",
  props: {
    type: "object",
    properties: {
      label: {"type": "string", "description": "The table's name for assistive technology."},
      columns: {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "label": {"type": "string"}, "align": {"type": "string", "enum": ["start", "end"]}}, "required": ["id", "label"]}, "description": "The first column holds each row's name and is indented by its depth."},
      rows: {"type": "array", "items": {"type": "object"}, "description": "Each row: `id`, `cells` by column id, and `children` (rows) or `hasChildren` when they are not fetched yet."},
      expanded: {"type": "array", "items": {"type": "string"}, "description": "The ids of the open rows, when the host holds them."},
      defaultExpanded: {"type": "array", "items": {"type": "string"}, "description": "Open at first, when the table holds them."},
      height: {"type": "number", "description": "The most room it takes, in pixels. Past that it scrolls under its headings and draws only the rows in view. Defaults to 480."},
      rowHeight: {"type": "number", "description": "Each row's height in pixels. Defaults to 36."},
    },
    required: ["label", "columns", "rows"],
  },
  parts: [{ prop: "empty", label: "When there are no rows", description: "Shown in place of the table." }],
  callbacks: [
    { prop: "onExpandedChange", description: "Every change asked for, as the ids that would be open." },
    { prop: "onLoadChildren", description: "A row with `hasChildren` was opened: fetch its rows and pass the row again with `children`." },
    { prop: "onRowClick", description: "A row was chosen: Enter on it, or a press on its name." },
  ],
  example: {
    "label": "Chart of accounts",
    "columns": [{"id": "name", "label": "Account"}, {"id": "actual", "label": "Actual", "align": "end"}, {"id": "budget", "label": "Budget", "align": "end"}],
    "rows": [
      {"id": "revenue", "cells": {"name": "Revenue", "actual": "$1,240,000", "budget": "$1,180,000"}, "children": [
        {"id": "subscriptions", "cells": {"name": "Subscriptions", "actual": "$910,000", "budget": "$880,000"}, "children": [
          {"id": "team", "cells": {"name": "Team plan", "actual": "$540,000", "budget": "$500,000"}},
          {"id": "enterprise", "cells": {"name": "Enterprise plan", "actual": "$370,000", "budget": "$380,000"}},
        ]},
        {"id": "services", "cells": {"name": "Services", "actual": "$330,000", "budget": "$300,000"}},
      ]},
      {"id": "costs", "cells": {"name": "Costs", "actual": "$760,000", "budget": "$790,000"}, "children": [
        {"id": "people", "cells": {"name": "People", "actual": "$520,000", "budget": "$530,000"}},
        {"id": "hosting", "cells": {"name": "Hosting", "actual": "$240,000", "budget": "$260,000"}, "hasChildren": true},
      ]},
      {"id": "products", "cells": {"name": "Products (5,000)", "actual": "$1,240,000", "budget": "$1,180,000"}, "hasChildren": true},
    ],
    "defaultExpanded": ["revenue"],
  },
});

export const componentsAppComponents: AppComponentDoc[] = [themePickerDoc, codeEditorDoc, connectionBuilderDoc, modelLineageDoc, checksPanelDoc, objectInfoDoc, certificationBadgeDoc, itemControlsDoc, resizeHandleDoc, segmentedControlDoc, tabsDoc, dataTableDoc, selectionBarDoc, paginationDoc, confirmDialogDoc, statusBadgeDoc, comboboxDoc, popoverDoc, buttonDoc, dialogDoc, textFieldDoc, selectDoc, checkboxDoc, switchDoc, menuButtonDoc, noticeDoc, tooltipDoc, choiceCardsDoc, chipGroupDoc, permissionPromptDoc, toastProviderDoc, diffViewDoc, navBarDoc, loadingDoc, chartLoaderDoc, draftCardDoc, workingLineDoc, errorPageDoc, movingMarkDoc, breadcrumbsDoc, accordionDoc, avatarDoc, dataProfileDoc, boxPlotDoc, correlationMatrixDoc, tableCompareDoc, dataFreshnessDoc, queryHistoryDoc, queryParametersDoc, smallMultiplesDoc, geoMapDoc, dateRangePickerDoc, exportButtonDoc, treeTableDoc];

/** A component's reference page, as Markdown: what it is for, its props, the parts a host supplies and an example. */
export function appComponentMarkdown(doc: AppComponentDoc): string {
  const required = new Set(doc.props.required ?? []);
  const typeOf = (schema: PropSchema): string => (schema.enum ? schema.enum.map((v) => JSON.stringify(v)).join(" | ") : schema.type === "array" ? `${schema.items ? typeOf(schema.items) : "unknown"}[]` : (schema.type ?? "object"));
  const cell = (text = "") => text.replace(/[\\|]/g, "\\$&").replace(/\n/g, " ");
  const lines = [`# ${doc.name}`, "", `\`import { ${doc.name} } from "${doc.from}";\``, "", doc.description, ""];
  const props = Object.entries(doc.props.properties);
  if (props.length > 0) {
    lines.push("## Props", "", "| Prop | Type | Required | What it is |", "|---|---|---|---|");
    for (const [name, schema] of props) lines.push(`| \`${name}\` | ${cell(typeOf(schema))} | ${required.has(name) ? "yes" : ""} | ${cell(schema.description)} |`);
    lines.push("");
  }
  if (doc.parts.length > 0) {
    lines.push("## Parts the host supplies", "", "Props that take code. Each is optional unless marked; the component leaves out what it needs it for.", "");
    for (const part of doc.parts) lines.push(`- \`${part.prop}\`${part.required ? " (required)" : ""}: **${part.label}.** ${part.description}`);
    lines.push("");
  }
  if (doc.callbacks.length > 0) {
    lines.push("## Callbacks", "");
    for (const callback of doc.callbacks) lines.push(`- \`${callback.prop}\`: ${callback.description}`);
    lines.push("");
  }
  lines.push("## Example", "", "```tsx", appComponentCode(doc, doc.example, doc.parts.filter((p) => p.required || p.on).map((p) => p.prop)), "```", "");
  return lines.join("\n");
}

/** The JSX for a component with these plain props and these parts switched on: what a page shows as its code. */
export function appComponentCode(doc: AppComponentDoc, props: Record<string, unknown>, parts: string[]): string {
  const attribute = (name: string, value: unknown) =>
    value === true ? name : typeof value === "string" ? `${name}=${JSON.stringify(value)}` : `${name}={${JSON.stringify(value)}}`;
  const attributes = [
    ...Object.entries(props)
      .filter(([, value]) => value !== undefined && value !== false && !(Array.isArray(value) && value.length === 0))
      .map(([name, value]) => attribute(name, value)),
    ...partAttributes(doc.parts.filter((part) => parts.includes(part.prop)).map((part) => part.prop)),
    ...doc.callbacks.map((callback) => `${callback.prop}={…}`),
  ];
  const oneLine = `<${[doc.name, ...attributes].join(" ")} />`;
  return oneLine.length <= 100 ? oneLine : [`<${doc.name}`, ...attributes.map((a) => `  ${a}`), "/>"].join("\n");
}

/** `prop={prop}` for each part on; an entry of an object prop goes inside it (`replyActions={{ ...replyActions, help }}`). */
function partAttributes(on: string[]): string[] {
  const order: string[] = [];
  const entries = new Map<string, { whole: boolean; keys: string[] }>();
  for (const path of on) {
    const [prop, ...rest] = path.split(".");
    if (!prop) continue;
    let entry = entries.get(prop);
    if (!entry) {
      entry = { whole: false, keys: [] };
      entries.set(prop, entry);
      order.push(prop);
    }
    if (rest.length === 0) entry.whole = true;
    else entry.keys.push(rest.join("."));
  }
  return order.map((prop) => {
    const { whole, keys } = entries.get(prop)!;
    if (keys.length === 0) return `${prop}={${prop}}`;
    return `${prop}={{ ${[...(whole ? [`...${prop}`] : []), ...keys].join(", ")} }}`;
  });
}
