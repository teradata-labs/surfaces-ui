import { type Pipeline, type Run, CheckSeverity } from "@surfaces-ui/proto";
import type { Pipelines } from "@surfaces-ui/data";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OnContext } from "../controls/context.js";
import { messageOf } from "../data/useRowWindow.js";
import { dateFormat, numberFormat } from "../locale/locale.js";
import { checkText } from "./DatasetReview.js";
import { usePipelines } from "./PipelineView.js";

/** One run the scorecard has a column for. */
export interface QualityRun {
  id: string;
  /** When it started, ISO 8601. */
  at: string;
}

/** One check and how it went in each run. */
export interface QualityCheck {
  name: string;
  /** The check in words: "order_id never repeats". */
  description?: string;
  /** Whether a failure stops what reads the dataset, or only warns. */
  severity: "fail" | "warn";
  /** Rows that broke it in each run, one entry per run and in the runs' order; `null` where the run did not make the check. */
  results: (number | null)[];
  /** False when there is no query for the rows that break it, so none is offered. */
  canOpenFailing?: boolean;
}

export interface QualityDataset {
  name: string;
  checks: QualityCheck[];
}

export type QualityState = "pass" | "fail" | "warn" | "unknown";

/** Where a check stands: how it went the last time it was made, and how long that has been so. */
export interface QualityStanding {
  state: QualityState;
  /** Rows that broke it the last time it was made. */
  failedRecords?: number;
  /** The run it was last made in, as an index into the runs. */
  lastRun?: number;
  /** How many runs in a row, of those that made it, ended the way the last one did. */
  streak: number;
  /** The first run of that streak, as an index into the runs. */
  since?: number;
  /** True when the run before the streak ended the other way: it began failing, or it recovered. */
  turned: boolean;
  /** Runs that made the check, and how many of those it passed. */
  made: number;
  passed: number;
}

const stateOf = (failed: number | null | undefined, severity: QualityCheck["severity"]): QualityState => (failed == null ? "unknown" : failed > 0 ? severity : "pass");

/** Reads a check's results. Nothing here counts rows: it reads what each run reported. */
export function qualityStanding(check: QualityCheck): QualityStanding {
  const made = check.results.map((failed, run) => ({ failed, run })).filter((r): r is { failed: number; run: number } => r.failed != null);
  const last = made.at(-1);
  if (!last) return { state: "unknown", streak: 0, turned: false, made: 0, passed: 0 };
  const failing = last.failed > 0;
  let streak = 0;
  for (let i = made.length - 1; i >= 0 && made[i]!.failed > 0 === failing; i--) streak++;
  return {
    state: stateOf(last.failed, check.severity),
    failedRecords: last.failed,
    lastRun: last.run,
    streak,
    since: made[made.length - streak]!.run,
    turned: streak < made.length,
    made: made.length,
    passed: made.filter((r) => r.failed === 0).length,
  };
}

/**
 * A pipeline's runs as the scorecard draws them: each dataset's checks with how each went in the last `limit` runs
 * that made any check, oldest first. A run that only checked the pipeline and built nothing is left out.
 */
export function qualityOf(pipeline: Pipeline, runs: Run[], limit = 12): { runs: QualityRun[]; datasets: QualityDataset[] } {
  const kept = runs
    .filter((run) => !run.dryRun && run.datasetRuns.some((d) => d.checks.length > 0))
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .slice(-limit);
  const latest = kept.at(-1);
  const datasets = pipeline.datasets
    .filter((dataset) => dataset.checks.length > 0)
    .map((dataset) => ({
      name: dataset.name,
      checks: dataset.checks.map((check) => {
        const found = (run: Run) => run.datasetRuns.find((d) => d.name === dataset.name)?.checks.find((c) => c.name === check.name);
        const now = latest && found(latest);
        return {
          name: check.name,
          description: checkText(check),
          severity: check.severity === CheckSeverity.WARN ? ("warn" as const) : ("fail" as const),
          results: kept.map((run) => {
            const result = found(run);
            return result ? Number(result.failedRecords) : null;
          }),
          ...(now && !now.failingRowsSql ? { canOpenFailing: false } : {}),
        };
      }),
    }));
  return { runs: kept.map((run) => ({ id: run.id, at: run.startTime })), datasets };
}

export interface QualityScorecardProps {
  /** The runs, oldest first. Each check has one result for each. */
  runs: QualityRun[];
  datasets: QualityDataset[];
  /** Names the scorecard: "Sales pipeline". */
  label?: string;
  /** Called to look at what breaks a check now. Nothing runs unless the host runs it. */
  onOpenFailing?(dataset: string, check: QualityCheck): void;
  onContext?: OnContext;
  className?: string;
}

