import { Icon, bookmarkIcon, removeIcon, runIcon } from "@surfaces-ui/icons";
import { useMemo, useState } from "react";
import { Avatar } from "../controls/Avatar.js";
import { Button } from "../controls/Button.js";
import { ChipGroup } from "../controls/Choices.js";
import { StatusBadge } from "../controls/StatusBadge.js";
import { dateFormat, label as text, numberFormat } from "../locale/locale.js";

/** One query that was run, with whatever the host knows about how it went. Only `sql` and `ranAt` are needed. */
export interface QueryHistoryRun {
  /** Tells two runs of the same SQL apart. Defaults to `ranAt`. */
  id?: string;
  sql: string;
  /** ISO 8601 time the query was run. */
  ranAt: string;
  status?: "running" | "done" | "failed" | "cancelled";
  durationMs?: number;
  rowCount?: number;
  /** Why it failed, in the engine's words. */
  error?: string;
  /** The source it ran against, as a person knows it: "Warehouse". */
  source?: string;
  /** Who ran it, where several people share a history. */
  by?: string;
  /** A name a person gave it when saving. Shown in place of the SQL's first words. */
  name?: string;
  /** Kept by a person: listed first, under "Saved", whatever its age. */
  saved?: boolean;
}

export interface QueryHistoryProps {
  /** The runs to list. Any order: they are shown newest first. */
  runs: QueryHistoryRun[];
  /** A run was chosen: put its SQL back in the editor. */
  onOpen?(run: QueryHistoryRun): void;
  /** Run this one again. The component never runs SQL itself. */
  onRunAgain?(run: QueryHistoryRun): void;
  /** Keep a run, or stop keeping it. With it each run has a save button. */
  onSave?(run: QueryHistoryRun, saved: boolean): void;
  /** Take a run out of the history. */
  onRemove?(run: QueryHistoryRun): void;
  /** Show the search box and the Saved and Failed chips. Defaults to on once there are more than six runs. */
  search?: boolean;
  /** The list's name for assistive technology. Defaults to "Query history". */
  label?: string;
  /** Said when there are no runs at all. */
  emptyMessage?: string;
  /** The time "today" is counted from. For tests and server rendering; defaults to now. */
  now?: Date;
  className?: string;
}

/** SQL with each block comment replaced by a space, in one pass: a pattern for it can be made to take far too long on a long run of unclosed comments. */
function withoutBlockComments(sql: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = sql.indexOf("/*", at);
    if (open < 0) return out + sql.slice(at);
    const close = sql.indexOf("*/", open + 2);
    // A comment that never closes is left as it is written, as before.
    if (close < 0) return out + sql.slice(at);
    out += `${sql.slice(at, open)} `;
    at = close + 2;
  }
}

