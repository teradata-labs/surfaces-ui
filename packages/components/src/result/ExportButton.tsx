import { type DataSource, queryErrorInfo } from "@surfaces-ui/data";
import { SortDirection } from "@surfaces-ui/proto";
import { useEffect, useRef, useState } from "react";
import { Button } from "../controls/Button.js";
import type { OnContext } from "../controls/context.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import { downloadBlob, exportCsv } from "../data/export.js";
import type { FilterInit, TimeTravelInit } from "../data/useRowWindow.js";
import { label as text, numberFormat } from "../locale/locale.js";

export interface ExportButtonProps {
  sourceId: string;
  /** The query whose whole result is saved, not only the rows a grid has on screen. */
  sql: string;
  /** The filters in force on the view this exports, so the file holds what the person sees. */
  filters?: FilterInit[];
  /** The order of the rows in the file. */
  sorts?: { column: string; desc?: boolean }[];
  /** Only these columns, in this order. Leave out for all of them. */
  columns?: string[];
  timeTravel?: TimeTravelInit;
  notBefore?: string;
  /** The file's name without its ending. Defaults to "export". */
  name?: string;
  /** The button's words. Defaults to "Download CSV". */
  label?: string;
  variant?: "default" | "primary" | "quiet";
  size?: "sm" | "md";
  /** The file was saved, with how many rows it holds and whether the server's row limit cut it short. */
  onExported?(result: { rows: number; truncated: boolean; filename: string }): void;
  /** Told each file a person saves, for an agent's next turn: its name and how many rows, never the rows. */
  onContext?: OnContext;
  dataSource?: DataSource;
  className?: string;
}

/**
 * Saves a query's whole result as a CSV file. The rows are streamed from the backend, so the file is not limited
 * to what a grid has loaded; the backend's own row limit is the only one, and the button says so when it was
 * reached. While it runs it counts the rows so far and becomes a Stop button.
 */
export function ExportButton(props: ExportButtonProps) {
  const { sourceId, sql, filters, sorts, columns, timeTravel, notBefore, name = "export" } = props;
  const dataSource = useDataSource(props.dataSource);
  const [state, setState] = useState<{ status: string; running?: AbortController; failed?: boolean }>({ status: "" });
  const running = useRef<AbortController | undefined>(undefined);
  // An export left running when the button goes away is stopped.
  useEffect(() => () => running.current?.abort(), []);

  const start = async () => {
    const controller = new AbortController();
    running.current = controller;
    setState({ status: text("result.preparing"), running: controller });
    const count = numberFormat();
    try {
      const result = await exportCsv(
        dataSource,
        { sourceId, timeTravel, notBefore, query: { baseSql: sql, filters, columns: columns ?? [], sorts: (sorts ?? []).map((sort) => ({ column: sort.column, direction: sort.desc ? SortDirection.DESC : SortDirection.ASC })) } },
        { signal: controller.signal, onProgress: (rows) => setState({ status: text("result.rowsSoFar", { count: count.format(rows) }), running: controller }) },
      );
      const filename = `${name}.csv`;
      downloadBlob(result.blob, filename);
      setState({ status: text(result.truncated ? "result.savedTruncated" : "result.saved", { count: count.format(result.rows) }) });
      props.onExported?.({ rows: result.rows, truncated: result.truncated, filename });
      props.onContext?.({ kind: "result.exported", summary: `Saved ${count.format(result.rows)} rows as ${filename}${result.truncated ? ", cut short by the server's row limit" : ""}`, subject: { filename, rows: result.rows, truncated: result.truncated } });
    } catch (error) {
      setState(controller.signal.aborted ? { status: text("result.exportStopped") } : { status: queryErrorInfo(error).message, failed: true });
    } finally {
      running.current = undefined;
    }
  };

  return (
    <span className={["sf-export", props.className].filter(Boolean).join(" ")}>
      {state.running ? (
        <Button variant={props.variant} size={props.size} onClick={() => state.running?.abort()}>
          {text("result.stopExport")}
        </Button>
      ) : (
        <Button variant={props.variant} size={props.size} onClick={() => void start()}>
          {props.label ?? text("result.downloadCsv")}
        </Button>
      )}
      {/* Progress is said politely; a failure is an alert. */}
      <span className="sf-export-status" role={state.failed ? "alert" : "status"} data-failed={state.failed || undefined}>
        {state.status}
      </span>
    </span>
  );
}
