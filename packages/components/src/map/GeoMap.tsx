import { type DataSource, collect } from "@surfaces-ui/data";
import { SortDirection } from "@surfaces-ui/proto";
import { defaultTheme, echartsTheme, resolveColors } from "@surfaces-ui/tokens";
import { MapChart } from "echarts/charts";
import { AriaComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import { type ReactNode, createContext, useContext, useEffect, useId, useMemo, useRef } from "react";
import { AGGREGATE_FUNCTIONS, type ChartAggregate } from "../chart/Chart.js";
import { type AxisFormat, tooltipFormatter } from "../chart/option.js";
import { wheelScrollsThePage } from "../chart/wheel.js";
import type { OnContext } from "../controls/context.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import { formatCell, numericValue } from "../data/format.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import type { FilterInit } from "../data/useRowWindow.js";
import { label as text } from "../locale/locale.js";
import { queryKey, useQueryState } from "../profile/useQueryState.js";
import { useOptionalTheme } from "../theme/ThemeProvider.js";

echarts.use([MapChart, VisualMapComponent, TooltipComponent, AriaComponent, LabelLayout, CanvasRenderer]);

/** The part of GeoJSON the map reads: features, each with properties that name it. */
export interface MapShapes {
  type: "FeatureCollection";
  features: { type: "Feature"; properties?: Record<string, unknown> | null; geometry: unknown }[];
}

/** A map a host offers by name: its shapes, and how to read them. */
export interface NamedMap {
  shapes: MapShapes;
  /** The feature property that names a shape. Defaults to "name". */
  nameProperty?: string;
  /** The shapes are already drawn flat; see `GeoMapProps.projected`. */
  projected?: boolean;
  /** What the map is of, for an agent choosing one: "US states". */
  description?: string;
}

const MapsContext = createContext<Record<string, NamedMap>>({});

/**
 * The maps a `GeoMap` can ask for by name (`map="us-states"`). The host brings every one: this library ships no
 * geography and fetches none. A page an agent draws names a map; the host decides which names exist.
 */
export function MapShapesProvider({ maps, children }: { maps: Record<string, NamedMap>; children: ReactNode }) {
  return <MapsContext.Provider value={maps}>{children}</MapsContext.Provider>;
}

/** The maps the host offers, by name. */
export const useMapShapes = () => useContext(MapsContext);

export interface GeoMapProps extends DataMessages {
  sourceId: string;
  sql: string;
  /** The shapes to draw, as GeoJSON the host supplies. The component ships no geography and fetches none. */
  shapes?: MapShapes;
  /** In place of `shapes`: the name of a map the host offers through `MapShapesProvider`. */
  map?: string;
  /** The feature property that names a shape, matched against the `region` column. Defaults to "name". */
  nameProperty?: string;
  /**
   * The shapes are already drawn flat, x across and y down (as the Albers files of `us-atlas` are, with Alaska and
   * Hawaii set beside the other states). Without it coordinates are longitude and latitude.
   */
  projected?: boolean;
  /** The column that says which shape a row belongs to. */
  region: string;
  /** What each shape is shaded by. `column` is optional only for `count`. */
  value: { column?: string; aggregate: ChartAggregate; label?: string };
  filters?: FilterInit[];
  /** How values are written: "currency", "percent", "compact". */
  format?: AxisFormat;
  /** The map's height in pixels. Defaults to 360. */
  height?: number;
  notBefore?: string;
  /** What the map shows, for assistive technology. */
  label?: string;
  /** A place was pressed, on the map or in its table. */
  onRegionClick?(place: { name: string; value: number | null }): void;
  /** Told each place a person presses, for an agent's next turn. */
  onContext?: OnContext;
  dataSource?: DataSource;
  className?: string;
}

export interface MapRow {
  name: string;
  value: number | null;
}

/** The name of every shape, read from `nameProperty`. */
export function shapeNames(shapes: MapShapes, nameProperty = "name"): string[] {
  return shapes.features.map((feature) => feature.properties?.[nameProperty]).filter((name) => name != null).map(String);
}

/** Which rows have a shape, which have none, and which shapes have no row. Names are compared without regard to case or outer spaces. */
export function matchRegions(rows: MapRow[], names: string[]): { matched: MapRow[]; unmatched: MapRow[]; empty: string[] } {
  const key = (name: string) => name.trim().toLocaleLowerCase();
  const byKey = new Map(names.map((name) => [key(name), name]));
  const matched: MapRow[] = [];
  const unmatched: MapRow[] = [];
  for (const row of rows) {
    const name = byKey.get(key(row.name));
    if (name === undefined) unmatched.push(row);
    else matched.push({ name, value: row.value });
  }
  const seen = new Set(matched.map((row) => row.name));
  return { matched, unmatched, empty: names.filter((name) => !seen.has(name)) };
}

/** The ECharts option for a shaded map: one series over the registered shapes, coloured on a ramp that starts at zero. */
/** How wide the shapes are for their height, as drawn: longitude and latitude are squeezed as the map series squeezes them. */
export function shapesAspect(shapes: MapShapes, projected = false): number {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  const walk = (value: unknown): void => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") {
      left = Math.min(left, value[0]);
      right = Math.max(right, value[0]);
      top = Math.min(top, value[1]);
      bottom = Math.max(bottom, value[1]);
      return;
    }
    for (const part of value) walk(part);
  };
  for (const feature of shapes.features) walk((feature.geometry as { coordinates?: unknown } | null)?.coordinates);
  const aspect = ((right - left) * (projected ? 1 : 0.75)) / (bottom - top);
  return Number.isFinite(aspect) && aspect > 0 ? aspect : 1.5;
}

