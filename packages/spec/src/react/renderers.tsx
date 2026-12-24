import {
  Chart,
  type ChartGrain,
  type ColumnFormat,
  type ChartMeasure,
  type ChartType,
  type ChartNote,
  DataGrid,
  type LegendPlacement,
  type PivotDimension,
  type PivotMeasure,
  type ValueMap,
  PivotTable,
  QueryResult,
  chartHeading,
  label,
  measureOutputs,
  readValueMap,
} from "@surfaces-ui/components";
import { type ChartBand, type ChartReference, type FilterInit, type FilterSpec, type GridBar, type GridColumns, type GridRule, type GridSort, type ResultView, type SortSpec, chosenValues, filtersExcept, filtersFromSpec, filtersToSpec, sortsFromSpec, sortsToSpec, toggleValueFilter } from "@surfaces-ui/components";
import { type ComponentProps, type CSSProperties, type ReactNode, createElement, useCallback, useEffect, useContext, useId, useRef, useState } from "react";
import { basicsCatalog } from "../basics.js";
import { rowSizes } from "../layout.js";
import { spaceAttributes } from "./layout.js";
import { type ComponentRenderer, type RenderProps, WaitingOn, choiceName, useAuthoring, useRequiredInputs } from "./Surface.js";
import { HeadedCharts } from "./headed.js";
import { Drawing, RunAlert, queryFailed, refreshing, useRunControl } from "./operations.js";
import { formRenderers, waitable } from "./forms.js";
import { renderIcon } from "./icon.js";
import { moreRenderers, withDoubled } from "./more.js";
import { recordRenderers } from "./records.js";

const text = (value: unknown): string => (value == null ? "" : typeof value === "object" ? "" : String(value));

/**
 * Draws a data component with the filters an agent gave it. Filters that do
 * not make sense are reported in place of the component: showing unfiltered
 * data under a filter that was asked for would mislead.
 */
/**
 * A chart in a surface. What the chart has to say to whoever made it (advice on its shape, a `values` map it could not
 * read) is not for its reader: it goes to the agent as a note on the chart, and shows in place only where the viewer is
 * the page's author (`SurfaceView`'s `authoring`).
 */
function SurfaceChart({ componentId, reportContext, ...chart }: ComponentProps<typeof Chart> & { componentId: string; reportContext: RenderProps["reportContext"] }) {
  const authoring = useAuthoring();
  const told = useCallback(
    (notes: ChartNote[]) =>
      reportContext({
        kind: "advice.chart",
        summary: `Advice on chart "${componentId}", not an error (the surface is valid and the reader does not see it): ${notes.map((note) => `${note.message}${note.instead ? ` Better: ${note.instead}` : ""}`).join(" ")}`,
        subject: { rules: notes.map((note) => note.rule) },
      }),
    [componentId, reportContext],
  );
  // A chart with no `title`, and no heading above it on the page, is drawn with a heading worked out from its columns (a
  // `label` names the chart for a screen reader and is not a heading), and the author is told (never the reader): the heading
  // they would write says more. `title: ""` says none.
  const headed = useContext(HeadedCharts).has(componentId);
  const unnamed = chart.title === undefined && !headed;
  const heading = unnamed ? chartHeading({ measures: measureOutputs(chart.y).map((o) => o.label), x: chart.x, xTitle: chart.xTitle, xGrain: chart.xGrain, splitBy: chart.splitBy, type: chart.type }) : undefined;
  // Told once for each heading, though the host's callback is a new function on every render.
  const toldOf = useRef("");
  useEffect(() => {
    if (heading === undefined || toldOf.current === `${componentId}\n${heading}`) return;
    toldOf.current = `${componentId}\n${heading}`;
    reportContext({
      kind: "advice.chart",
      summary: `Advice on chart "${componentId}", not an error (the surface is valid and the reader does not see it): It has no title: readers see "${heading}", made from its columns. Better: a \`title\` that says what it shows.`,
      subject: { rules: ["no-title"] },
    });
  }, [componentId, heading, reportContext]);
  return <Chart {...chart} title={chart.title ?? heading} advice={authoring ? true : undefined} onAdvice={told} />;
}

