import {
  Callout,
  Markdown,
  Chart,
  type ChartGrain,
  type ChartMeasure,
  type ChartType,
  DataGrid,
  type LegendPlacement,
  type PivotDimension,
  type PivotMeasure,
  PivotTable,
  QueryResult,
  FURNITURE_LAYOUTS,
  label,
  Masthead,
  SectionHead,
} from "@surfaces-ui/components";
import { type ChartBand, type ChartReference, type FilterInit, type FilterSpec, type GridBar, type GridColumns, type GridRule, type GridSort, type ResultView, type SortSpec, chosenValues, filtersExcept, filtersFromSpec, filtersToSpec, sortsFromSpec, sortsToSpec, toggleValueFilter } from "@surfaces-ui/components";
import { type CSSProperties, type ReactNode, createElement, isValidElement, useEffect, useId, useState, useContext, useLayoutEffect, useRef } from "react";
import { basicsCatalog } from "../basics.js";
import { rowSizes } from "../layout.js";
import { spaceAttributes } from "./layout.js";
import { type ComponentRenderer, type RenderProps, useRequiredInputs } from "./Surface.js";
import { FilterWaitingContext, RunAlert, queryFailed, refreshing, useRunControl } from "./operations.js";
import { formRenderers } from "./forms.js";
import { renderIcon } from "./icon.js";
import { moreRenderers } from "./more.js";
import { recordRenderers } from "./records.js";

const text = (value: unknown): string => (value == null ? "" : typeof value === "object" ? "" : String(value));

/**
 * Draws a data component with the filters an agent gave it. Filters that do
 * not make sense are reported in place of the component: showing unfiltered
 * data under a filter that was asked for would mislead.
 */
/** A chart's expected range, when both of its columns are named. */
function isBand(value: unknown): value is ChartBand {
  return typeof value === "object" && value !== null && typeof (value as ChartBand).lower === "string" && typeof (value as ChartBand).upper === "string";
}

/**
 * A table, chart or number that depends on a choice nobody has made yet stands quiet in its place: one plain sentence,
 * with nothing about columns or paths in it. What the author should know (which filter waits, or why the filters could
 * not be read) goes to the agent as a note, never to the reader.
 */
function FilterWait({ gap, reason }: { gap?: FilterSpec; reason?: string }) {
  const { message, componentId, reportContext } = useContext(FilterWaitingContext);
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
    <p className="sf-surface-waiting" role="note" data-waiting={gap ? gap.column : undefined} data-error={reason}>
      {gap ? message || label("surface.waiting") : label("surface.unavailable")}
    </p>
  );
}

