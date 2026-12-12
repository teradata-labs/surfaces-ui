import type { MessageInitShape } from "@bufbuild/protobuf";
import { AggregateFunction, SortDirection, TimeGrain, type ViewQuerySchema } from "@surfaces-ui/proto";
import { DataType, type Field, type Table } from "apache-arrow";
import { formatCell, numericValue } from "../data/format.js";
import type { FilterInit } from "../data/useRowWindow.js";

type ViewQueryInit = MessageInitShape<typeof ViewQuerySchema>;

/** How a column is profiled: numbers are binned, times bucketed, text and true-or-false counted by value. */
export type ProfileKind = "number" | "time" | "text" | "boolean" | "other";

export function profileKind(type: DataType): ProfileKind {
  if (DataType.isInt(type) || DataType.isFloat(type) || DataType.isDecimal(type)) return "number";
  if (DataType.isTimestamp(type) || DataType.isDate(type)) return "time";
  if (DataType.isBool(type)) return "boolean";
  if (DataType.isDictionary(type) || /utf8/i.test(String(type))) return "text";
  return "other";
}

export interface ProfileColumn {
  name: string;
  kind: ProfileKind;
  /** The column's type as the engine names it, for the row's small print. */
  type: string;
}

/** The columns of a result, as the profile reads them. */
export function profileColumns(fields: readonly Field[]): ProfileColumn[] {
  return fields.map((field) => ({ name: field.name, kind: profileKind(field.type), type: String(field.type) }));
}

/** One column's statistics over the whole result. Numbers and times keep their value for scales and their text for reading. */
export interface ColumnSummary extends ProfileColumn {
  /** Values that are not null. */
  filled: number;
  /** Different values; may be an estimate on a large table. */
  distinct?: number;
  min?: number;
  max?: number;
  minText?: string;
  maxText?: string;
  mean?: number;
  q1?: number;
  median?: number;
  q3?: number;
}

export interface ProfileSummary {
  rows: number;
  columns: ColumnSummary[];
}

/**
 * One row of aggregates that profiles every column at once: how many rows, and for each column how many values
 * it has, how many different ones, its least and greatest, and for a number its mean and quartiles.
 */
export function summaryQuery(sql: string, columns: ProfileColumn[], filters?: FilterInit[]): ViewQueryInit {
  const aggregates: NonNullable<ViewQueryInit["aggregates"]> = [{ function: AggregateFunction.COUNT, column: "", alias: "n" }];
  columns.forEach(({ name, kind }, i) => {
    aggregates.push({ function: AggregateFunction.COUNT, column: name, alias: `f${i}` });
    if (kind === "other") return;
    aggregates.push({ function: AggregateFunction.APPROX_COUNT_DISTINCT, column: name, alias: `d${i}` });
    if (kind === "boolean") return;
    aggregates.push({ function: AggregateFunction.MIN, column: name, alias: `lo${i}` }, { function: AggregateFunction.MAX, column: name, alias: `hi${i}` });
    if (kind !== "number") return;
    aggregates.push(
      { function: AggregateFunction.AVG, column: name, alias: `avg${i}` },
      { function: AggregateFunction.PERCENTILE, column: name, alias: `qa${i}`, percentile: 0.25 },
      { function: AggregateFunction.MEDIAN, column: name, alias: `qb${i}` },
      { function: AggregateFunction.PERCENTILE, column: name, alias: `qc${i}`, percentile: 0.75 },
    );
  });
  return { baseSql: sql, filters, aggregates };
}

/** Reads the one row `summaryQuery` answers with. */
export function readSummary(table: Table, columns: ProfileColumn[]): ProfileSummary {
  const cell = (alias: string) => {
    const field = table.schema.fields.find((f) => f.name === alias);
    return field && table.numRows > 0 ? { value: table.getChild(alias)?.get(0) as unknown, type: field.type } : undefined;
  };
  const number = (alias: string) => {
    const found = cell(alias);
    return found ? (numericValue(found.value, found.type) ?? undefined) : undefined;
  };
  const words = (alias: string) => {
    const found = cell(alias);
    return found && found.value != null ? formatCell(found.value, found.type).text : undefined;
  };
  return {
    rows: number("n") ?? 0,
    columns: columns.map((column, i) => ({
      ...column,
      filled: number(`f${i}`) ?? 0,
      distinct: number(`d${i}`),
      // A time's least and greatest are read as milliseconds for the scale; text has no scale.
      min: column.kind === "number" || column.kind === "time" ? number(`lo${i}`) : undefined,
      max: column.kind === "number" || column.kind === "time" ? number(`hi${i}`) : undefined,
      minText: words(`lo${i}`),
      maxText: words(`hi${i}`),
      mean: number(`avg${i}`),
      q1: number(`qa${i}`),
      median: number(`qb${i}`),
      q3: number(`qc${i}`),
    })),
  };
}

/** A round bin width (1, 2 or 5 times a power of ten) that covers the range in about `bins` bins. */
export function niceBinWidth(min: number, max: number, bins: number, whole = false): number | undefined {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min) || bins < 1) return undefined;
  const raw = (max - min) / bins;
  const power = 10 ** Math.floor(Math.log10(raw));
  const lead = raw / power;
  const width = (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 5 ? 5 : 10) * power;
  return whole ? Math.max(1, Math.round(width)) : width;
}

const GRAIN_MS: [TimeGrain, number][] = [
  [TimeGrain.MINUTE, 60_000],
  [TimeGrain.HOUR, 3_600_000],
  [TimeGrain.DAY, 86_400_000],
  [TimeGrain.WEEK, 604_800_000],
  [TimeGrain.MONTH, 2_629_800_000],
  [TimeGrain.QUARTER, 7_889_400_000],
  [TimeGrain.YEAR, 31_557_600_000],
];

