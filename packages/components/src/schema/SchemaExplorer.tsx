import type { DataSource } from "@surfaces-ui/data";
import { type Column, type TableDetail, TableFormat, type TableSummary } from "@surfaces-ui/proto";
import { DENSITY_SCALE } from "@surfaces-ui/tokens";
import { type DragEvent, type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useDataSource } from "../data/DataSourceProvider.js";
import { messageOf } from "../data/useRowWindow.js";
import { useOptionalTheme } from "../theme/ThemeProvider.js";
import { numberFormat } from "../locale/locale.js";

/** A table or column, as handed to callbacks and placed on the clipboard when dragged. */
export interface SchemaRef {
  sourceId: string;
  /** Given when the source says which catalog the table is in. */
  catalog?: string;
  /** The schema, or the database on an engine that has no catalog above it. Given when the source says. */
  schema?: string;
  table: string;
  column?: string;
}

/** MIME type carrying a SchemaRef as JSON during drag and drop. */
export const SCHEMA_REF_MIME = "application/x-surfaces-ref+json";

export interface SchemaExplorerProps {
  sourceId: string;
  /** Called when a table or column is activated (click or Enter). */
  onSelect?(ref: SchemaRef, table: TableSummary): void;
  /** Called on double-click or Insert, with the name to insert into an editor. */
  onInsert?(name: string, ref: SchemaRef): void;
  /** Extra controls at the end of each table row, e.g. "add to context". */
  renderActions?(ref: SchemaRef, table: TableSummary): ReactNode;
  /** Height in px. Defaults to 420. */
  height?: number;
  dataSource?: DataSource;
  /** Accessible name. Defaults to "Tables". */
  label?: string;
  className?: string;
}

const FORMAT_LABEL: Partial<Record<TableFormat, string>> = {
  [TableFormat.PARQUET]: "Parquet",
  [TableFormat.CSV]: "CSV",
  [TableFormat.JSON]: "JSON",
  [TableFormat.ICEBERG]: "Iceberg",
  [TableFormat.DELTA]: "Delta",
};

type Node =
  | { kind: "table"; key: string; id: string; table: TableSummary; name: string; expanded: boolean }
  | { kind: "column"; key: string; id: string; table: TableSummary; column: Column }
  | { kind: "note"; key: string; text: string; error?: boolean };

const count = { format: (n: number) => numberFormat({ notation: "compact", maximumFractionDigits: 1 }).format(n) };

/**
 * A searchable tree of a source's tables and their columns. Columns load when
 * a table is opened; only visible rows are in the DOM, so catalogs with
 * thousands of tables stay fast. Items can be dragged into SqlEditor.
 */
