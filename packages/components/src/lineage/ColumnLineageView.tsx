// The lineage components that read from a backend, in a file of their own: the plain page script
// (`packages/page`), which cannot be given a backend, puts a stand-in here and keeps `ColumnLineage`.
import type { Lineage, LineageColumnRef } from "@surfaces-ui/data";
import type { ColumnLineage as ColumnLineageMessage } from "@surfaces-ui/proto";
import { useProvided, useTraced } from "@surfaces-ui/trace/react";
import { type ReactNode, createContext, useContext, useEffect, useState } from "react";
import { messageOf } from "../data/useRowWindow.js";
import { ColumnLineage, type ColumnLineageProps, LINEAGE_DIRECTIONS, type LineageEdgeSpec, type LineageTableSpec, lineageSpec } from "./ColumnLineage.js";

const LineageContext = createContext<Lineage | undefined>(undefined);

/** Makes a Lineage backend available to the lineage components below it. */
export function LineageProvider({ lineage, children }: { lineage: Lineage; children: ReactNode }) {
  useProvided("lineage", lineage);
  return <LineageContext.Provider value={lineage}>{children}</LineageContext.Provider>;
}

/** The Lineage backend if one is available, for places that must work without it. */
export function useOptionalLineage(override?: Lineage): Lineage | undefined {
  const fromContext = useContext(LineageContext);
  return useTraced("Lineage", override ?? fromContext);
}

/** The Lineage backend from the nearest `LineageProvider`, or the one passed in. */
export function useLineage(override?: Lineage): Lineage {
  const lineage = useOptionalLineage(override);
  if (!lineage) throw new Error("No Lineage backend: wrap the component in <LineageProvider> or pass lineage.");
  return lineage;
}

export interface ColumnLineageViewProps extends Omit<ColumnLineageProps, "tables" | "edges" | "truncated" | "selected"> {
  sourceId: string;
  /** The table to start from, as the backend names it. */
  table: string;
  /** The column to start from, chosen when the lineage arrives. Without it the walk starts from every column of the table. */
  column?: string;
  /** How many steps to walk. Without it the backend decides. */
  depth?: number;
  /** The chosen column, when the host keeps it. Defaults to `column`. */
  selected?: LineageColumnRef;
  /** A backend to use in place of the provider's. */
  lineage?: Lineage;
}

/** `ColumnLineage` read from the backend: the lineage of one column, or of a table's columns, as far as `depth`. */
export function ColumnLineageView({ sourceId, table, column, depth, lineage: given, selected, ...rest }: ColumnLineageViewProps) {
  const backend = useLineage(given);
  const direction = rest.direction ?? "both";
  const [found, setFound] = useState<{ tables: LineageTableSpec[]; edges: LineageEdgeSpec[]; truncated: boolean } | undefined>();
  const [error, setError] = useState<string | undefined>();
  // The column asked for starts chosen; a person's own choice then stands until another column is asked for.
  const [chosen, setChosen] = useState<LineageColumnRef | undefined>(column ? { table, column } : undefined);
  useEffect(() => setChosen(column ? { table, column } : undefined), [table, column]);
  useEffect(() => {
    let alive = true;
    setFound(undefined);
    setError(undefined);
    backend.getColumnLineage({ sourceId, table, column: column ?? "", direction: LINEAGE_DIRECTIONS[direction], depth: depth ?? 0 }).then(
      (response) => alive && setFound({ ...lineageSpec(response.lineage ?? ({ tables: [], edges: [] } as unknown as ColumnLineageMessage)), truncated: response.lineage?.truncated ?? false }),
      (e) => alive && setError(messageOf(e)),
    );
    return () => {
      alive = false;
    };
  }, [backend, sourceId, table, column, direction, depth]);

  if (error)
    return (
      <p className="sf-search-error" role="alert" data-error={error}>
        The lineage could not be read.
      </p>
    );
  if (!found) return <p className="sf-object-muted">Reading the lineage…</p>;
  if (found.edges.length === 0) return <p className="sf-object-muted">{`No lineage is recorded for ${column ? `${table}.${column}` : table}.`}</p>;
  return (
    <ColumnLineage
      {...rest}
      tables={found.tables}
      edges={found.edges}
      truncated={found.truncated}
      selected={selected ?? chosen}
      onSelect={(at) => {
        setChosen(at);
        rest.onSelect?.(at);
      }}
    />
  );
}
