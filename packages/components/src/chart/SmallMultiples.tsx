import { type DataSource, collect, valueFilter } from "@surfaces-ui/data";
import type { MessageInitShape } from "@bufbuild/protobuf";
import { SortDirection, type ViewQuerySchema } from "@surfaces-ui/proto";
import type { OnContext } from "../controls/context.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import { formatCell, numericValue } from "../data/format.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import type { FilterInit } from "../data/useRowWindow.js";
import { label as text } from "../locale/locale.js";
import { queryKey, useQueryState } from "../profile/useQueryState.js";
import { Chart, type ChartGrain, type ChartMeasure, buildChartQuery, measureOutputs } from "./Chart.js";
import type { AxisFormat } from "./option.js";

type ViewQueryInit = MessageInitShape<typeof ViewQuerySchema>;

export interface SmallMultiplesProps extends DataMessages {
  sourceId: string;
  sql: string;
  /** One small chart for each value of this column, the largest first. */
  by: string;
  /** How each one is drawn: lines, bars, filled areas or points. Defaults to "line". */
  type?: "bar" | "line" | "area" | "scatter";
  x: string;
  xGrain?: ChartGrain;
  /** The one measure every panel shows. It needs an aggregate, so the engine summarises each panel. */
  y: ChartMeasure;
  filters?: FilterInit[];
  /** The most panels drawn. Defaults to 12; the component says when there were more. */
  maxPanels?: number;
  /**
   * Every panel on one y scale (the default), so their heights can be compared across panels. `false` gives each
   * its own scale, for comparing shapes only; the component then says so, since heights no longer compare.
   */
  sharedScale?: boolean;
  /** Each panel's height in pixels. Defaults to 140. */
  panelHeight?: number;
  yFormat?: AxisFormat;
  notBefore?: string;
  /** What the set shows, for assistive technology. Defaults to "{measure} by {by}". */
  label?: string;
  /** A point in a panel was pressed. */
  onPointClick?(point: { panel: string; x: string | number | null; value: number | null }): void;
  /** Told each point a person presses, for an agent's next turn. */
  onContext?: OnContext;
  dataSource?: DataSource;
  className?: string;
}

/** A panel's own filters: the page's, and the one value of the column the panels are split on. */
export function panelFilters(filters: FilterInit[] | undefined, by: string, value: unknown): FilterInit[] {
  return [...(filters ?? []), valueFilter(by, value, false)];
}

/**
 * One measure drawn once for each value of a column, as a grid of small charts with the same axes: a line per
 * region where one chart with a line each would be a tangle. Panels are in order of size and, unless told
 * otherwise, share one y scale, so a tall panel is a large value.
 */
export function SmallMultiples(props: SmallMultiplesProps) {
  const { sourceId, sql, by, type = "line", x, xGrain, y, filters, maxPanels = 12, sharedScale = true, panelHeight = 140, yFormat, notBefore } = props;
  const dataSource = useDataSource(props.dataSource);
  const output = measureOutputs([y])[0]!;
  const state = useQueryState(queryKey(sourceId, sql, by, type, x, xGrain, y, filters, maxPanels, sharedScale, notBefore), async (signal) => {
    const largestFirst = [{ column: output.column, direction: SortDirection.DESC }];
    // Which panels there are, largest first, from the measure over each value of `by`.
    const panelQuery: ViewQueryInit = { ...buildChartQuery({ sql, type, x, xGrain, y: [y], filters, limit: maxPanels + 1 }), groupBy: [by], buckets: [], sorts: largestFirst } as ViewQueryInit;
    // The tallest point of any panel, for the one scale they share: the largest group of (by, x).
    const topQuery: ViewQueryInit = { ...buildChartQuery({ sql, type, x, xGrain, y: [y], splitBy: by, filters, limit: 1 }), sorts: largestFirst } as ViewQueryInit;
    const panels = collect(dataSource.execute({ sourceId, notBefore, query: panelQuery }, { signal }));
    const top = sharedScale ? collect(dataSource.execute({ sourceId, notBefore, query: topQuery }, { signal })) : undefined;
    const [found, tallest] = await Promise.all([panels, top]);
    const field = found.table.schema.fields.find((f) => f.name === by);
    const values = Array.from({ length: found.table.numRows }, (_, row) => found.table.getChild(by)?.get(row) as unknown);
    const topField = tallest?.table.schema.fields.find((f) => f.name === output.column);
    const max = tallest && topField ? numericValue(tallest.table.getChild(output.column)?.get(0), topField.type) : null;
    return { panels: values.slice(0, maxPanels).map((value) => ({ value, name: field ? formatCell(value, field.type).text : String(value) })), more: values.length > maxPanels, max };
  });

  const title = props.label ?? text("multiples.label", { measure: output.label, by });
  const panels = state.value?.panels ?? [];
  const max = state.value?.max;
  return (
    <section className={["sf-multiples", props.className].filter(Boolean).join(" ")} aria-label={title} aria-busy={state.loading}>
      {state.error ? (
        <p className="sf-box-message" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </p>
      ) : !state.value ? (
        <p className="sf-box-message">{text("profile.loading")}</p>
      ) : panels.length === 0 ? (
        <p className="sf-box-message">{props.emptyMessage ?? text("chart.empty")}</p>
      ) : (
        <ul className="sf-multiples-grid">
          {panels.map((panel) => (
            <li key={panel.name} className="sf-multiples-panel">
              <h4 className="sf-multiples-title">{panel.name}</h4>
              <Chart
                dataSource={dataSource}
                sourceId={sourceId}
                sql={sql}
                type={type}
                x={x}
                xGrain={xGrain}
                y={[y]}
                sort="x"
                legend="none"
                advice={false}
                yFormat={yFormat}
                height={panelHeight}
                notBefore={notBefore}
                filters={panelFilters(filters, by, panel.value)}
                label={text("multiples.panel", { measure: output.label, x, panel: panel.name })}
                onPointClick={
                  props.onPointClick || props.onContext
                    ? (point) => {
                        props.onPointClick?.({ panel: panel.name, x: point.x, value: point.value });
                        props.onContext?.({ kind: "point.selected", summary: `Chose ${String(point.x)} in the ${panel.name} panel of ${title}`, subject: { [by]: panel.name, [x]: point.x, value: point.value } });
                      }
                    : undefined
                }
                option={sharedScale && typeof max === "number" && max > 0 ? (option) => ({ ...option, yAxis: { ...(option.yAxis as object), min: (range: { min: number }) => Math.min(0, range.min), max } }) : undefined}
              />
            </li>
          ))}
        </ul>
      )}
      {state.value && panels.length > 0 && (
        <p className="sf-box-note">
          {text(sharedScale ? "multiples.shared" : "multiples.own")}
          {state.value.more ? ` ${text("multiples.more", { count: maxPanels, by })}` : ""}
        </p>
      )}
    </section>
  );
}
