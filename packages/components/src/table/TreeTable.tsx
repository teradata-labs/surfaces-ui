import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { OnContext } from "../controls/context.js";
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
  /**
   * Rows can be picked, several at once: a check mark on each row (a press on it, or Space on the row) adds the row to
   * the selection or takes it out. Off by default. The row's `aria-selected` is what assistive technology reads; the
   * mark is drawn, not a second control.
   */
  checkboxes?: boolean;
  /** The ids of the rows picked, when the host holds them. Leave out to let the table hold them. */
  selected?: string[];
  /** Picked at first, when the table holds them. */
  defaultSelected?: string[];
  /** Every change of the rows picked, as the ids that would be picked. */
  onSelectedChange?(selected: string[]): void;
  /** A row was chosen: Enter on it, or a press on its name. */
  onRowClick?(row: TreeRow): void;
  /**
   * The most room the table takes, in pixels. Past that it scrolls under its headings and only the rows in view are
   * in the page, so a tree of many thousands of open rows costs what one screen of them does. Defaults to 480.
   */
  height?: number;
  /** Each row's height in pixels, the same for every row so the rows out of view can be counted. Defaults to 36. */
  rowHeight?: number;
  /** Told each row a person opens, closes or chooses, for an agent's next turn. */
  onContext?: OnContext;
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

/** A line of the table: a row, or the line under an open row whose rows are still being fetched. */
export type TreeLine = { kind: "row"; item: FlatTreeRow } | { kind: "waiting"; item: FlatTreeRow };

/** Every line in order, with a waiting line under each open row that has no rows yet. */
export function treeLines(flat: FlatTreeRow[]): TreeLine[] {
  return flat.flatMap((item): TreeLine[] => (item.open && item.row.hasChildren && !item.row.children ? [{ kind: "row", item }, { kind: "waiting", item }] : [{ kind: "row", item }]));
}

/** Which lines are drawn for a scroll position: those in view and a few either side. */
export function treeWindow(count: number, scrollTop: number, height: number, rowHeight: number, spare = 6): { first: number; last: number } {
  const first = Math.max(0, Math.min(count, Math.floor(scrollTop / rowHeight)) - spare);
  return { first, last: Math.min(count, Math.floor(scrollTop / rowHeight) + Math.ceil(height / rowHeight) + spare) };
}

/**
 * Rows that hold other rows, to any depth: a chart of accounts, an organisation, a bill of materials. A tree
 * grid: each row says its level and whether it is open, Right opens a row or steps into it, Left closes it or steps
 * out to its parent, Up and Down move between rows, Home and End go to the first and last. Past `height` it scrolls
 * under its headings and draws only the rows in view. It sums and sorts nothing itself: a parent's totals are the
 * host's to give.
 */
