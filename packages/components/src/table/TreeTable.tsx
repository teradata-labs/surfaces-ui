import { type KeyboardEvent, type ReactNode, useMemo, useRef, useState } from "react";
import { label as text } from "../locale/locale.js";

/** One row of a tree: its cells by column id, and the rows beneath it. */
export interface TreeRow {
  id: string;
  /** What each column shows, by column id. */
  cells: Record<string, ReactNode>;
  /** The rows beneath this one, when the host has them. */
  children?: TreeRow[];
  /** There are rows beneath that the host has not fetched: opening the row asks for them (`onLoadChildren`). */
  hasChildren?: boolean;
}

export interface TreeColumn {
  id: string;
  label: string;
  /** Numbers read best against the end edge. */
  align?: "start" | "end";
}

export interface TreeTableProps {
  /** The table's name for assistive technology: "Chart of accounts". */
  label: string;
  /** The first column holds each row's name and is indented by its depth. */
  columns: TreeColumn[];
  rows: TreeRow[];
  /** The ids of the open rows, when the host holds them. Leave out to let the table hold them. */
  expanded?: string[];
  /** Open at first, when the table holds them. */
  defaultExpanded?: string[];
  /** Every change asked for, as the ids that would be open. */
  onExpandedChange?(expanded: string[]): void;
  /**
   * A row with `hasChildren` was opened and its rows are wanted. The host fetches them and passes the row again
   * with `children`; until then the row says it is loading. A promise that fails is shown in the row's place.
   */
  onLoadChildren?(row: TreeRow): void | Promise<void>;
  /** A row was chosen: Enter on it, or a press on its name. */
  onRowClick?(row: TreeRow): void;
  /** Shown when there are no rows. */
  empty?: ReactNode;
  className?: string;
}

export interface FlatTreeRow {
  row: TreeRow;
  /** 1 for a top row. */
  level: number;
  /** Where the row is among its siblings, from 1, and how many there are. */
  position: number;
  size: number;
  parent?: string;
  /** Whether it can be opened at all. */
  branch: boolean;
  open: boolean;
}

/** The rows in view, top to bottom: every top row, and the rows beneath each open one. */
export function flattenTree(rows: TreeRow[], expanded: ReadonlySet<string>, level = 1, parent?: string): FlatTreeRow[] {
  return rows.flatMap((row, index) => {
    const branch = Boolean(row.children?.length) || Boolean(row.hasChildren);
    const open = branch && expanded.has(row.id);
    return [{ row, level, position: index + 1, size: rows.length, parent, branch, open }, ...(open && row.children ? flattenTree(row.children, expanded, level + 1, row.id) : [])];
  });
}

/**
 * Rows that hold other rows, to any depth: a chart of accounts, an organisation, a bill of materials. A tree
 * grid: each row says its level and whether it is open, Right opens a row or steps into it, Left closes it or steps
 * out to its parent, Up and Down move between rows, Home and End go to the first and last. It sums and sorts
 * nothing itself: a parent's totals are the host's to give.
 */