/** A chart's expected range, when both of its columns are named. */
function isBand(value: unknown): value is ChartBand {
  return typeof value === "object" && value !== null && typeof (value as ChartBand).lower === "string" && typeof (value as ChartBand).upper === "string";
}

/** What a component that waits on a choice, or whose filters cannot be read, says in its place, and the word it gives the agent. */
export interface FilterWaiting {
  /** The words a reader sees while nothing is chosen: the component's own `emptyMessage`, when it has one. */
  message?: string;
  componentId?: string;
  reportContext?: RenderProps["reportContext"];
}

/**
 * A table, chart or number that depends on a choice nobody has made yet stands quiet in its place: one plain sentence,
 * with nothing about columns or paths in it. What the author should know (which path nothing writes yet) goes to the
 * agent as a note, never to the reader.
 */
function FilterWait({ gap, at, reason, waiting }: { gap?: FilterSpec; at?: number; reason?: string; waiting?: FilterWaiting }) {
  const drawing = useContext(Drawing);
  const { componentId = drawing, reportContext } = waiting ?? {};
  // Where the control being waited on is known and has a label, the line names it: "Choose supplier first".
  const surface = useContext(WaitingOn);
  const spec = surface && componentId !== undefined && at !== undefined ? (surface.components[componentId] as { filters?: { column?: string; values?: unknown[] }[] } | undefined)?.filters?.[at] : undefined;
  // A list that is not the component's own (the filters of a comparison) is not looked up by place.
  const raw = spec && spec.column === gap?.column ? spec.values : undefined;
  const path = raw?.map((v) => (v !== null && typeof v === "object" ? (v as { "@path"?: unknown })["@path"] : undefined)).find((p): p is string => typeof p === "string");
  const name = surface && path ? choiceName(surface, path) : "";
  const told = useRef("");
  const said = gap ? `its filter on ${gap.column} has no value yet` : `its filters could not be read: ${reason}`;
  useEffect(() => {
    if (!reportContext || told.current === said) return;
    told.current = said;
    reportContext({
      kind: "advice.filter",
      summary: `Advice on "${componentId}", not an error (the reader sees a quiet line): ${said}.${gap ? " Fine until a choice is made; if nothing writes that path, drop the filter." : ""}`,
    });
  }, [said, gap, componentId, reportContext]);
  return (
    <p className="sf-surface-waiting" role="note" data-waiting-filter={gap ? "" : undefined}>
      {gap ? waiting?.message || (name ? label("surface.chooseFirst", { name }) : label("surface.waiting")) : label("surface.unavailable")}
    </p>
  );
}

export function withFilters(value: unknown, draw: (filters: FilterInit[] | undefined) => ReactNode, waiting?: FilterWaiting): ReactNode {
  if (!Array.isArray(value)) return draw(undefined);
  // A value bound to the data model that is not there yet (nothing chosen, a route with no id): wait quietly rather than query with a gap.
  const gap = (value as FilterSpec[]).find((spec) => spec?.values?.some((v) => v == null || typeof v === "object"));
  if (gap) return <FilterWait gap={gap} at={(value as FilterSpec[]).indexOf(gap)} waiting={waiting} />;
  try {
    return draw(filtersFromSpec(value as FilterSpec[]));
  } catch (error) {
    return <FilterWait reason={error instanceof Error ? error.message : "unreadable"} waiting={waiting} />;
  }
}