export function TreeTable(props: TreeTableProps) {
  const { label, columns, rows, onLoadChildren, onRowClick, height = 480, rowHeight = 36 } = props;
  const [held, setHeld] = useState<string[]>(props.defaultExpanded ?? []);
  const expanded = useMemo(() => new Set(props.expanded ?? held), [props.expanded, held]);
  const flat = useMemo(() => flattenTree(rows, expanded), [rows, expanded]);
  const lines = useMemo(() => treeLines(flat), [flat]);
  const lineOf = useMemo(() => new Map(lines.flatMap((line, index) => (line.kind === "row" ? [[line.item.row.id, index] as const] : []))), [lines]);
  const [active, setActive] = useState<string | undefined>();
  const [heldPicks, setHeldPicks] = useState<string[]>(props.defaultSelected ?? []);
  const picks = useMemo(() => new Set(props.selected ?? heldPicks), [props.selected, heldPicks]);
  const togglePick = (row: TreeRow) => {
    const next = new Set(picks);
    const on = !next.has(row.id);
    if (on) next.add(row.id);
    else next.delete(row.id);
    if (props.selected === undefined) setHeldPicks([...next]);
    props.onSelectedChange?.([...next]);
    props.onContext?.({ kind: "row.picked", summary: `${on ? "Picked" : "Unpicked"} ${nameOf(row)} in ${label}; ${next.size} picked`, subject: { id: row.id, picked: on } });
  };
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [scrollTop, setScrollTop] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  // The headings take one row of the room.
  const { first, last } = treeWindow(lines.length, scrollTop, Math.max(rowHeight, height - rowHeight), rowHeight);
  // The one row in the tab order: the one last moved to while it is drawn, or the first that is.
  const drawn = (id: string | undefined) => id !== undefined && (lineOf.get(id) ?? -1) >= first && (lineOf.get(id) ?? -1) < last;
  const current = drawn(active) ? active : lines.slice(first, last).find((line) => line.kind === "row")?.item.row.id;
  // Focus goes to a row once it is drawn, which for one out of view is after the scroll.
  const wanted = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (wanted.current === undefined) return;
    const row = body.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(wanted.current)}"]`);
    if (!row) return;
    wanted.current = undefined;
    row.focus();
  });

  const setOpen = (item: FlatTreeRow, open: boolean) => {
    const next = new Set(expanded);
    if (open) next.add(item.row.id);
    else next.delete(item.row.id);
    if (props.expanded === undefined) setHeld([...next]);
    props.onExpandedChange?.([...next]);
    props.onContext?.({ kind: open ? "row.opened" : "row.closed", summary: `${open ? "Opened" : "Closed"} ${nameOf(item.row)} in ${label}`, subject: { id: item.row.id, level: item.level } });
    if (open && item.row.hasChildren && !item.row.children) {
      setFailed(({ [item.row.id]: _gone, ...rest }) => rest);
      void Promise.resolve()
        .then(() => onLoadChildren?.(item.row))
        .catch((error: unknown) => setFailed((all) => ({ ...all, [item.row.id]: error instanceof Error ? error.message : String(error) })));
    }
  };
  const nameOf = (row: TreeRow) => (typeof row.cells[columns[0]?.id ?? ""] === "string" ? (row.cells[columns[0]!.id] as string) : row.id);
  const pick = (row: TreeRow) => {
    onRowClick?.(row);
    props.onContext?.({ kind: "row.selected", summary: `Chose ${nameOf(row)} in ${label}`, subject: { id: row.id } });
  };
  const focusRow = (id: string | undefined) => {
    const index = id === undefined ? undefined : lineOf.get(id);
    if (id === undefined || index === undefined) return;
    // Brought into view first: a row out of view is not in the page to focus.
    const element = scroller.current;
    if (element) {
      const room = Math.max(rowHeight, element.clientHeight - rowHeight);
      if (index * rowHeight < element.scrollTop) element.scrollTop = index * rowHeight;
      else if ((index + 1) * rowHeight > element.scrollTop + room) element.scrollTop = (index + 1) * rowHeight - room;
      setScrollTop(element.scrollTop);
    }
    wanted.current = id;
    setActive(id);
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
    if (event.key === " " && props.checkboxes) {
      event.preventDefault();
      togglePick(item.row);
      return;
    }
    if (event.key === "Enter" && onRowClick) {
      event.preventDefault();
      pick(item.row);
    }
  };

  if (rows.length === 0) return <div className={["sf-tree-table-empty", props.className].filter(Boolean).join(" ")}>{props.empty ?? text("tree.empty")}</div>;
  const firstColumn = columns[0];
  const flatIndex = new Map(flat.map((item, index) => [item.row.id, index] as const));
  const spacer = (key: string, count: number) =>
    count > 0 ? (
      // biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: a spacer row stands for the rows not drawn and holds nothing to reach.
      // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a table row cannot take focus.
      <tr key={key} className="sf-tree-spacer" role="presentation" aria-hidden="true">
        <td colSpan={columns.length} style={{ height: count * rowHeight }} />
      </tr>
    ) : null;
  return (
    // The scrolling box is reachable by keyboard through its rows, one of which is always in the tab order.
    <div ref={scroller} className={["sf-tree-table-scroll", props.className].filter(Boolean).join(" ")} style={{ maxHeight: height }} onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
      <table className="sf-tree-table" role="treegrid" aria-label={label} aria-rowcount={lines.length + 1} aria-multiselectable={props.checkboxes || undefined}>
        <thead>
          <tr aria-rowindex={1} style={{ height: rowHeight }}>
            {columns.map((column) => (
              <th key={column.id} scope="col" data-align={column.align}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body}>
          {spacer("above", first)}
          {lines.slice(first, last).map((line, offset) => {
            const item = line.item;
            const { row } = item;
            const rowIndex = first + offset + 2;
            if (line.kind === "waiting") {
              return (
                <tr key={`${row.id}:loading`} aria-level={item.level + 1} aria-rowindex={rowIndex} className="sf-tree-waiting" style={{ height: rowHeight }}>
                  <td role="gridcell" colSpan={columns.length} style={{ paddingInlineStart: `calc(var(--sf-space-3) + ${item.level} * var(--sf-space-6) + var(--sf-space-6))` }}>
                    {failed[row.id] ? <span role="alert">{text("tree.failed", { message: failed[row.id]! })}</span> : <span role="status">{text("tree.loading")}</span>}
                  </td>
                </tr>
              );
            }
            return (
              <tr
                key={row.id}
                data-row={row.id}
                aria-level={item.level}
                aria-posinset={item.position}
                aria-setsize={item.size}
                aria-rowindex={rowIndex}
                aria-expanded={item.branch ? item.open : undefined}
                aria-selected={props.checkboxes ? picks.has(row.id) : undefined}
                data-picked={(props.checkboxes && picks.has(row.id)) || undefined}
                tabIndex={row.id === current ? 0 : -1}
                style={{ height: rowHeight }}
                onFocus={(event) => event.target === event.currentTarget && setActive(row.id)}
                onKeyDown={(event) => onKeyDown(event, item, flatIndex.get(row.id) ?? 0)}
              >
                {columns.map((column) =>
                  column === firstColumn ? (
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
                        {props.checkboxes && <span className="sf-tree-check" aria-hidden="true" data-checked={picks.has(row.id) || undefined} onClick={() => togglePick(row)} />}
                        {onRowClick ? (
                          <button type="button" className="sf-tree-pick" tabIndex={-1} onClick={() => pick(row)}>
                            {row.cells[column.id]}
                          </button>
                        ) : (
                          <span className="sf-tree-label">{row.cells[column.id]}</span>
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
          })}
          {spacer("below", lines.length - last)}
        </tbody>
      </table>
    </div>
  );
}