export function TreeTable(props: TreeTableProps) {
  const { label, columns, rows, onLoadChildren, onRowClick } = props;
  const [held, setHeld] = useState<string[]>(props.defaultExpanded ?? []);
  const expanded = useMemo(() => new Set(props.expanded ?? held), [props.expanded, held]);
  const flat = useMemo(() => flattenTree(rows, expanded), [rows, expanded]);
  const [active, setActive] = useState<string | undefined>();
  const [failed, setFailed] = useState<Record<string, string>>({});
  const body = useRef<HTMLTableSectionElement>(null);
  // The one row in the tab order: the one last moved to, or the first.
  const current = flat.some((item) => item.row.id === active) ? active : flat[0]?.row.id;

  const setOpen = (item: FlatTreeRow, open: boolean) => {
    const next = new Set(expanded);
    if (open) next.add(item.row.id);
    else next.delete(item.row.id);
    if (props.expanded === undefined) setHeld([...next]);
    props.onExpandedChange?.([...next]);
    if (open && item.row.hasChildren && !item.row.children) {
      setFailed(({ [item.row.id]: _gone, ...rest }) => rest);
      void Promise.resolve()
        .then(() => onLoadChildren?.(item.row))
        .catch((error: unknown) => setFailed((all) => ({ ...all, [item.row.id]: error instanceof Error ? error.message : String(error) })));
    }
  };
  const focusRow = (id: string | undefined) => {
    if (id === undefined) return;
    setActive(id);
    body.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, item: FlatTreeRow, index: number) => {
    if (event.target !== event.currentTarget) return;
    const go = (to: string | undefined) => {
      event.preventDefault();
      focusRow(to);
    };
    if (event.key === "ArrowDown") return go(flat[index + 1]?.row.id);
    if (event.key === "ArrowUp") return go(flat[index - 1]?.row.id);
    if (event.key === "Home") return go(flat[0]?.row.id);
    if (event.key === "End") return go(flat[flat.length - 1]?.row.id);
    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (item.branch && !item.open) setOpen(item, true);
      else if (item.open) focusRow(flat[index + 1]?.row.id);
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (item.open) setOpen(item, false);
      else focusRow(item.parent);
      return;
    }
    if (event.key === "Enter" && onRowClick) {
      event.preventDefault();
      onRowClick(item.row);
    }
  };

  if (rows.length === 0) return <div className={["sf-tree-table-empty", props.className].filter(Boolean).join(" ")}>{props.empty ?? text("tree.empty")}</div>;
  const first = columns[0];
  return (
    <div className={["sf-tree-table-scroll", props.className].filter(Boolean).join(" ")}>
      <table className="sf-tree-table" role="treegrid" aria-label={label}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.id} scope="col" data-align={column.align}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body}>
          {flat.flatMap((item, index) => {
            const { row } = item;
            const waiting = item.open && row.hasChildren && !row.children;
            const line = (
              <tr
                key={row.id}
                data-row={row.id}
                aria-level={item.level}
                aria-posinset={item.position}
                aria-setsize={item.size}
                aria-expanded={item.branch ? item.open : undefined}
                tabIndex={row.id === current ? 0 : -1}
                onFocus={(event) => event.target === event.currentTarget && setActive(row.id)}
                onKeyDown={(event) => onKeyDown(event, item, index)}
              >
                {columns.map((column) =>
                  column === first ? (
                    <th key={column.id} scope="row" role="rowheader" style={{ paddingInlineStart: `calc(var(--sf-space-3) + ${item.level - 1} * var(--sf-space-6))` }}>
                      <span className="sf-tree-name">
                        {item.branch ? (
                          // The row itself is what opens for a keyboard (Right and Left); this is for a pointer.
                          <button type="button" className="sf-tree-toggle" tabIndex={-1} aria-label={text(item.open ? "tree.close" : "tree.open", { name: typeof row.cells[column.id] === "string" ? (row.cells[column.id] as string) : row.id })} onClick={() => setOpen(item, !item.open)}>
                            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-open={item.open || undefined}>
                              <path d="M6 4l4 4-4 4" />
                            </svg>
                          </button>
                        ) : (
                          <span className="sf-tree-leaf" aria-hidden="true" />
                        )}
                        {onRowClick ? (
                          <button type="button" className="sf-tree-pick" tabIndex={-1} onClick={() => onRowClick(row)}>
                            {row.cells[column.id]}
                          </button>
                        ) : (
                          <span>{row.cells[column.id]}</span>
                        )}
                      </span>
                    </th>
                  ) : (
                    <td key={column.id} role="gridcell" data-align={column.align}>
                      {row.cells[column.id]}
                    </td>
                  ),
                )}
              </tr>
            );
            if (!waiting) return [line];
            return [
              line,
              <tr key={`${row.id}:loading`} aria-level={item.level + 1} className="sf-tree-waiting">
                <td role="gridcell" colSpan={columns.length} style={{ paddingInlineStart: `calc(var(--sf-space-3) + ${item.level} * var(--sf-space-6) + var(--sf-space-6))` }}>
                  {failed[row.id] ? <span role="alert">{text("tree.failed", { message: failed[row.id]! })}</span> : <span role="status">{text("tree.loading")}</span>}
                </td>
              </tr>,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