/** Where the map goes in a box so that all of it shows: bound by the box's width or by its height, whichever is tighter, above the scale. */
export function mapBox(width: number, height: number, aspect: number): { left: "center"; top: number; width?: number; height?: number } {
  const room = { width: Math.max(40, width - 16), height: Math.max(40, height - 64) };
  if (aspect > room.width / room.height) return { left: "center", top: 8 + (room.height - room.width / aspect) / 2, width: room.width };
  return { left: "center", top: 8, height: room.height };
}

export function buildMapOption(input: { map: string; projected?: boolean; nameProperty?: string; rows: MapRow[]; label: string; ramp?: string[]; format?: AxisFormat; border?: string; empty?: string; text?: string; halo?: string }): Record<string, unknown> {
  const numbers = input.rows.map((row) => row.value).filter((value): value is number => typeof value === "number");
  const format = tooltipFormatter(input.format);
  const min = numbers.length ? Math.min(0, ...numbers) : 0;
  const max = numbers.length ? Math.max(...numbers) : 1;
  // A name is written on its shape in the text colour with a ring of the page's colour, so it reads on any shade.
  const name = { show: true, ...(input.text ? { color: input.text } : {}), ...(input.halo ? { textBorderColor: input.halo, textBorderWidth: 3 } : {}) };
  return {
    // Off: ECharts' own text would replace the canvas's name, which the component writes (and the table beside it).
    aria: { enabled: false },
    tooltip: { trigger: "item", valueFormatter: format },
    visualMap: {
      type: "continuous",
      // From zero, so a shape twice as dark is twice the value; below zero the scale starts at the least value.
      min,
      max,
      // The ends of the scale in words, so the shading can be read as numbers.
      text: [format(max), format(min)],
      ...(input.text ? { textStyle: { color: input.text } } : {}),
      orient: "horizontal",
      left: "center",
      bottom: 0,
      calculable: false,
      formatter: format,
      ...(input.ramp?.length ? { inRange: { color: input.ramp } } : {}),
    },
    series: [
      {
        type: "map",
        name: input.label,
        map: input.map,
        nameProperty: input.nameProperty ?? "name",
        roam: false,
        // A name that would sit on another is left out; every place is still named in the table.
        labelLayout: { hideOverlap: true },
        // Shapes drawn flat already are placed as they are; longitude and latitude get the usual squeeze.
        ...(input.projected ? { projection: { project: (point: number[]) => point, unproject: (point: number[]) => point } } : {}),
        // Where it sits until the component has measured its box and fitted the map to it (`mapBox`).
        top: 8,
        bottom: 56,
        selectedMode: false,
        itemStyle: { ...(input.empty ? { areaColor: input.empty } : {}), ...(input.border ? { borderColor: input.border } : {}) },
        label: name,
        emphasis: { label: name },
        data: input.rows.filter((row) => row.value !== null),
      },
    ],
  };
}