/** State that starts from, and is reset by, a value set from outside, and that a person can then change. */
function useSettable<T>(given: T | undefined, fallback: T): [T, (next: T) => void] {
  const [state, setState] = useState<T>(given ?? fallback);
  const key = JSON.stringify(given ?? null);
  useEffect(() => {
    if (given !== undefined) setState(given);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [state, setState];
}

const BADGE_TONES: readonly string[] = ["neutral", "info", "success", "warning", "danger"];
const stringsOf = (value: unknown): Record<string, string> | undefined => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string");
  return entries.length ? Object.fromEntries(entries) : undefined;
};

/** A grid's `formats` as the component takes them: a bare kind, or `{ format, currency, decimals, labels, tones }`. */
function gridFormats(value: unknown): Record<string, ColumnFormat> | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const formats: Record<string, ColumnFormat> = {};
  for (const [column, given] of Object.entries(value)) {
    // "words" is a bare name for text shown as words (`IN_PROGRESS` as "In progress"), which is the text format with `words`.
    if (given === "words") formats[column] = { kind: "text", words: true };
    else if (typeof given === "string") formats[column] = { kind: given as ColumnFormat["kind"] };
    else if (given !== null && typeof given === "object") {
      const { format, currency, decimals, labels, tones, values, words: wordy } = given as { format?: ColumnFormat["kind"]; currency?: string; decimals?: number; labels?: unknown; tones?: unknown; values?: unknown; words?: unknown };
      // A map bound from the data model is read when drawn: what is usable is used, and a malformed one draws the column without it.
      const shown = readValueMap(values).map;
      const words = stringsOf(labels);
      const colours = stringsOf(tones);
      const known = colours && Object.fromEntries(Object.entries(colours).filter(([, tone]) => BADGE_TONES.includes(tone)));
      if (format) formats[column] = { kind: format, ...(currency ? { currency } : {}), ...(decimals !== undefined ? { decimals } : {}), ...(words ? { labels: words } : {}), ...(known && Object.keys(known).length ? { tones: known as NonNullable<ColumnFormat["tones"]> } : {}), ...(shown ? { values: shown } : {}), ...(wordy === true ? { words: true } : {}) };
    }
  }
  return formats;
}

/**
 * A catalog `columns.hidden` is what the author left out of the page, which a person cannot bring back; what a person
 * hides themselves is the grid's own state. These split a catalog `columns` into the two, and join them again for
 * what is reported back, in the catalog's own shape.
 */
function splitColumns(columns: GridColumns | undefined): { person: GridColumns | undefined; leftOut: string[] } {
  if (!columns) return { person: undefined, leftOut: [] };
  const { hidden, ...person } = columns;
  return { person, leftOut: Array.isArray(hidden) ? hidden.filter((name): name is string => typeof name === "string") : [] };
}
function joinColumns(person: GridColumns, leftOut: string[]): GridColumns {
  const hidden = [...new Set([...leftOut, ...(person.hidden ?? [])])];
  const { hidden: _own, ...rest } = person;
  return hidden.length ? { ...rest, hidden } : rest;
}