export function withFilters(value: unknown, draw: (filters: FilterInit[] | undefined) => ReactNode): ReactNode {
  if (!Array.isArray(value)) return draw(undefined);
  // A value bound to the data model that is not there yet (nothing chosen, a route with no id): wait quietly rather than query with a gap.
  const gap = (value as FilterSpec[]).find((spec) => spec?.values?.some((v) => v == null || typeof v === "object"));
  if (gap) return <FilterWait gap={gap} />;
  try {
    return draw(filtersFromSpec(value as FilterSpec[]));
  } catch (error) {
    return <FilterWait reason={error instanceof Error ? error.message : "The filters could not be read."} />;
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

function DataGridView({ props, filters, reportControls, opens }: { props: Record<string, unknown>; filters: FilterInit[] | undefined; reportControls: RenderProps["reportControls"]; opens?: (key: string) => void }) {
  const rowKey = text(props.rowKey);
  const [sorts, setSortsState] = useSettable<GridSort[]>(Array.isArray(props.sorts) ? sortsFromSpec(props.sorts as SortSpec[]) : undefined, []);
  const [columns, setColumnsState] = useSettable<GridColumns>(props.columns as GridColumns | undefined, {});
  // A person's changes are reported in catalog form, so the host and the agent see them.
  const setSorts = (next: GridSort[]) => {
    setSortsState(next);
    reportControls({ sorts: sortsToSpec(next), columns });
  };
  const setColumns = (next: GridColumns) => {
    setColumnsState(next);
    reportControls({ sorts: sortsToSpec(sorts), columns: next });
  };
  return (
    <DataGrid
      sourceId={text(props.sourceId)}
      notBefore={text(props.notBefore) || undefined}
      sql={text(props.sql)}
      mode={props.mode === "pages" ? "pages" : "scroll"}
      height={typeof props.height === "number" ? props.height : 360}
      plain={props.plain === true}
      queryInfo={false}
      label={text(props.label) || undefined}
      filters={filters}
      sorts={sorts}
      onSortsChange={setSorts}
      columns={columns}
      onColumnsChange={setColumns}
      rules={Array.isArray(props.rules) ? (props.rules as GridRule[]) : undefined}
      bars={Array.isArray(props.bars) ? (props.bars as GridBar[]) : undefined}
      emptyMessage={text(props.emptyMessage) || undefined}
      errorMessage={text(props.errorMessage) || undefined}
      onError={queryFailed(props)}
      onRowClick={
        rowKey && opens
          ? (row) => {
              const key = row[rowKey];
              if (key != null) opens(typeof key === "bigint" ? key.toString() : String(key));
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

/**
 * A Button. With `requires` it waits for the inputs named: while one is missing or wrong it is marked unavailable but
 * can still be reached and pressed, and a press then sends nothing, has each input say what is wrong and moves to
 * the first, so a person is never left guessing why nothing happened.
 */
function ButtonView({ props, component, child, dispatch }: RenderProps) {
  const required = useRequiredInputs(props.requires);
  const [told, setTold] = useState(false);
  const waiting = required.waiting.length > 0;
  // An operation this button ran (`run`): while it is out the button is marked unavailable and says it is working.
  const run = useRunControl(component.id);
  const runs = (component.action as { functionCall?: { "@call"?: unknown } } | undefined)?.functionCall?.["@call"] === "run";
  const button = (
    <button
      type="button"
      className="sf-button sf-a2-button"
      data-variant={text(props.variant) || "default"}
      aria-disabled={waiting || run.working || undefined}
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
  return (
    <>
      {/* A button that runs an operation keeps what the server said under it, in one box, so nothing beside it moves. */}
      {runs ? (
        <span className="sf-run-control">
          {button}
          <RunAlert run={run} />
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
      <div className="sf-segmented sf-a2-tablist" role="tablist">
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

const furnitureLayout = (value: unknown) => FURNITURE_LAYOUTS.find((layout) => layout === value);
const headingLevel = (value: unknown, otherwise: 1 | 2): 1 | 2 | 3 | 4 => (value === 1 || value === 2 || value === 3 || value === 4 ? value : otherwise);

/** React implementations of the analytics catalog. Data components need a DataSourceProvider above the surface. */
/**
 * A figure whose number is its place among the figures of its surface. Counted in the page, not with a CSS counter:
 * a container query region contains style, so a counter starts again inside every one and two figures read "Figure 1".
 */
function NumberedFigure({ caption, source, children }: { caption: string; source?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [number, setNumber] = useState<number>();
  useLayoutEffect(() => {
    const figure = ref.current;
    const all = figure?.closest(".sf-surface")?.querySelectorAll(".sf-figure");
    const place = figure && all ? Array.from(all).indexOf(figure) + 1 : 0;
    setNumber(place > 0 ? place : undefined);
  });
  return (
    <figure className="sf-figure" ref={ref}>
      {children}
      <figcaption className="sf-figure-caption">
        <span className="sf-figure-number">Figure{number ? ` ${number}` : ""}. </span>
        {caption}
        {source != null && <span className="sf-figure-source">Source: {source}</span>}
      </figcaption>
    </figure>
  );
}

export const analyticsRenderers: Record<string, ComponentRenderer> = {
  Text: ({ props }) => {
    const variant = text(props.variant) || "body";
    return createElement(VARIANT_TAG[variant] ?? "p", { className: "sf-a2-text", "data-variant": variant, "data-color": props.color === "default" || props.color === "muted" || props.color === "accent" ? props.color : undefined }, text(props.text));
  },
  Row: ({ props, component, children }) => {
    const drawn = children(component.children);
    // A child that is not drawn (its `visibleWhen` does not hold) takes no cell: its share goes to the others, so a
    // table beside a detail panel is the full width until a row is opened.
    // The runtime hands each child over in a slot of its own, which holds nothing when the child is not drawn.
    const shown = (node: ReactNode) => node !== null && node !== undefined && node !== false && !(isValidElement(node) && (node.props as { children?: ReactNode }).children == null);
    // How each child is sized, when there is exactly one valid size for each; that wins over `widths`.
    const sizes = rowSizes(props.sizes, drawn.length);
    // A share per child, when there is exactly one for each; anything else leaves them equal.
    const widths = !sizes && Array.isArray(props.widths) && props.widths.length === drawn.length && props.widths.every((w) => typeof w === "number" && w > 0) ? (props.widths as number[]) : undefined;
    return (
      <div className="sf-a2-row" data-arrange-container style={flex(props)} data-widths={widths ? true : undefined} data-sizes={sizes ? true : undefined} {...spaceAttributes(props, { gap: true, padding: true })} data-wrap={props.wrap === false ? "false" : undefined}>
        {sizes
          ? drawn.map((node, i) => {
              if (!shown(node)) return null;
              const size = sizes[i]!;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a row's cells are its children in order.
                <div key={i} className="sf-a2-row-cell" data-size={typeof size === "string" ? size : "fixed"} style={typeof size === "string" ? undefined : ({ "--sf-row-cell-size": `${size.fixed}px` } as CSSProperties)}>
                  {node}
                </div>
              );
            })
          : widths
            ? drawn.map((node, i) =>
                shown(node) ? (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a row's cells are its children in order.
                  <div key={i} className="sf-a2-row-cell" style={{ flex: `${widths[i]} 1 0` }}>
                    {node}
                  </div>
                ) : null,
              )
            : drawn}
      </div>
    );
  },
  Column: ({ props, component, children }) => (
    <div className="sf-a2-column" style={flex(props)} {...spaceAttributes(props, { gap: true, padding: true })}>
      {children(component.children)}
    </div>
  ),
  Card: ({ props, component, child }) => (
    <div className="sf-a2-card" data-tone={props.tone === "accent" || props.tone === "quiet" ? props.tone : undefined} {...spaceAttributes(props, { padding: true })}>
      {child(component.child)}
    </div>
  ),
  Icon: renderIcon,
  Figure: ({ props, component, child }) => (
    <NumberedFigure caption={text(props.caption)} source={props.source != null ? text(props.source) : undefined}>
      {child(component.child)}
    </NumberedFigure>
  ),
  Callout: ({ props }) => (
    <Callout tone={props.tone === "tip" || props.tone === "warning" ? props.tone : "note"} title={props.title != null ? text(props.title) : undefined} figure={props.figure != null ? text(props.figure) : undefined}>
      <Markdown text={text(props.text)} />
    </Callout>
  ),
  Masthead: ({ props }) => (
    <Masthead
      title={text(props.title)}
      kicker={text(props.kicker) || undefined}
      standfirst={text(props.standfirst) || undefined}
      meta={Array.isArray(props.meta) ? props.meta.map((fact) => text(fact)) : undefined}
      layout={furnitureLayout(props.layout)}
      level={headingLevel(props.level, 1)}
    />
  ),
  SectionHead: ({ props }) => (
    <SectionHead
      title={text(props.title)}
      label={text(props.label) || undefined}
      caption={text(props.caption) || undefined}
      layout={furnitureLayout(props.layout)}
      level={headingLevel(props.level, 2)}
    />
  ),
  Divider: ({ props }) => <hr className="sf-a2-divider" data-axis={text(props.axis) || "horizontal"} />,
  Tabs: (renderProps) => <TabsView {...renderProps} />,
  Button: (renderProps) => <ButtonView {...renderProps} />,
  Stat: ({ props }) => (
    <div className="sf-a2-stat" data-plain={props.plain === true ? "" : undefined} data-size={props.size === "lead" ? "lead" : undefined}>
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
  DataGrid: refreshing(({ props, component, dispatch, reportControls }) =>
    withFilters(props.filters, (filters) => (
      <DataGridView props={props} filters={filters} reportControls={reportControls} opens={component.action != null ? (key) => dispatch(component.action, { key }) : undefined} />
    ))),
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
      <Chart
        filters={filters}
        sourceId={text(props.sourceId)}
        notBefore={text(props.notBefore) || undefined}
        sql={text(props.sql)}
        type={text(props.type) as ChartType}
        x={x}
        y={(props.y as ChartMeasure[]) ?? []}
        xGrain={(text(props.xGrain) || undefined) as ChartGrain | undefined}
        xBins={typeof props.xBins === "number" ? props.xBins : undefined}
        splitBy={text(props.splitBy) || undefined}
        splitSlots={props.splitSlots as Record<string, number> | undefined}
        stacked={props.stacked === true}
        horizontal={props.horizontal === true}
        sort={props.sort === "x" || props.sort === "value" ? props.sort : undefined}
        orderBy={text(props.orderBy) || undefined}
        table={props.table === true}
        valueLabels={props.valueLabels === "none" ? "none" : undefined}
        legend={(text(props.legend) || undefined) as LegendPlacement | undefined}
        xTitle={text(props.xTitle) || undefined}
        yTitle={text(props.yTitle) || undefined}
        yRightTitle={text(props.yRightTitle) || undefined}
        references={Array.isArray(props.references) ? (props.references as ChartReference[]) : undefined}
        band={isBand(props.band) ? props.band : undefined}
        yFormat={props.yFormat === "number" || props.yFormat === "compact" || props.yFormat === "currency" || props.yFormat === "percent" ? props.yFormat : undefined}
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
    withFilters(props.filters, (filters) => (
      <QueryResult
        sourceId={text(props.sourceId)}
        notBefore={text(props.notBefore) || undefined}
        sql={text(props.sql)}
        height={typeof props.height === "number" ? props.height : 400}
        view={(text(props.view) || undefined) as ResultView | undefined}
        filters={filters}
        sorts={Array.isArray(props.sorts) ? sortsFromSpec(props.sorts as SortSpec[]) : undefined}
        columns={props.columns as GridColumns | undefined}
        onControlsChange={(c) => reportControls({ view: c.view, filters: filtersToSpec(c.filters), sorts: sortsToSpec(c.sorts), columns: c.columns })}
        emptyMessage={text(props.emptyMessage) || undefined}
        errorMessage={text(props.errorMessage) || undefined}
        onError={queryFailed(props)}
      />
    ))),
  ...moreRenderers,
  ...formRenderers,
  ...recordRenderers,
};

/** The renderers of the basic components (`basicsCatalog`): the same functions `analyticsRenderers` draws them with. */
export const basicsRenderers: Record<string, ComponentRenderer> = Object.fromEntries(basicsCatalog.names.map((name) => [name, analyticsRenderers[name]!]));

/** The renderers of `appCatalog`: the basics and the record components. */
export const appRenderers: Record<string, ComponentRenderer> = { ...basicsRenderers, ...recordRenderers };