/**
 * A measure by place: each shape of a map the host supplies, shaded by its value. The engine groups and sums; the
 * same numbers are in a table under the map, which is how a keyboard and a screen reader reach each place.
 */
export function GeoMap(props: GeoMapProps) {
  const { sourceId, sql, region, value, filters, format, height = 360, notBefore } = props;
  const named = useMapShapes()[props.map ?? ""];
  const shapes = props.shapes ?? named?.shapes;
  const nameProperty = props.nameProperty ?? named?.nameProperty ?? "name";
  const projected = props.projected ?? named?.projected ?? false;
  const dataSource = useDataSource(props.dataSource);
  const themed = useOptionalTheme();
  const theme = themed?.theme ?? defaultTheme;
  const mode = themed?.resolvedMode ?? "light";
  const colors = useMemo(() => resolveColors(theme[mode], theme.charts?.[mode]), [theme, mode]);
  const mapName = `sf-map-${useId()}`;
  const measure = value.label ?? (value.column ? `${value.aggregate} ${value.column}` : text("map.count"));

  const state = useQueryState(queryKey(sourceId, sql, region, value, filters, notBefore), async (signal) => {
    const { table } = await collect(
      dataSource.execute(
        {
          sourceId,
          notBefore,
          query: {
            baseSql: sql,
            filters,
            groupBy: [region],
            aggregates: [{ function: AGGREGATE_FUNCTIONS[value.aggregate], column: value.column ?? "", alias: "map_value", percentile: value.aggregate === "percentile" ? 0.9 : 0 }],
            sorts: [{ column: "map_value", direction: SortDirection.DESC }],
            page: { limit: 2000 },
          },
        },
        { signal },
      ),
    );
    const nameField = table.schema.fields.find((f) => f.name === region);
    const valueField = table.schema.fields.find((f) => f.name === "map_value");
    const rows: MapRow[] = [];
    for (let row = 0; row < table.numRows; row++) {
      const name = table.getChild(region)?.get(row) as unknown;
      if (name == null || !nameField || !valueField) continue;
      rows.push({ name: formatCell(name, nameField.type).text, value: numericValue(table.getChild("map_value")?.get(row), valueField.type) });
    }
    return rows;
  });

  const names = useMemo(() => (shapes ? shapeNames(shapes, nameProperty) : []), [shapes, nameProperty]);
  const found = useMemo(() => (state.value ? matchRegions(state.value, names) : undefined), [state.value, names]);
  const option = useMemo(
    () => (found ? buildMapOption({ map: mapName, projected, nameProperty, rows: found.matched, label: measure, ramp: colors.sequential, format, border: colors.border, empty: colors.surface, text: colors.text, halo: colors.background }) : undefined),
    [found, mapName, projected, nameProperty, measure, colors, format],
  );

  const element = useRef<HTMLDivElement>(null);
  const press = (place: { name: string; value: number | null }) => {
    props.onRegionClick?.(place);
    props.onContext?.({ kind: "point.selected", summary: `Chose ${place.name} on the map of ${measure} by ${region}`, subject: { [region]: place.name, value: place.value } });
  };
  const clicked = useRef(press);
  clicked.current = press;
  useEffect(() => {
    if (!element.current || !option || !shapes) return;
    echarts.registerMap(mapName, shapes as never);
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const chart = echarts.init(element.current, echartsTheme(theme, mode));
    chart.setOption({ ...option, ...(still ? { animation: false } : {}) });
    // The map is fitted to the box it has, so a narrow column shows all of it and a wide one fills its height.
    const aspect = shapesAspect(shapes, projected);
    // The series is replaced whole: merged, a width from one size and a height from another would both stay and stretch the map.
    const drawn = (option.series as Record<string, unknown>[])[0]!;
    const fit = () => {
      // With no room yet (a hidden tab, a panel still closed) there is nothing to fit; the observer calls again when there is.
      if (!(chart.getWidth() > 0 && chart.getHeight() > 0)) return;
      chart.setOption({ series: [{ ...drawn, bottom: undefined, ...mapBox(chart.getWidth(), chart.getHeight(), aspect) }] }, { replaceMerge: ["series"] });
    };
    fit();
    chart.on("click", (event: { name?: string; value?: unknown }) => {
      if (event.name) clicked.current({ name: event.name, value: typeof event.value === "number" && Number.isFinite(event.value) ? event.value : null });
    });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => {
            chart.resize();
            fit();
          });
    observer?.observe(element.current);
    const unwheel = wheelScrollsThePage(element.current);
    return () => {
      unwheel();
      observer?.disconnect();
      chart.dispose();
    };
  }, [option, shapes, projected, mapName, theme, mode]);

  const write = tooltipFormatter(format);
  const title = props.label ?? text("map.label", { measure, region });
  // The name of the picture: the title and, where there are values, the extremes in words (the table has all of them).
  const valued = (found?.matched ?? []).filter((row): row is MapRow & { value: number } => typeof row.value === "number" && Number.isFinite(row.value));
  const most = valued.reduce<(typeof valued)[number] | undefined>((a, b) => (!a || b.value > a.value ? b : a), undefined);
  const least = valued.reduce<(typeof valued)[number] | undefined>((a, b) => (!a || b.value < a.value ? b : a), undefined);
  const reading = most && least ? `${title}. ${text("map.reading", { count: String(found!.matched.length), measure, high: `${most.name} ${write(most.value)}`, low: `${least.name} ${write(least.value)}` })}` : title;
  return (
    <figure className={["sf-map", props.className].filter(Boolean).join(" ")} aria-busy={state.loading}>
      {!shapes ? (
        <p className="sf-box-message" role="alert">
          {text("map.noShapes", { map: props.map ?? "" })}
        </p>
      ) : state.error ? (
        <p className="sf-box-message" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </p>
      ) : !found ? (
        <p className="sf-box-message" style={{ minHeight: height }}>
          {text("profile.loading")}
        </p>
      ) : found.matched.length === 0 ? (
        <p className="sf-box-message">{props.emptyMessage ?? text("map.empty")}</p>
      ) : (
        <>
          <div ref={element} className="sf-map-canvas" role="img" aria-label={reading} style={{ height }} />
          <details className="sf-map-table">
            <summary>{text("map.asTable")}</summary>
            <table>
              <caption className="sf-visually-hidden">{title}</caption>
              <thead>
                <tr>
                  <th scope="col">{region}</th>
                  <th scope="col" data-number>
                    {measure}
                  </th>
                </tr>
              </thead>
              <tbody>
                {found.matched.map((row) => (
                  <tr key={row.name}>
                    <th scope="row">
                      {props.onRegionClick ? (
                        <button type="button" className="sf-map-pick" onClick={() => press(row)}>
                          {row.name}
                        </button>
                      ) : (
                        row.name
                      )}
                    </th>
                    <td data-number>{row.value === null ? "–" : write(row.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
      {shapes && found && found.unmatched.length > 0 && (
        <figcaption className="sf-box-note">
          {text("map.unmatched", { names: found.unmatched.slice(0, 5).map((row) => row.name).join(", ") + (found.unmatched.length > 5 ? "…" : "") })}
        </figcaption>
      )}
      {shapes && found && found.matched.length > 0 && found.empty.length > 0 && <figcaption className="sf-box-note">{text("map.noValue", { count: found.empty.length })}</figcaption>}
    </figure>
  );
}