function DataGridView({
  props,
  filters,
  reportControls,
  opens,
  choose,
  componentId,
  reportContext,
}: {
  props: Record<string, unknown>;
  filters: FilterInit[] | undefined;
  reportControls: RenderProps["reportControls"];
  componentId: string;
  reportContext: RenderProps["reportContext"];
  opens?: (key: string) => void;
  /** Writes the chosen row's key (null clears it) where `select` points, and says so to the agent. */
  choose?: (key: string | null, rowKey: string) => void;
}) {
  const rowKey = text(props.rowKey);
  const [sorts, setSortsState] = useSettable<GridSort[]>(Array.isArray(props.sorts) ? sortsFromSpec(props.sorts as SortSpec[]) : undefined, []);
  // The author's `columns.hidden` is left out of the page for good; the state holds only what a person hides.
  const { person, leftOut } = splitColumns(props.columns as GridColumns | undefined);
  const [columns, setColumnsState] = useSettable<GridColumns>(person, {});
  // A person's changes are reported in catalog form, so the host and the agent see them.
  const setSorts = (next: GridSort[]) => {
    setSortsState(next);
    reportControls({ sorts: sortsToSpec(next), columns: joinColumns(columns, leftOut) });
  };
  const setColumns = (next: GridColumns) => {
    setColumnsState(next);
    reportControls({ sorts: sortsToSpec(sorts), columns: joinColumns(next, leftOut) });
  };
  // The chosen key, as the data model holds it. A missing or cleared value is no row.
  const chosen = props.select == null || typeof props.select === "object" ? null : String(props.select);
  const paged = props.mode === "pages" || (props.mode !== "scroll" && typeof props.pageSize === "number");
  // A table that is the page's main content shows a good page of rows, not the handful that suits a small one: an author's size under 20 is kept only where the table sits beside other content.
  const surface = useContext(WaitingOn);
  const siblings = surface && Object.values(surface.components).find((other) => ((other as Record<string, unknown>).children as unknown[] | undefined)?.includes(componentId));
  const beside = siblings !== undefined && /^(Row|Grid)$/.test(siblings.component) && ((siblings as Record<string, unknown>).children as unknown[]).length > 1;
  const wanted = typeof props.pageSize === "number" ? props.pageSize : undefined;
  const pageSize = paged && !beside && (wanted ?? 0) < 20 ? 25 : wanted;
  // Nor is it held to a height of its own: a page of rows is drawn whole, not in a box that shows a few of them with the window empty below.
  const height = paged && !beside ? undefined : typeof props.height === "number" ? props.height : undefined;
  return (
    <DataGrid
      sourceId={text(props.sourceId)}
      notBefore={text(props.notBefore) || undefined}
      sql={text(props.sql)}
      mode={paged ? "pages" : "scroll"}
      pageSize={pageSize}
      footer={props.footer === false ? false : undefined}
      summary={props.summary === false ? false : undefined}
      formats={gridFormats(props.formats)}
      rowKey={rowKey || undefined}
      selectedKey={choose ? chosen : undefined}
      onSelectedKeyChange={choose && rowKey ? (key) => choose(key, rowKey) : undefined}
      height={height}
      label={text(props.label) || undefined}
      filters={filters}
      sorts={sorts}
      onSortsChange={setSorts}
      columns={columns}
      leftOut={leftOut}
      onColumnsChange={setColumns}
      onAdvice={(notes) =>
        // What the table's author should know (a rule that marks every row, monthly dates written as days) goes to the agent, never to the reader.
        reportContext({
          kind: "advice.grid",
          summary: `Advice on table "${componentId}", not an error (the surface is valid and the reader does not see it): ${notes.map((note) => `${note.message}${note.instead ? ` Better: ${note.instead}` : ""}`).join(" ")}`,
          subject: { rules: notes.map((note) => note.rule) },
        })
      }
      rules={Array.isArray(props.rules) ? (props.rules as GridRule[]) : undefined}
      bars={Array.isArray(props.bars) ? (props.bars as GridBar[]) : undefined}
      emptyMessage={text(props.emptyMessage) || undefined}
      errorMessage={text(props.errorMessage) || undefined}
      onError={queryFailed(props)}
      onRowClick={
        rowKey && opens
          ? (row) => {
              const key = row[rowKey];
              // Pressing the chosen row again clears the choice and opens nothing.
              if (key != null && !(choose && chosen === String(key))) opens(typeof key === "bigint" ? key.toString() : String(key));
            }
          : undefined
      }
    />
  );
}

const JUSTIFY: Record<string, string> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  spaceBetween: "space-between",
  spaceAround: "space-around",
  spaceEvenly: "space-evenly",
  stretch: "stretch",
};
const ALIGN: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
const VARIANT_TAG: Record<string, string> = { h1: "h2", h2: "h3", h3: "h4", h4: "h5", h5: "h6", body: "p", caption: "p" };

function flex(props: Record<string, unknown>): CSSProperties {
  return { justifyContent: JUSTIFY[text(props.justify)] ?? "flex-start", alignItems: ALIGN[text(props.align)] ?? "stretch" };
}

/** The names of the inputs still to fill, one after another: "(required)" and a closing colon or full stop dropped, three at most. */
function needed(labels: string[]): string {
  const names = labels.map((label) => label.replace(/\s*\((?:required|optional)\)\s*$/i, "").replace(/[.:]+$/, "").trim()).filter(Boolean);
  return names.length === 0 ? "a field above" : names.length > 3 ? `${names.slice(0, 3).join(" · ")} · ${names.length - 3} more` : names.join(" · ");
}