/** The finest time bucket that covers the span in at most `most` buckets. */
export function timeGrainFor(minMs: number, maxMs: number, most = 24): TimeGrain {
  const span = Math.max(0, maxMs - minMs);
  return (GRAIN_MS.find(([, size]) => span / size <= most) ?? GRAIN_MS[GRAIN_MS.length - 1]!)[0];
}

export interface DistributionOptions {
  filters?: FilterInit[];
  /** About how many bins a number's range is cut into. */
  bins?: number;
  /** How many of a text column's most common values to read. */
  top?: number;
}

/** What `distributionQuery` asked, which reading its answer needs. */
export type DistributionPlan = { kind: "bins"; width: number } | { kind: "time"; grain: TimeGrain } | { kind: "values" };

/**
 * The small grouped query for one column's distribution: counts per bin for a number, per time bucket for a time,
 * and per value (the most common first) for text and true-or-false. Undefined where there is nothing to draw: a
 * column with no values, one value, or a type that cannot be grouped.
 */
export function distributionQuery(sql: string, column: ColumnSummary, options: DistributionOptions = {}): { query: ViewQueryInit; plan: DistributionPlan } | undefined {
  const { filters, bins = 12, top = 5 } = options;
  const count = { function: AggregateFunction.COUNT, column: "", alias: "n" };
  if (column.filled === 0 || column.kind === "other") return undefined;
  if (column.kind === "number") {
    const width = column.min === undefined || column.max === undefined ? undefined : niceBinWidth(column.min, column.max, bins, /^(u?int)/i.test(column.type));
    if (width === undefined) return undefined;
    return {
      plan: { kind: "bins", width },
      query: { baseSql: sql, filters, buckets: [{ column: column.name, by: { case: "binWidth", value: width } }], aggregates: [count], sorts: [{ column: column.name, direction: SortDirection.ASC }], page: { limit: bins * 3 + 4 } },
    };
  }
  if (column.kind === "time") {
    if (column.min === undefined || column.max === undefined || !(column.max > column.min)) return undefined;
    const grain = timeGrainFor(column.min, column.max);
    return {
      plan: { kind: "time", grain },
      query: { baseSql: sql, filters, buckets: [{ column: column.name, by: { case: "grain", value: grain } }], aggregates: [count], sorts: [{ column: column.name, direction: SortDirection.ASC }], page: { limit: 80 } },
    };
  }
  return { plan: { kind: "values" }, query: { baseSql: sql, filters, groupBy: [column.name], aggregates: [count], sorts: [{ column: "n", direction: SortDirection.DESC }], page: { limit: top + 1 } } };
}

/** One bar of a histogram, or one of a column's most common values. */
export interface DistributionPart {
  /** What the part covers, in words: "10 to 20", "2026-03", "Paid". */
  label: string;
  count: number;
  /** A number bin's lower edge, or a time bucket's start in milliseconds. */
  from?: number;
  /** The value itself, for text and true-or-false, so a host can filter on it. */
  value?: string | boolean;
}

const TIME_CHARS: Partial<Record<TimeGrain, number>> = { [TimeGrain.MINUTE]: 16, [TimeGrain.HOUR]: 13, [TimeGrain.DAY]: 10, [TimeGrain.WEEK]: 10, [TimeGrain.MONTH]: 7, [TimeGrain.QUARTER]: 7, [TimeGrain.YEAR]: 4 };

/** Reads a distribution's answer into its parts, nulls left out (the profile counts them as not filled). */
export function readDistribution(table: Table, column: ProfileColumn, plan: DistributionPlan, write: (value: number) => string = String): DistributionPart[] {
  const key = table.schema.fields.find((f) => f.name === column.name);
  const n = table.schema.fields.find((f) => f.name === "n");
  if (!key || !n) return [];
  const parts: DistributionPart[] = [];
  for (let i = 0; i < table.numRows; i++) {
    const raw = table.getChild(column.name)?.get(i) as unknown;
    const count = numericValue(table.getChild("n")?.get(i), n.type) ?? 0;
    if (raw == null) continue;
    if (plan.kind === "bins") {
      const from = numericValue(raw, key.type);
      if (from !== null) parts.push({ from, count, label: `${write(from)} – ${write(from + plan.width)}` });
    } else if (plan.kind === "time") {
      const from = Number(raw);
      const iso = Number.isFinite(from) ? new Date(from).toISOString().replace("T", " ") : String(raw);
      parts.push({ from, count, label: iso.slice(0, TIME_CHARS[plan.grain] ?? 10) });
    } else {
      parts.push({ value: typeof raw === "boolean" ? raw : formatCell(raw, key.type).text, count, label: formatCell(raw, key.type).text });
    }
  }
  return parts;
}

/** The bars of a histogram with the empty bins between them put back, so a gap in the data reads as a gap. */
export function fillBins(parts: DistributionPart[], width: number, write: (value: number) => string = String, most = 60): DistributionPart[] {
  if (parts.length < 2) return parts;
  const first = parts[0]!.from!;
  const last = parts[parts.length - 1]!.from!;
  const steps = Math.round((last - first) / width);
  if (steps + 1 === parts.length || steps + 1 > most) return parts;
  const at = new Map(parts.map((part) => [Math.round((part.from! - first) / width), part]));
  return Array.from({ length: steps + 1 }, (_, i) => at.get(i) ?? { from: first + i * width, count: 0, label: `${write(first + i * width)} – ${write(first + (i + 1) * width)}` });
}