export function SchemaExplorer(props: SchemaExplorerProps) {
  const { sourceId, height = 420 } = props;
  const dataSource = useDataSource(props.dataSource);
  const theme = useOptionalTheme();
  const rowHeight = DENSITY_SCALE[theme?.theme.density ?? "comfortable"].rowHeight - 4;

  const [search, setSearch] = useState("");
  const [tables, setTables] = useState<TableSummary[]>([]);
  const [status, setStatus] = useState<{ loading: boolean; error?: string }>({ loading: true });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<Record<string, TableDetail | { error: string } | "loading">>({});
  const [active, setActive] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  // Search runs on the backend so it works over catalogs too large to list.
  useEffect(() => {
    let current = true;
    setStatus({ loading: true });
    const timer = setTimeout(() => {
      dataSource
        .listTables({ sourceId, search: search.trim() })
        .then((response) => {
          if (!current) return;
          setTables(response.tables);
          setStatus({ loading: false });
        })
        .catch((error: unknown) => current && setStatus({ loading: false, error: messageOf(error) }));
    }, search ? 180 : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [dataSource, sourceId, search]);

  // A table is known by its whole reference, never its name alone: a source with several
  // databases lists the same name once for each, and rows that shared a name were drawn
  // on top of one another.
  const toggle = (id: string, table: TableSummary) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (details[id] === undefined) {
      setDetails((previous) => ({ ...previous, [id]: "loading" }));
      dataSource
        .describeTable({ sourceId, ref: { catalog: table.ref?.catalog, schema: table.ref?.schema, table: table.ref?.table ?? "" }, includeStats: true })
        .then((response) => setDetails((previous) => ({ ...previous, [id]: response.table ?? { error: "No details." } })))
        .catch((error: unknown) => setDetails((previous) => ({ ...previous, [id]: { error: messageOf(error) } })));
    }
  };

  // The schema is shown only when the tables listed are in more than one, and the catalog likewise.
  const qualified = useMemo(() => {
    const catalogs = new Set(tables.map((table) => table.ref?.catalog ?? ""));
    const schemas = new Set(tables.map((table) => `${table.ref?.catalog ?? ""}\u0000${table.ref?.schema ?? ""}`));
    return { catalog: catalogs.size > 1, schema: schemas.size > 1 };
  }, [tables]);

  const nodes = useMemo<Node[]>(() => {
    const out: Node[] = [];
    const seen = new Map<string, number>();
    for (const table of tables) {
      const name = table.ref?.table ?? "";
      const base = [table.ref?.catalog ?? "", table.ref?.schema ?? "", name].join("\u0000");
      // A source that lists one table twice still gets two rows that are told apart.
      const repeat = seen.get(base) ?? 0;
      seen.set(base, repeat + 1);
      const id = repeat ? `${base}\u0000${repeat}` : base;
      const open = expanded.has(id);
      out.push({ kind: "table", key: `t:${id}`, id, table, name, expanded: open });
      if (!open) continue;
      const detail = details[id];
      if (detail === undefined || detail === "loading") out.push({ kind: "note", key: `n:${id}`, text: "Loading columns…" });
      else if ("error" in detail) out.push({ kind: "note", key: `n:${id}`, text: detail.error, error: true });
      else detail.columns.forEach((column, at) => out.push({ kind: "column", key: `c:${id}\u0000${at}`, id, table, column }));
    }
    return out;
  }, [tables, expanded, details]);

  const listHeight = Math.max(rowHeight, height - 44);
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - 4);
  const last = Math.min(nodes.length, first + Math.ceil(listHeight / rowHeight) + 8);

  const refOf = (node: Node): SchemaRef | undefined => {
    if (node.kind === "note") return undefined;
    const { catalog, schema, table = "" } = node.table.ref ?? {};
    return { sourceId, ...(catalog ? { catalog } : {}), ...(schema ? { schema } : {}), table, ...(node.kind === "column" ? { column: node.column.name } : {}) };
  };
  /** What a table is drawn under: its schema, when the list holds more than one, and its catalog likewise. */
  const prefixOf = (ref: SchemaRef) => [qualified.catalog && ref.catalog, qualified.schema && ref.schema].filter(Boolean).map((part) => `${part}.`).join("");
  // The name put into an editor says which table it is when the name alone would not.
  const nameOf = (ref: SchemaRef) => ref.column ?? prefixOf(ref) + ref.table;

  const focusRow = (index: number) => {
    const clamped = Math.max(0, Math.min(nodes.length - 1, index));
    setActive(clamped);
    const element = list.current;
    if (!element) return;
    if (clamped * rowHeight < element.scrollTop) element.scrollTop = clamped * rowHeight;
    else if ((clamped + 1) * rowHeight > element.scrollTop + listHeight) element.scrollTop = (clamped + 1) * rowHeight - listHeight;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const node = nodes[active];
    const handled = () => event.preventDefault();
    if (event.key === "ArrowDown") return handled(), focusRow(active + 1);
    if (event.key === "ArrowUp") return handled(), focusRow(active - 1);
    if (event.key === "Home") return handled(), focusRow(0);
    if (event.key === "End") return handled(), focusRow(nodes.length - 1);
    if (!node) return;
    const ref = refOf(node);
    if (event.key === "ArrowRight" && node.kind === "table" && !node.expanded) return handled(), toggle(node.id, node.table);
    if (event.key === "ArrowLeft") {
      handled();
      if (node.kind === "table" && node.expanded) return toggle(node.id, node.table);
      if (node.kind !== "table") return focusRow(nodes.findIndex((n) => n.kind === "table" && n.id === (node.kind === "column" ? node.id : "")));
    }
    if (event.key === "Enter" && ref) return handled(), props.onSelect?.(ref, (node as { table: TableSummary }).table);
    if (event.key === "Insert" && ref) return handled(), props.onInsert?.(nameOf(ref), ref);
  };

  const drag = (ref: SchemaRef) => (event: DragEvent) => {
    event.dataTransfer.setData("text/plain", nameOf(ref));
    event.dataTransfer.setData(SCHEMA_REF_MIME, JSON.stringify(ref));
    event.dataTransfer.effectAllowed = "copy";
  };

  const rows = [];
  for (let index = first; index < last; index++) {
    const node = nodes[index]!;
    const ref = refOf(node);
    const common = {
      id: `sf-schema-${index}`,
      className: "sf-schema-row",
      "data-kind": node.kind,
      "data-active": index === active || undefined,
      style: { top: index * rowHeight, height: rowHeight },
    };
    if (node.kind === "note") {
      rows.push(
        <div key={node.key} {...common} role="treeitem" aria-level={2} aria-selected={false} data-error={node.error || undefined}>
          {node.text}
        </div>,
      );
      continue;
    }
    const detail = node.kind === "table" ? details[node.id] : undefined;
    const rowCount = detail && typeof detail === "object" && "rowCount" in detail ? detail.rowCount : undefined;
    rows.push(
      <div
        key={node.key}
        {...common}
        role="treeitem"
        aria-level={node.kind === "table" ? 1 : 2}
        aria-expanded={node.kind === "table" ? node.expanded : undefined}
        aria-selected={index === active}
        draggable
        onDragStart={drag(ref!)}
        onClick={() => {
          setActive(index);
          if (node.kind === "table") toggle(node.id, node.table);
          props.onSelect?.(ref!, node.table);
        }}
        onDoubleClick={() => props.onInsert?.(nameOf(ref!), ref!)}
      >
        {node.kind === "table" ? (
          <>
            <span className="sf-schema-caret" aria-hidden="true" data-open={node.expanded || undefined}>
              ▸
            </span>
            <span className="sf-schema-name">
              {prefixOf(ref!) && <span className="sf-schema-qualifier">{prefixOf(ref!)}</span>}
              {node.name}
            </span>
            {rowCount !== undefined && <span className="sf-schema-meta">{count.format(Number(rowCount))} rows</span>}
            {FORMAT_LABEL[node.table.format] && <span className="sf-schema-tag">{FORMAT_LABEL[node.table.format]}</span>}
            {props.renderActions && (
              <span className="sf-schema-actions" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                {props.renderActions(ref!, node.table)}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="sf-schema-name">{node.column.name}</span>
            <span className="sf-schema-meta">{node.column.nativeType.toLowerCase()}</span>
          </>
        )}
      </div>,
    );
  }

  return (
    <div className={["sf-schema", props.className].filter(Boolean).join(" ")} style={{ height }}>
      <input
        className="sf-input sf-schema-search"
        type="search"
        placeholder="Search tables"
        aria-label="Search tables"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setActive(0);
        }}
      />
      <div
        ref={list}
        className="sf-schema-list"
        role="tree"
        aria-label={props.label ?? "Tables"}
        aria-busy={status.loading}
        aria-activedescendant={nodes.length > 0 ? `sf-schema-${active}` : undefined}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <div style={{ height: nodes.length * rowHeight, position: "relative" }}>{rows}</div>
        {status.error && (
          <p className="sf-schema-empty" role="alert">
            {status.error}
          </p>
        )}
        {!status.loading && !status.error && tables.length === 0 && (
          <p className="sf-schema-empty">{search ? `No tables match “${search}”.` : "This source has no tables."}</p>
        )}
      </div>
    </div>
  );
}