/**
 * A Button. With `requires` it waits for the inputs named: while one is missing or wrong it is marked unavailable but
 * can still be reached and pressed, and a press then sends nothing, has each input say what is wrong and moves to
 * the first, so a person is never left guessing why nothing happened.
 */
function ButtonView({ props, component, child, dispatch }: RenderProps) {
  const required = useRequiredInputs(props.requires);
  const pressed = useRef<HTMLButtonElement>(null);
  const waits = Array.isArray(props.requires) && props.requires.length > 0;
  // The step a waiting Button closes (the nearest container around it that holds inputs): when every input in it is
  // required it says so once and the marks beside the fields are left off. Watched, since a field may come and go.
  useEffect(() => {
    const here = pressed.current;
    if (!waits || !here) return;
    const inputs = ".sf-a2-field, .sf-a2-choice[data-bound]";
    let scope = here.parentElement;
    while (scope && !scope.querySelector(inputs)) scope = scope.parentElement;
    if (!scope || scope.classList.contains("sf-surface")) return;
    const step = scope;
    const check = () => {
      const all = step.querySelectorAll(inputs).length > 1 && !step.querySelector("[data-optional]");
      // One scheme: a page whose own words already say every field is required needs no line, and one that wrote "(required)" itself keeps a mark on each.
      const words = [...(step.closest(".sf-surface") ?? step).querySelectorAll(".sf-a2-text, .sf-markdown, .sf-form-label, .sf-fieldbox-label")].map((e) => (e.localName === "label" ? e.firstChild : e)?.textContent).join("\n");
      const said = /\b(all|every)\b[^.\n]*\brequired\b/i.test(words);
      if (all && (said || !/required/i.test(words))) step.setAttribute("data-all-required", said ? "" : label("form.allRequired"));
      else step.removeAttribute("data-all-required");
    };
    check();
    const watch = new MutationObserver(check);
    watch.observe(step, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      step.removeAttribute("data-all-required");
    };
  }, [waits]);
  const [told, setTold] = useState(false);
  const needsId = useId();
  const waiting = required.waiting.length > 0;
  // An operation this button ran (`run`): while it is out the button is marked unavailable and says it is working.
  const run = useRunControl(component.id);
  const runs = (component.action as { functionCall?: { "@call"?: unknown } } | undefined)?.functionCall?.["@call"] === "run";
  const button = (
    <button
      ref={pressed}
      type="button"
      className="sf-button sf-a2-button"
      data-variant={text(props.variant) || "default"}
      aria-disabled={waiting || run.working || undefined}
      aria-describedby={waiting ? needsId : undefined}
      data-working={run.working || undefined}
      onClick={() => {
        if (run.working) return;
        if (waiting) {
          setTold(true);
          required.show();
          return;
        }
        dispatch(component.action);
      }}
    >
      {child(component.child)}
      {run.working && <span className="sf-a2-button-working">{run.workingWords}</span>}
    </button>
  );
  // One that waits for inputs says under itself which are still needed, so a button that looks unavailable never leaves a
  // person guessing. The box is there whenever it names inputs, so it does not appear and disappear under their focus.
  const names = Array.isArray(props.requires) && props.requires.length > 0;
  return (
    <>
      {/* A button that runs an operation keeps what the server said under it, in one box, so nothing beside it moves. */}
      {runs ? (
        <span className="sf-run-control">
          {button}
          <RunAlert run={run} />
        </span>
      ) : names ? (
        <span className="sf-a2-button-wrap">
          {button}
          {waiting && (
            <span id={needsId} className="sf-a2-button-needs">
              {`Still needed: ${needed(required.waiting.map((field) => field.label))}`}
            </span>
          )}
        </span>
      ) : (
        button
      )}
      {waiting && told && (
        <span className="sf-visually-hidden" role="status">
          {required.waiting.length === 1 ? `Nothing was sent. ${required.waiting[0]!.problem}` : `Nothing was sent. ${required.waiting.length} fields need attention: ${required.waiting.map((field) => field.label).join(", ")}.`}
        </span>
      )}
    </>
  );
}

