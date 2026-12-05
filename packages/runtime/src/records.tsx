import { type ReactNode, createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SurfaceRuns } from "./operations.js";

// Records as the shell sees them. A record is one row of a read-only query, read once and laid where components
// read it (`/@record/<name>`), in a copy of the page's data that never leaves the view: it is not in what
// `onDataChange` reports, not in an action's `dataModel`, and so never in what an agent is sent. This package may
// not import the data layer, so reading the row is a slot the host fills (`ReadRecord`).

/** Where records are laid in the data a component reads. A page's own data cannot hold it and nothing writes it. */
export const RECORD_SCOPE = "@record";

/** One record to read: the read-only query, and the key that picks the row, bound as a filter and never spliced into the SQL. */
export interface RecordRequest {
  sourceId: string;
  sql: string;
  key: { column: string; value: string | number | boolean };
  /** The time an operation last changed this source: a backend that keeps results reads again. */
  notBefore?: string;
  signal?: AbortSignal;
}

/**
 * Reads the rows a record request matches, as plain values by column. It asks for two rows at most: one is the
 * record, none is "not found", two is a key that does not pick one row. `recordReader(dataSource)` in
 * `@surfaces-ui/components` is one over any `DataSource`; a team with its own data layer writes its own.
 */
export type ReadRecord = (request: RecordRequest) => Promise<readonly Record<string, unknown>[]>;

/** How reading one record stands. `row` stays while the same record is read again, so a page does not blink. */
export interface RecordState {
  status: "loading" | "ready" | "missing" | "many" | "failed" | "unread";
  row?: Record<string, unknown>;
}

/** A page's `record` with its key's value read from the page's data. */
export interface RecordToRead {
  sourceId: string;
  sql: string;
  key: { column: string; value: unknown };
}

const scalar = (value: unknown): value is string | number | boolean => (typeof value === "string" && value !== "") || (typeof value === "number" && Number.isFinite(value)) || typeof value === "boolean";

/**
 * Reads one record with the host's reader, and again when `notBefore` changes (an operation changed its source).
 * `unread` when there is no reader; `missing` when the key has no value or no row has it; `many` when the key picks
 * more than one row. What `AppView` uses for a page's `record`; a host drawing a page itself can use it and give the
 * row to `SurfaceView` as `records={{ page: row }}`.
 */
export function useRecord(record: RecordToRead | undefined, read: ReadRecord | undefined, notBefore?: string): RecordState | undefined {
  const value = record?.key.value;
  const which = record ? JSON.stringify([record.sourceId, record.sql, record.key.column, typeof value === "bigint" ? String(value) : value]) : undefined;
  const [state, setState] = useState<{ which: string; state: RecordState }>();
  useEffect(() => {
    if (!record || which === undefined) return;
    if (!read) return setState({ which, state: { status: "unread" } });
    const key = typeof value === "bigint" ? String(value) : value;
    if (!scalar(key)) return setState({ which, state: { status: "missing" } });
    const controller = new AbortController();
    // The same record read again keeps the row it has until the new one arrives.
    setState((current) => (current?.which === which && current.state.row ? current : { which, state: { status: "loading" } }));
    read({ sourceId: record.sourceId, sql: record.sql, key: { column: record.key.column, value: key }, ...(notBefore ? { notBefore } : {}), signal: controller.signal }).then(
      (rows) => {
        if (controller.signal.aborted) return;
        setState({ which, state: rows.length === 1 ? { status: "ready", row: rows[0]! } : { status: rows.length === 0 ? "missing" : "many" } });
      },
      () => {
        // The error may hold a detail of the server: the page says only that the record could not be read.
        if (!controller.signal.aborted) setState({ which, state: { status: "failed" } });
      },
    );
    return () => controller.abort();
  }, [which, read, notBefore]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!record || which === undefined) return undefined;
  return state?.which === which ? state.state : { status: read ? "loading" : "unread" };
}

/** How a renderer hands the surface the record it read, to be laid at `/@record/<its id>`. */
export const RecordSlots = createContext<((componentId: string, row: Record<string, unknown> | undefined) => void) | undefined>(undefined);

/**
 * For a renderer that reads one record itself (a record form): lays the row at `/@record/<componentId>` in the data
 * the surface's components read, so a heading or a `visibleWhen` beside it can bind to it. The row stays in the
 * view: it is not in the surface's data, in `onDataChange` or in anything sent to an agent. Give `undefined` while
 * there is none; the same row object must be given while it has not changed.
 */
export function useRecordSlot(componentId: string, row: Record<string, unknown> | undefined): void {
  const set = useContext(RecordSlots);
  useEffect(() => {
    if (!set || !row) return;
    set(componentId, row);
    return () => set(componentId, undefined);
  }, [set, componentId, row]);
}

/** One place with changes a person has not saved. */
export interface UnsavedChange {
  surfaceId: string;
  componentId: string;
  /** What it is, for the question: "Ticket". */
  label: string;
}

/** The unsaved changes of what is drawn under one shell. */
export class UnsavedStore {
  private held = new Map<string, UnsavedChange>();
  private listeners = new Set<() => void>();
  private snapshot: readonly UnsavedChange[] = [];
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  list = (): readonly UnsavedChange[] => this.snapshot;
  set(key: string, change: UnsavedChange | undefined) {
    if (change) this.held.set(key, change);
    else if (!this.held.delete(key)) return;
    this.snapshot = [...this.held.values()];
    for (const listener of [...this.listeners]) listener();
  }
}

const Unsaved = createContext<UnsavedStore | undefined>(undefined);
const NONE: readonly UnsavedChange[] = [];

/**
 * Collects the unsaved changes of everything drawn inside it. `AppView` draws one and asks before it leaves a page
 * that has any; a host drawing surfaces itself draws one around them and reads `store.list()` before it moves on.
 */
export function UnsavedScope({ store, children }: { store: UnsavedStore; children: ReactNode }) {
  return <Unsaved.Provider value={store}>{children}</Unsaved.Provider>;
}

/**
 * For a renderer that holds a draft: says whether it has changes a person has not saved, so the shell asks before
 * it leaves the page and the browser asks before the tab closes. With no shell above, nothing happens.
 */
export function useUnsavedChanges(componentId: string, unsaved: boolean, label: string): void {
  const store = useContext(Unsaved);
  const surfaceId = useContext(SurfaceRuns)?.surfaceId ?? "";
  useEffect(() => {
    if (!store || !unsaved) return;
    const key = `${surfaceId}\n${componentId}`;
    store.set(key, { surfaceId, componentId, label });
    return () => store.set(key, undefined);
  }, [store, surfaceId, componentId, unsaved, label]);
}

/**
 * For a shell: the changes not saved under `store`, and the browser's own question before the tab closes or
 * reloads while there are any. The browser words that question itself.
 */
export function useUnsavedGuard(store: UnsavedStore): readonly UnsavedChange[] {
  const open = useSyncExternalStore(store.subscribe, store.list, () => NONE);
  const any = open.length > 0;
  useEffect(() => {
    if (!any || typeof window === "undefined") return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers ask only when this is set.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [any]);
  return open;
}

/** A store that lives as long as the component that asked for it. */
export function useUnsavedStore(): UnsavedStore {
  const store = useRef<UnsavedStore | undefined>(undefined);
  return useMemo(() => (store.current ??= new UnsavedStore()), []);
}