const count = (n: number) => numberFormat().format(n);
const day = (at: string) => {
  const time = Date.parse(at);
  return Number.isNaN(time) ? at : dateFormat({ day: "numeric", month: "short", timeZone: "UTC" }).format(time);
};
const moment = (at: string) => {
  const time = Date.parse(at);
  return Number.isNaN(time) ? at : dateFormat({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(time);
};
const runsWord = (n: number) => (n === 1 ? "1 run" : `${count(n)} runs`);
const rowsWord = (n: number) => (n === 1 ? "1 row" : `${count(n)} rows`);
const NOW_TEXT: Record<QualityState, string> = { pass: "✓ Passed", fail: "! Failed", warn: "! Warning", unknown: "Not run yet" };
const ORDER: Record<QualityState, number> = { fail: 0, warn: 1, unknown: 2, pass: 3 };

/** How long a check has stood as it does, in words. */
export function standingText(standing: QualityStanding, runs: QualityRun[]): string {
  if (standing.state === "unknown" || standing.since === undefined || standing.lastRun === undefined) return "";
  const latest = standing.lastRun === runs.length - 1;
  const stale = latest ? "" : `Last made ${day(runs[standing.lastRun]?.at ?? "")}. `;
  if (standing.state === "pass") {
    if (!standing.turned) return `${stale}Passed every run shown`;
    return standing.streak === 1 ? `${stale}Recovered in ${latest ? "the latest run" : "that run"}` : `${stale}Passing since ${day(runs[standing.since]?.at ?? "")}, ${runsWord(standing.streak)}`;
  }
  if (!standing.turned) return `${stale}Failing in every run shown`;
  return standing.streak === 1 ? `${stale}Began failing in ${latest ? "the latest run" : "that run"}` : `${stale}Failing since ${day(runs[standing.since]?.at ?? "")}, ${runsWord(standing.streak)}`;
}

/**
 * Data quality over time: every check of every dataset with how it stands now, how long it has stood that way and how
 * it went in each of the last runs. Failing checks come first. Display only: it draws what the runs reported.
 */
export function QualityScorecard({ runs, datasets, label, onOpenFailing, onContext, className }: QualityScorecardProps) {
  const rows = datasets
    .map((dataset) => ({
      dataset,
      checks: dataset.checks.map((check) => ({ check, standing: qualityStanding(check) })).sort((a, b) => ORDER[a.standing.state] - ORDER[b.standing.state] || a.check.name.localeCompare(b.check.name)),
    }))
    .filter((d) => d.checks.length > 0)
    .sort((a, b) => ORDER[a.checks[0]!.standing.state] - ORDER[b.checks[0]!.standing.state] || a.dataset.name.localeCompare(b.dataset.name));
  const all = rows.flatMap((d) => d.checks.map((c) => ({ ...c, dataset: d.dataset.name })));
  if (all.length === 0) return <p className="sf-object-muted">No checks are defined.</p>;
  if (runs.length === 0) return <p className="sf-object-muted">No run has made these checks yet.</p>;

  const of = (state: QualityState) => all.filter((c) => c.standing.state === state);
  const latest = runs.length - 1;
  const began = all.filter((c) => c.standing.state !== "pass" && c.standing.state !== "unknown" && c.standing.turned && c.standing.streak === 1 && c.standing.lastRun === latest);
  const recovered = all.filter((c) => c.standing.state === "pass" && c.standing.turned && c.standing.streak === 1 && c.standing.lastRun === latest);
  const names = (list: typeof all) => list.map((c) => `${c.dataset}.${c.check.name}`).join(", ");
  const name = label ? `Data quality, ${label}` : "Data quality";

  return (
    <div className={["sf-quality sf-container", className].filter(Boolean).join(" ")}>
      <p className="sf-quality-summary">
        <strong>
          {count(of("pass").length)} of {count(all.length)} checks passing
        </strong>{" "}
        as of {moment(runs[latest]!.at)} UTC.
        {of("fail").length > 0 && ` ${count(of("fail").length)} failing.`}
        {of("warn").length > 0 && ` ${count(of("warn").length)} with a warning.`}
        {of("unknown").length > 0 && ` ${count(of("unknown").length)} not run yet.`}
      </p>
      {(began.length > 0 || recovered.length > 0) && (
        <p className="sf-quality-changes">
          {began.length > 0 && <span data-change="began">Began failing in the latest run: {names(began)}. </span>}
          {recovered.length > 0 && <span data-change="recovered">Recovered in the latest run: {names(recovered)}.</span>}
        </p>
      )}
      <div className="sf-object-table sf-quality-table" tabIndex={0} role="region" aria-label={name}>
        {/* The roles are written out: on a narrow screen each row is laid out as a block, which would otherwise take the table's meaning away. */}
        <table role="table">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Check</th>
              <th scope="col" role="columnheader">Now</th>
              <th scope="col" role="columnheader">How long, and the last {runsWord(runs.length)}</th>
            </tr>
          </thead>
          {rows.map(({ dataset, checks }) => {
            const passing = checks.filter((c) => c.standing.state === "pass").length;
            return (
              <tbody key={dataset.name} role="rowgroup">
                <tr className="sf-quality-dataset" role="row">
                  <th scope="rowgroup" colSpan={3} role="rowheader">
                    {dataset.name}
                    <span className="sf-quality-dataset-count">
                      {count(passing)} of {count(checks.length)} passing
                    </span>
                  </th>
                </tr>
                {checks.map(({ check, standing }) => {
                  const failing = standing.state === "fail" || standing.state === "warn";
                  return (
                    <tr key={check.name} data-state={standing.state} role="row">
                      <th scope="row" role="rowheader">
                        {check.name}
                        {check.description && <span className="sf-object-column-note sf-object-type">{check.description}</span>}
                      </th>
                      <td role="cell">
                        <span className="sf-check-mark" data-state={standing.state}>
                          {NOW_TEXT[standing.state]}
                        </span>
                        {failing && <span className="sf-object-column-note">{rowsWord(standing.failedRecords ?? 0)} break it</span>}
                        {onOpenFailing && failing && check.canOpenFailing !== false && (
                          <button
                            type="button"
                            className="sf-button sf-expectations-open"
                            onClick={() => {
                              onContext?.({
                                kind: "check.opened",
                                summary: `Opened what breaks ${check.name} on ${dataset.name}.`,
                                subject: { dataset: dataset.name, check: check.name, severity: check.severity, failedRecords: standing.failedRecords },
                              });
                              onOpenFailing(dataset.name, check);
                            }}
                          >
                            See what breaks it
                            <span className="sf-visually-hidden">
                              : {check.name} on {dataset.name}
                            </span>
                          </button>
                        )}
                      </td>
                      <td role="cell">
                        {standingText(standing, runs) || "—"}
                        {standing.made > 0 && (
                          <span className="sf-object-column-note">
                            Passed {count(standing.passed)} of {runsWord(standing.made)}
                          </span>
                        )}
                        {/* The words above it say the same; a taller mark is a run that found rows. */}
                        <span className="sf-quality-strip" aria-hidden="true">
                          {check.results.map((failed, run) => {
                            const state = stateOf(failed, check.severity);
                            const at = moment(runs[run]?.at ?? "");
                            return <span key={run} className="sf-quality-cell" data-state={state} title={state === "unknown" ? `${at}: not made` : state === "pass" ? `${at}: passed` : `${at}: ${rowsWord(failed ?? 0)} broke it`} />;
                          })}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
      <p className="sf-quality-key">One mark for each run, oldest first: a tall mark is a run that found rows breaking the check, a short one a run that passed, and a gap a run that did not make it.</p>
    </div>
  );
}

export interface PipelineQualityProps {
  pipelineId: string;
  /** How many runs back to show. Defaults to 12. */
  runs?: number;
  /** Given the query that lists the rows breaking a check, to open in an editor. Nothing is run here. */
  onOpenSql?(sql: string, dataset: string, check: string): void;
  onContext?: OnContext;
  /** Used in place of the provider's backend. */
  pipelines?: Pipelines;
  className?: string;
}

/** A pipeline's data quality over its last runs, read from its backend: `QualityScorecard` over `getPipeline` and `listRuns`. */
export function PipelineQuality({ pipelineId, runs: limit = 12, onOpenSql, onContext, pipelines: given, className }: PipelineQualityProps) {
  const pipelines = usePipelines(given);
  const [loaded, setLoaded] = useState<{ pipeline: Pipeline; runs: Run[] } | undefined>();
  const [error, setError] = useState<string | undefined>();
  const alive = useRef(true);
  const load = useCallback(async () => {
    try {
      // Runs that built nothing, or made no check, are asked for too; ask for more than are shown.
      const [found, listed] = await Promise.all([pipelines.getPipeline({ id: pipelineId }), pipelines.listRuns({ pipelineId, pageSize: Math.min(200, limit * 3) })]);
      if (!alive.current) return;
      if (!found.pipeline) throw new Error(`There is no pipeline called ${pipelineId}.`);
      setLoaded({ pipeline: found.pipeline, runs: listed.runs });
      setError(undefined);
    } catch (e) {
      if (alive.current) setError(messageOf(e));
    }
  }, [pipelines, pipelineId, limit]);
  useEffect(() => {
    alive.current = true;
    setLoaded(undefined);
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  if (error)
    return (
      <p className="sf-search-error" role="alert">
        {error}
      </p>
    );
  if (!loaded) return <p className="sf-object-muted">Reading the pipeline's runs…</p>;
  const quality = qualityOf(loaded.pipeline, loaded.runs, limit);
  const latest = loaded.runs.find((run) => run.id === quality.runs.at(-1)?.id);
  return (
    <QualityScorecard
      {...quality}
      label={loaded.pipeline.summary?.name}
      className={className}
      onContext={onContext}
      onOpenFailing={
        onOpenSql &&
        ((dataset, check) => {
          const sql = latest?.datasetRuns.find((d) => d.name === dataset)?.checks.find((c) => c.name === check.name)?.failingRowsSql;
          if (sql) onOpenSql(sql, dataset, check.name);
        })
      }
    />
  );
}