function TabsView({ props, child }: RenderProps) {
  const tabs = (props.tabs as { title: unknown; child: unknown }[]) ?? [];
  const [active, setActive] = useState(0);
  const id = useId();
  const current = Math.min(active, tabs.length - 1);
  return (
    <div className="sf-a2-tabs">
      <div className="sf-segmented sf-a2-tablist" role="tablist" data-thumb="off">
        {tabs.map((tab, index) => (
          <button
            key={index}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={index === current}
            aria-controls={`${id}-panel`}
            className="sf-segment"
            data-checked={index === current || undefined}
            onClick={() => setActive(index)}
          >
            {text(tab.title)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${current}`}>
        {child(tabs[current]?.child)}
      </div>
    </div>
  );
}

/** React implementations of the analytics catalog. Data components need a DataSourceProvider above the surface. */
export const analyticsRenderers: Record<string, ComponentRenderer> = {
  Text: ({ props }) => {
    const variant = text(props.variant) || "body";
    return createElement(VARIANT_TAG[variant] ?? "p", { className: "sf-a2-text", "data-variant": variant }, text(props.text));
  },
  Row: ({ props, component, children, idle, peer }) => {
    const drawn = children(component.children);
    // A cell whose region holds nothing yet gives its share away (the stylesheet closes it).
    const held = (index: number) => Array.isArray(component.children) && idle?.(component.children[index]) === true;
    // How each child is sized, when there is exactly one valid size for each; that wins over `widths`.
    const sizes = rowSizes(props.sizes, drawn.length);
    // A share per child, when there is exactly one for each; anything else leaves them equal.
    const widths = !sizes && Array.isArray(props.widths) && props.widths.length === drawn.length && props.widths.every((w) => typeof w === "number" && w > 0) ? (props.widths as number[]) : undefined;
    return withDoubled(
      component,
      peer,
      <div className="sf-a2-row" data-arrange-container style={flex(props)} data-widths={widths ? true : undefined} data-sizes={sizes ? true : undefined} {...spaceAttributes(props, { gap: true, padding: true })} data-wrap={props.wrap === false ? "false" : undefined}>
        {sizes
          ? drawn.map((node, i) => {
              const size = sizes[i]!;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a row's cells are its children in order.
                <div key={i} className="sf-a2-row-cell" data-size={typeof size === "string" ? size : "fixed"} style={typeof size === "string" ? undefined : ({ "--sf-row-cell-size": `${size.fixed}px` } as CSSProperties)}>
                  {node}
                </div>
              );
            })
          : widths
            ? drawn.map((node, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a row's cells are its children in order.
                <div key={i} className="sf-a2-row-cell" style={held(i) ? { flex: "0 0 0" } : ({ "--sf-row-share": widths[i] } as CSSProperties)}>
                  {node}
                </div>
              ))
            : drawn}
      </div>,
    );
  },
  Column: ({ props, component, children, idle, peer }) =>
    withDoubled(
      component,
      peer,
      <div className="sf-a2-column" style={flex(props)} data-idle={idle?.(component.id) || undefined} {...spaceAttributes(props, { gap: true, padding: true })}>
        {children(component.children)}
      </div>,
    ),
  Card: ({ props, component, child, idle }) => (
    <div className="sf-a2-card" data-idle={idle?.(component.id) || undefined} {...spaceAttributes(props, { padding: true })}>
      {child(component.child)}
    </div>
  ),
  Icon: renderIcon,
  Divider: ({ props }) => <hr className="sf-a2-divider" data-axis={text(props.axis) || "horizontal"} />,
  Tabs: (renderProps) => <TabsView {...renderProps} />,
  Button: (renderProps) => <ButtonView {...renderProps} />,
  Stat: ({ props }) => (
    <div className="sf-a2-stat">
      <span className="sf-a2-stat-label">{text(props.label)}</span>
      <span className="sf-a2-stat-value">{text(props.value)}</span>
      {props.delta != null && (
        <span className="sf-a2-stat-delta" data-tone={text(props.tone) || "neutral"}>
          {text(props.delta)}
        </span>
      )}
    </div>
  ),
  KeyValue: ({ props }) => (
    <dl className="sf-a2-keyvalue">
      {((props.items as { label: unknown; value: unknown }[]) ?? []).map((item, index) => (
        <div key={index}>
          <dt>{text(item.label)}</dt>
          <dd>{text(item.value)}</dd>
        </div>
      ))}
    </dl>
  ),
  Badge: ({ props }) => (
    <span className="sf-a2-badge" data-tone={text(props.tone) || "neutral"}>
      {text(props.text)}
    </span>
  ),
  Progress: ({ props }) => {
    const max = Number(props.max ?? 100) || 100;
    const value = Math.max(0, Math.min(max, Number(props.value) || 0));
    return (
      <div className="sf-a2-progress">
        {props.label != null && <span>{text(props.label)}</span>}
        <progress value={value} max={max} aria-label={text(props.label) || "Progress"} />
        <span className="sf-a2-progress-value">{Math.round((value / max) * 100)}%</span>
      </div>
    );
  },
  DataGrid: waitable(refreshing(({ props, component, dispatch, reportControls, setData, reportContext }) =>
    withFilters(props.filters, (filters) => (
      <DataGridView
        props={props}
        filters={filters}
        reportControls={reportControls}
        componentId={component.id}
        reportContext={reportContext}
        opens={component.action != null ? (key) => dispatch(component.action, { key }) : undefined}
        choose={
          component.select != null
            ? (key, column) => {
                setData(component.select, key);
                reportContext({
                  kind: "row.selected",
                  summary: key === null ? `Pressed the chosen row again in the table: no row is chosen now.` : `Chose the row where ${column} is ${key} in the table.`,
                  subject: { column, value: key },
                });
              }
            : undefined
        }
      />
    ), { message: text(props.emptyMessage) || undefined, componentId: component.id, reportContext })), "select"),
  Chart: refreshing(({ props, component, setData, dispatch, reportContext }) => {
    const x = text(props.x);
    // A chart that filters the page: a click writes to the shared list, and the chart leaves out filters on its own column so the clicked bars stay.
    const selects = component.select != null && !props.xGrain && !props.xBins && x !== "";
    const shared = Array.isArray(props.select) ? (props.select as FilterSpec[]) : [];
    const own = selects && Array.isArray(props.filters) ? filtersExcept(props.filters as FilterSpec[], x) : props.filters;
    const clicked =
      selects || component.action != null
        ? (point: { x: string | number | null; series: string }) => {
            if (point.x == null) return;
            if (selects) {
              const next = toggleValueFilter(shared, x, point.x);
              setData(component.select, next);
              const chosen = chosenValues(next, x);
              const on = chosen.some((v) => String(v) === String(point.x));
              reportContext({
                kind: "point.selected",
                summary: on
                  ? `Clicked ${point.x} in the chart: the page is filtered to ${x} ${chosen.length === 1 ? "is" : "is one of"} ${chosen.join(", ")}.`
                  : `Clicked ${point.x} in the chart again: ${point.x} is taken out of the filter on ${x}${chosen.length === 0 ? ", which is now cleared" : ""}.`,
                subject: { column: x, value: point.x, series: point.series, filters: next },
              });
            }
            if (component.action != null) dispatch(component.action, { column: x, value: String(point.x), series: point.series });
          }
        : undefined;
    return withFilters(own, (filters) => (
      <SurfaceChart
        componentId={component.id}
        reportContext={reportContext}
        filters={filters}
        values={props.values as ValueMap | undefined}
        words={props.words === true}
        sourceId={text(props.sourceId)}
        notBefore={text(props.notBefore) || undefined}
        sql={text(props.sql)}
        type={text(props.type) as ChartType}
        x={x}
        y={(props.y as ChartMeasure[]) ?? []}
        xGrain={(text(props.xGrain) || undefined) as ChartGrain | undefined}
        xBins={typeof props.xBins === "number" ? props.xBins : undefined}
        splitBy={text(props.splitBy) || undefined}
        stacked={props.stacked === true}
        colorBy={props.colorBy === "category" || props.colorBy === "series" ? props.colorBy : undefined}
        horizontal={props.horizontal === true}
        sort={props.sort === "x" || props.sort === "value" ? props.sort : undefined}
        legend={(text(props.legend) || undefined) as LegendPlacement | undefined}
        xTitle={text(props.xTitle) || undefined}
        yTitle={text(props.yTitle) || undefined}
        yRightTitle={text(props.yRightTitle) || undefined}
        references={Array.isArray(props.references) ? (props.references as ChartReference[]) : undefined}
        title={typeof props.title === "string" ? props.title : undefined}
        caption={text(props.caption) || undefined}
        summary={props.summary === true}
        band={isBand(props.band) ? props.band : undefined}
        yFormat={props.yFormat === "number" || props.yFormat === "compact" || props.yFormat === "currency" || props.yFormat === "percent" ? props.yFormat : undefined}
        unit={text(props.unit) || undefined}
        valueLabels={props.valueLabels === "auto" || props.valueLabels === "none" || props.valueLabels === "all" ? props.valueLabels : undefined}
        height={typeof props.height === "number" ? props.height : 300}
        label={text(props.label) || undefined}
        onPointClick={clicked}
        chosen={selects ? chosenValues(shared, x) : undefined}
        emptyMessage={text(props.emptyMessage) || undefined}
        errorMessage={text(props.errorMessage) || undefined}
        onError={queryFailed(props)}
      />
    ));
  }),
  PivotTable: refreshing(({ props }) => withFilters(props.filters, (filters) => (
    <PivotTable
      filters={filters}
      sourceId={text(props.sourceId)}
      notBefore={text(props.notBefore) || undefined}
      sql={text(props.sql)}
      rows={(props.rows as PivotDimension[]) ?? []}
      columns={(props.columns as PivotDimension[]) ?? []}
      measures={(props.measures as PivotMeasure[]) ?? []}
      totals={props.totals !== false}
      height={typeof props.height === "number" ? props.height : 360}
      label={text(props.label) || undefined}
      emptyMessage={text(props.emptyMessage) || undefined}
      errorMessage={text(props.errorMessage) || undefined}
      onError={queryFailed(props)}
    />
  ))),
  QueryResult: refreshing(({ props, reportControls }) =>
    withFilters(props.filters, (filters) => {
      const { person, leftOut } = splitColumns(props.columns as GridColumns | undefined);
      return (
      <QueryResult
        sourceId={text(props.sourceId)}
        notBefore={text(props.notBefore) || undefined}
        sql={text(props.sql)}
        height={typeof props.height === "number" ? props.height : 400}
        view={(text(props.view) || undefined) as ResultView | undefined}
        filters={filters}
        sorts={Array.isArray(props.sorts) ? sortsFromSpec(props.sorts as SortSpec[]) : undefined}
        columns={person}
        leftOut={leftOut}
        onControlsChange={(c) => reportControls({ view: c.view, filters: filtersToSpec(c.filters), sorts: sortsToSpec(c.sorts), columns: joinColumns(c.columns, leftOut) })}
        emptyMessage={text(props.emptyMessage) || undefined}
        errorMessage={text(props.errorMessage) || undefined}
        onError={queryFailed(props)}
      />
      );
    })),
  ...moreRenderers,
  ...formRenderers,
  ...recordRenderers,
};

/** The renderers of the basic components (`basicsCatalog`): the same functions `analyticsRenderers` draws them with. */
export const basicsRenderers: Record<string, ComponentRenderer> = Object.fromEntries(basicsCatalog.names.map((name) => [name, analyticsRenderers[name]!]));

/** The renderers of `appCatalog`: the basics and the record components. */
export const appRenderers: Record<string, ComponentRenderer> = { ...basicsRenderers, ...recordRenderers };