/** The start of a query on one line: comments and line breaks out, cut to `max` characters. */
export function sqlPreview(sql: string, max = 160): string {
  const plain = withoutBlockComments(sql)
    .replace(/--[^\n]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

export type QueryHistoryShow = "all" | "saved" | "failed";

/** The runs that match what was typed (in the SQL, the name, the source or the person) and the chip chosen. */
export function filterRuns(runs: QueryHistoryRun[], words: string, show: QueryHistoryShow = "all"): QueryHistoryRun[] {
  const terms = words.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return runs.filter((run) => {
    if (show === "saved" && !run.saved) return false;
    if (show === "failed" && run.status !== "failed") return false;
    const haystack = [run.sql, run.name, run.source, run.by].filter(Boolean).join(" ").toLocaleLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** Runs under the day they were run, newest day and newest run first; saved runs in a group of their own at the top. */
export function groupRunsByDay(runs: QueryHistoryRun[], now = new Date()): { key: string; label: string; runs: QueryHistoryRun[] }[] {
  const newest = [...runs].sort((a, b) => b.ranAt.localeCompare(a.ranAt));
  const saved = newest.filter((run) => run.saved);
  const groups = new Map<string, { key: string; label: string; runs: QueryHistoryRun[] }>();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  for (const run of newest.filter((r) => !r.saved)) {
    const at = new Date(run.ranAt);
    const key = Number.isNaN(at.getTime()) ? "unknown" : dayKey(at);
    const label =
      key === "unknown"
        ? text("history.undated")
        : key === dayKey(now)
          ? text("history.today")
          : key === dayKey(yesterday)
            ? text("history.yesterday")
            : dateFormat({ weekday: "short", day: "numeric", month: "short", ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) }).format(at);
    if (!groups.has(key)) groups.set(key, { key, label, runs: [] });
    groups.get(key)!.runs.push(run);
  }
  return [...(saved.length > 0 ? [{ key: "saved", label: text("history.saved"), runs: saved }] : []), ...groups.values()];
}

/** "320 ms", "4.2 s", "3 min 5 s". */
export function queryDurationText(ms: number): string {
  if (ms < 1000) return text("history.ms", { value: Math.round(ms) });
  if (ms < 60_000) return text("history.seconds", { value: numberFormat({ maximumFractionDigits: ms < 10_000 ? 1 : 0 }).format(ms / 1000) });
  return text("history.minutes", { minutes: Math.floor(ms / 60_000), seconds: Math.round((ms % 60_000) / 1000) });
}

/**
 * The queries a person has run, newest first under the day they ran, to find one again: search by any word in the
 * SQL, open one back into the editor, run it again, or keep it. Saved queries stay at the top under their names.
 * It shows what it is given and keeps nothing itself, so the history is the host's (`createQueryRuns` in
 * `@surfaces-ui/state` records `{ sql, ranAt }`, which is all a run needs), and it never runs SQL.
 */
export function QueryHistory({ runs, onOpen, onRunAgain, onSave, onRemove, search, label, emptyMessage, now, className }: QueryHistoryProps) {
  const [words, setWords] = useState("");
  const [show, setShow] = useState<QueryHistoryShow>("all");
  const tools = search ?? runs.length > 6;
  const matching = useMemo(() => filterRuns(runs, words, show), [runs, words, show]);
  const groups = useMemo(() => groupRunsByDay(matching, now), [matching, now]);
  const name = label ?? text("history.label");
  const time = dateFormat({ hour: "numeric", minute: "2-digit" });
  const full = dateFormat({ dateStyle: "medium", timeStyle: "medium" });
  return (
    <section className={["sf-history", "sf-container", className].filter(Boolean).join(" ")} aria-label={name}>
      {tools && (
        <div className="sf-history-tools">
          <input className="sf-input sf-history-search" type="search" aria-label={text("history.search")} placeholder={text("history.search")} value={words} onChange={(event) => setWords(event.target.value)} />
          <ChipGroup
            label={text("history.show")}
            value={show}
            onChange={(value) => setShow((value || "all") as QueryHistoryShow)}
            options={[
              { value: "all", label: text("history.all") },
              { value: "saved", label: text("history.saved") },
              { value: "failed", label: text("history.failed") },
            ]}
          />
        </div>
      )}
      <p className="sf-history-count" role="status">
        {runs.length === 0 ? (emptyMessage ?? text("history.empty")) : matching.length === 0 ? text("history.noMatch") : tools ? text("history.count", { count: matching.length }) : ""}
      </p>
      {groups.map((group) => (
        <div key={group.key} className="sf-history-group" role="group" aria-label={group.label}>
          <p className="sf-history-day" aria-hidden="true">
            {group.label}
          </p>
          <ul className="sf-history-list">
            {group.runs.map((run) => {
              const at = new Date(run.ranAt);
              const dated = !Number.isNaN(at.getTime());
              const title = run.name ?? sqlPreview(run.sql);
              return (
                <li key={run.id ?? run.ranAt} className="sf-history-run sf-controls-host" data-status={run.status}>
                  <button type="button" className="sf-history-open" onClick={() => onOpen?.(run)} disabled={!onOpen} title={run.name ? sqlPreview(run.sql, 400) : undefined}>
                    <span className={run.name ? "sf-history-name" : "sf-history-sql"}>{title}</span>
                    <span className="sf-history-meta">
                      {dated && (
                        <time dateTime={run.ranAt} title={full.format(at)}>
                          {group.key === "saved" ? dateFormat({ dateStyle: "medium" }).format(at) : time.format(at)}
                        </time>
                      )}
                      {run.durationMs !== undefined && <span>{queryDurationText(run.durationMs)}</span>}
                      {run.rowCount !== undefined && <span>{text("history.rows", { count: numberFormat().format(run.rowCount) })}</span>}
                      {run.source && <span>{run.source}</span>}
                      {run.by && (
                        <span className="sf-history-by">
                          <Avatar name={run.by} size="sm" decorative />
                          {run.by}
                        </span>
                      )}
                    </span>
                  </button>
                  <span className="sf-history-side">
                    {run.status === "failed" && <StatusBadge tone="danger" label={text("history.failed")} description={run.error} />}
                    {run.status === "running" && <StatusBadge tone="info" label={text("history.running")} />}
                    {run.status === "cancelled" && <StatusBadge label={text("history.cancelled")} />}
                    {onRunAgain && <Button iconOnly variant="quiet" size="sm" label={text("history.runAgain")} icon={<Icon icon={runIcon} />} onClick={() => onRunAgain(run)} />}
                    {onSave && (
                      <Button iconOnly variant="quiet" size="sm" label={run.saved ? text("history.unsave") : text("history.save")} aria-pressed={!!run.saved} className="sf-history-save" icon={<Icon icon={bookmarkIcon} />} onClick={() => onSave(run, !run.saved)} />
                    )}
                    {onRemove && <Button iconOnly variant="quiet" size="sm" label={text("history.remove")} icon={<Icon icon={removeIcon} />} onClick={() => onRemove(run)} />}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
