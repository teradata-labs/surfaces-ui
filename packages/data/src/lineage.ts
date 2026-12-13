import { create, type MessageInitShape } from "@bufbuild/protobuf";
import {
  type ColumnEdge,
  type ColumnLineage,
  ColumnLineageSchema,
  type GetColumnLineageRequestSchema,
  type GetColumnLineageResponse,
  GetColumnLineageResponseSchema,
  LineageDirection,
} from "@surfaces-ui/proto";
import type { CallOptions } from "./datasource.js";

/**
 * Which columns a column is made from, and which are made from it. A backend answers from what it already knows
 * (the queries its pipelines run, a dbt manifest, a catalog's own lineage); nothing here parses SQL or reads a row.
 * `sliceColumnLineage` is the walk itself, a plain function a backend calls over the lineage it holds.
 */
export interface Lineage {
  getColumnLineage(request: MessageInitShape<typeof GetColumnLineageRequestSchema>, options?: CallOptions): Promise<GetColumnLineageResponse>;
}

/** One column of one table in a lineage. */
export interface LineageColumnRef {
  table: string;
  column: string;
}

/** The plain parts of a lineage the walk needs; a `ColumnLineage` message fits, and so does plain JSON. */
export interface LineageEdges {
  edges: readonly Pick<ColumnEdge, "fromTable" | "fromColumn" | "toTable" | "toColumn">[];
}

/** A column's name within a lineage, for sets and maps. A table's id may hold a dot, so the two are kept apart by a character no name holds. */
export const lineageKey = (table: string, column: string): string => `${table}\u0000${column}`;

export interface ColumnTrace {
  /** Every column reached, by `lineageKey`, the start among them. */
  columns: Set<string>;
  /** The edges walked, by their place in the lineage's list. */
  edges: Set<number>;
  /** How many steps from the start each column is: below zero upstream, above zero downstream. */
  steps: Map<string, number>;
  /** True when `depth` stopped the walk with more beyond it. */
  truncated: boolean;
}

export interface TraceOptions {
  /** `UNSPECIFIED` walks both ways. */
  direction?: LineageDirection;
  /** How many steps to walk; 0 or nothing walks to the end. */
  depth?: number;
}

/**
 * Walks from the given columns: upstream through what each is made from, downstream through what is made from it.
 * The two walks are apart, so a sibling (another column made from the same input) is not reached. A loop, which a
 * real lineage should not have, does not hang it.
 */
export function traceColumns(lineage: LineageEdges, start: readonly LineageColumnRef[], options: TraceOptions = {}): ColumnTrace {
  const direction = options.direction ?? LineageDirection.UNSPECIFIED;
  const depth = options.depth && options.depth > 0 ? options.depth : Number.POSITIVE_INFINITY;
  const trace: ColumnTrace = { columns: new Set(), edges: new Set(), steps: new Map(), truncated: false };
  for (const at of start) {
    const key = lineageKey(at.table, at.column);
    trace.columns.add(key);
    trace.steps.set(key, 0);
  }
  const into = new Map<string, number[]>();
  const outOf = new Map<string, number[]>();
  lineage.edges.forEach((edge, index) => {
    const from = lineageKey(edge.fromTable, edge.fromColumn);
    const to = lineageKey(edge.toTable, edge.toColumn);
    into.set(to, [...(into.get(to) ?? []), index]);
    outOf.set(from, [...(outOf.get(from) ?? []), index]);
  });
  const walk = (links: Map<string, number[]>, far: (edge: LineageEdges["edges"][number]) => string, sign: 1 | -1) => {
    const seen = new Set(start.map((at) => lineageKey(at.table, at.column)));
    let front = [...seen];
    for (let step = 1; front.length > 0; step++) {
      const next: string[] = [];
      for (const key of front) {
        for (const index of links.get(key) ?? []) {
          if (step > depth) {
            trace.truncated = true;
            continue;
          }
          trace.edges.add(index);
          const there = far(lineage.edges[index]!);
          if (seen.has(there)) continue;
          seen.add(there);
          trace.columns.add(there);
          if (!trace.steps.has(there)) trace.steps.set(there, sign * step);
          next.push(there);
        }
      }
      front = next;
    }
  };
  if (direction !== LineageDirection.DOWNSTREAM) walk(into, (edge) => lineageKey(edge.fromTable, edge.fromColumn), -1);
  if (direction !== LineageDirection.UPSTREAM) walk(outOf, (edge) => lineageKey(edge.toTable, edge.toColumn), 1);
  return trace;
}

/**
 * The part of a lineage reached from one column, or from every column of a table when `column` is empty: the
 * tables that hold a reached column, with only those columns, and the edges walked. What `getColumnLineage` answers.
 */
export function sliceColumnLineage(lineage: ColumnLineage, table: string, column: string, options: TraceOptions = {}): ColumnLineage {
  const from = lineage.tables.find((t) => t.id === table);
  if (!from) return create(ColumnLineageSchema, {});
  const start = column ? [{ table, column }] : from.columns.map((c) => ({ table, column: c.name }));
  const trace = traceColumns(lineage, start, options);
  const tables = lineage.tables
    .map((t) => ({ ...t, columns: t.columns.filter((c) => trace.columns.has(lineageKey(t.id, c.name))) }))
    .filter((t) => t.columns.length > 0 || t.id === table);
  return create(ColumnLineageSchema, { tables, edges: lineage.edges.filter((_, index) => trace.edges.has(index)), truncated: trace.truncated });
}

/**
 * Says what is wrong with a lineage before it is drawn or served: an edge that names a table or column the lineage
 * does not hold, a table id used twice. One sentence each; an empty list means it holds together.
 */
export function lineageProblems(lineage: { tables: readonly { id: string; columns: readonly { name: string }[] }[] } & LineageEdges): string[] {
  const problems: string[] = [];
  const columns = new Set<string>();
  const ids = new Set<string>();
  for (const table of lineage.tables) {
    if (ids.has(table.id)) problems.push(`Two tables have the id ${table.id}.`);
    ids.add(table.id);
    for (const column of table.columns) columns.add(lineageKey(table.id, column.name));
  }
  for (const edge of lineage.edges) {
    for (const [table, column] of [[edge.fromTable, edge.fromColumn], [edge.toTable, edge.toColumn]] as const) {
      if (!ids.has(table)) problems.push(`An edge names the table ${table}, which is not in the lineage.`);
      else if (!columns.has(lineageKey(table, column))) problems.push(`An edge names ${table}.${column}, and ${table} has no such column.`);
    }
  }
  return [...new Set(problems)];
}

export interface MemoryLineageOptions {
  /** The whole lineage, by source id. A request for a source that is not here answers with nothing. */
  lineage: Record<string, MessageInitShape<typeof ColumnLineageSchema>>;
}

/** A `Lineage` over lineage held in memory, for tests, demos and a backend that already has the whole graph. */
export function memoryLineage(options: MemoryLineageOptions): Lineage {
  const held = new Map(Object.entries(options.lineage).map(([sourceId, given]) => [sourceId, create(ColumnLineageSchema, given)]));
  return {
    async getColumnLineage(request) {
      const lineage = held.get(request.sourceId ?? "");
      if (!lineage) return create(GetColumnLineageResponseSchema, { lineage: {} });
      return create(GetColumnLineageResponseSchema, { lineage: sliceColumnLineage(lineage, request.table ?? "", request.column ?? "", { direction: request.direction, depth: request.depth }) });
    },
  };
}
