import { create } from "@bufbuild/protobuf";
import { type Alerts, alertConditionText, alertMeasureText, alertRuleProblems } from "@surfaces-ui/data";
import { AggregateFunction, AlertComparison, type AlertEvent, type AlertRule, AlertRuleSchema, AlertState } from "@surfaces-ui/proto";
import { useProvided, useTraced } from "@surfaces-ui/trace/react";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { useConfirm } from "../controls/ConfirmDialog.js";
import type { OnContext } from "../controls/context.js";
import { Select, TextField } from "../controls/Fields.js";
import { messageOf } from "../data/useRowWindow.js";
import { dateFormat, numberFormat } from "../locale/locale.js";
import { CodeBlock } from "../text/Markdown.js";

const AlertsContext = createContext<Alerts | undefined>(undefined);

/** Makes an Alerts backend available to the alert components below it. */
export function AlertsProvider({ alerts, children }: { alerts: Alerts; children: ReactNode }) {
  useProvided("alerts", alerts);
  return <AlertsContext.Provider value={alerts}>{children}</AlertsContext.Provider>;
}

/** The Alerts backend if one is available, for places that must work without it. */
export function useOptionalAlerts(override?: Alerts): Alerts | undefined {
  const fromContext = useContext(AlertsContext);
  return useTraced("Alerts", override ?? fromContext);
}

export function useAlerts(override?: Alerts): Alerts {
  const alerts = useOptionalAlerts(override);
  if (!alerts) throw new Error("No Alerts backend: wrap the component in <AlertsProvider> or pass alerts.");
  return alerts;
}

type Mark = "pass" | "fail" | "warn" | "unknown";
const MARK: Record<AlertState, Mark> = { [AlertState.UNSPECIFIED]: "unknown", [AlertState.OK]: "pass", [AlertState.FIRING]: "fail", [AlertState.NO_DATA]: "warn", [AlertState.ERROR]: "warn" };
const STATE_TEXT: Record<AlertState, string> = {
  [AlertState.UNSPECIFIED]: "Not checked yet",
  [AlertState.OK]: "✓ Within limits",
  [AlertState.FIRING]: "! Firing",
  [AlertState.NO_DATA]: "! No data",
  [AlertState.ERROR]: "! Could not be checked",
};
const STATE_WORD: Record<AlertState, string> = { [AlertState.UNSPECIFIED]: "not checked", [AlertState.OK]: "within limits", [AlertState.FIRING]: "firing", [AlertState.NO_DATA]: "no data", [AlertState.ERROR]: "could not be checked" };
const ORDER: Record<AlertState, number> = { [AlertState.FIRING]: 0, [AlertState.ERROR]: 1, [AlertState.NO_DATA]: 2, [AlertState.UNSPECIFIED]: 3, [AlertState.OK]: 4 };

const figure = (n: number) => numberFormat({ maximumFractionDigits: 2 }).format(n);
const moment = (at: string) => {
  const time = Date.parse(at);
  return Number.isNaN(time) ? at : `${dateFormat({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(time)} UTC`;
};
const EVERY_TEXT: Record<string, string> = { "15m": "every 15 minutes", "1h": "every hour", "6h": "every 6 hours", "1d": "every day", "7d": "every week" };

/** What a check found, with its numbers written for the reader's locale; the backend's own sentence where there is no number. */
function readingText(rule: AlertRule, event: AlertEvent | undefined): string {
  if (!event) return "Checked.";
  if (event.value === undefined || (event.state !== AlertState.OK && event.state !== AlertState.FIRING)) return event.summary;
  return `${alertMeasureText(rule)} is ${figure(event.value)}; it fires ${alertConditionText(rule, figure)}.`;
}

/** What a rule watches and when it fires, in a sentence: "Sum of amount above 45, checked every hour". */
export function alertRuleText(rule: AlertRule): string {
  const every = rule.every ? `, checked ${EVERY_TEXT[rule.every] ?? `every ${rule.every}`}` : "";
  return `${alertMeasureText(rule)} ${alertConditionText(rule, figure)}${every}`;
}

export interface AlertListProps {
  /** Only alerts that read this source. */
  sourceId?: string;
  /** Who the person is, as the backend knows them. With it each alert offers to tell them, or to stop. */
  subscriber?: string;
  /** How many past checks to mark beside each alert. Defaults to 12. */
  history?: number;
  /** Called to change an alert. With it each alert has Edit, and the list has "New alert" (called with nothing). */
  onEdit?(rule?: AlertRule): void;
  onContext?: OnContext;
  /** Used in place of the provider's backend. */
  alerts?: Alerts;
  className?: string;
}

/**
 * The alerts on a source: what each watches, how it stands, since when, and how its last checks went, firing first.
 * A person can check one now, mute it, ask to be told, and delete it after confirming.
 */
export function AlertList({ sourceId, subscriber, history = 12, onEdit, onContext, alerts: given, className }: AlertListProps) {
  const alerts = useAlerts(given);
  const [rules, setRules] = useState<AlertRule[] | undefined>();
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState<string | undefined>();
  const [said, setSaid] = useState("");
  const alive = useRef(true);
  const { confirm, element } = useConfirm();

  const load = useCallback(async () => {
    try {
      const [listed, found] = await Promise.all([alerts.listAlertRules({ sourceId: sourceId ?? "" }), alerts.listAlertEvents({ pageSize: 500 })]);
      if (!alive.current) return;
      setRules(listed.rules);
      setEvents(found.events);
      setError(undefined);
    } catch (e) {
      if (alive.current) setError(messageOf(e));
    }
  }, [alerts, sourceId]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const act = async (rule: AlertRule, kind: string, summary: string, run: () => Promise<string | void>) => {
    setBusy(rule.id);
    try {
      const outcome = await run();
      onContext?.({ kind, summary, subject: { alert: rule.id, name: rule.name } });
      await load();
      if (alive.current) setSaid(outcome || summary);
    } catch (e) {
      if (alive.current) setSaid(messageOf(e));
    } finally {
      if (alive.current) setBusy(undefined);
    }
  };

  if (error)
    return (
      <p className="sf-search-error" role="alert">
        {error}
      </p>
    );
  if (!rules) return <p className="sf-object-muted">Reading the alerts…</p>;
  const sorted = [...rules].sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name));
  const firing = rules.filter((rule) => rule.state === AlertState.FIRING).length;

  return (
    <div className={["sf-alerts sf-container", className].filter(Boolean).join(" ")}>
      <div className="sf-alerts-head">
        <p className="sf-alerts-summary">
          {rules.length === 0 ? "No alerts yet." : <strong>{firing === 0 ? "No alert is firing." : firing === 1 ? "1 alert is firing." : `${figure(firing)} alerts are firing.`}</strong>}
          {rules.length > 0 && ` ${rules.length === 1 ? "1 alert" : `${figure(rules.length)} alerts`} in all.`}
        </p>
        {onEdit && (
          <button type="button" className="sf-button" onClick={() => onEdit()}>
            New alert
          </button>
        )}
      </div>
      <ul className="sf-alerts-list" aria-label="Alerts">
        {sorted.map((rule) => {
          // Oldest first, as a strip is read.
          const own = events.filter((event) => event.ruleId === rule.id).slice(0, history).reverse();
          const told = subscriber ? rule.subscribers.includes(subscriber) : false;
          const working = busy === rule.id;
          return (
            <li key={rule.id} className="sf-alerts-item" data-state={MARK[rule.state]} data-muted={rule.muted || undefined}>
              <div className="sf-alerts-main">
                <h3 className="sf-alerts-name">{rule.name}</h3>
                <p className="sf-alerts-rule">{alertRuleText(rule)}</p>
                {rule.description && <p className="sf-alerts-note">{rule.description}</p>}
              </div>
              <div className="sf-alerts-now">
                <span className="sf-check-mark" data-state={MARK[rule.state]}>
                  {STATE_TEXT[rule.state]}
                </span>
                {rule.lastValue !== undefined && <span className="sf-alerts-value">{figure(rule.lastValue)}</span>}
                <span className="sf-object-column-note">
                  {rule.state === AlertState.UNSPECIFIED ? "Nothing has checked it." : `${rule.since ? `Since ${moment(rule.since)}. ` : ""}Last checked ${moment(rule.lastChecked)}.`}
                </span>
                {own.length > 0 && (
                  <span className="sf-quality-strip" aria-hidden="true">
                    {own.map((event) => (
                      <span key={event.at} className="sf-quality-cell" data-state={MARK[event.state]} title={`${moment(event.at)}: ${STATE_WORD[event.state]}${event.value !== undefined ? `, ${figure(event.value)}` : ""}`} />
                    ))}
                  </span>
                )}
                {own.length > 0 && (
                  <span className="sf-visually-hidden">
                    Of the last {own.length === 1 ? "check" : `${own.length} checks`}, {own.filter((event) => event.state === AlertState.FIRING).length} found it firing.
                  </span>
                )}
              </div>
              <p className="sf-alerts-told">
                {rule.muted ? "Muted: checked, but nobody is told. " : ""}
                {rule.subscribers.length === 0 ? "Nobody is told." : `Tells ${rule.subscribers.join(", ")}.`}
                {rule.owner ? ` Owned by ${rule.owner}.` : ""}
              </p>
              <div className="sf-alerts-actions">
                <button
                  type="button"
                  className="sf-button"
                  disabled={working}
                  onClick={() =>
                    void act(rule, "alert.checked", `Checked ${rule.name}.`, async () => {
                      const { event } = await alerts.checkAlertRule({ target: { case: "ruleId", value: rule.id } });
                      return `${rule.name}: ${readingText(rule, event)}`;
                    })
                  }
                >
                  Check now<span className="sf-visually-hidden">: {rule.name}</span>
                </button>
                <button
                  type="button"
                  className="sf-button"
                  disabled={working}
                  aria-pressed={rule.muted}
                  onClick={() =>
                    void act(rule, rule.muted ? "alert.unmuted" : "alert.muted", rule.muted ? `Unmuted ${rule.name}.` : `Muted ${rule.name}: it is still checked, and nobody is told.`, async () => {
                      await alerts.saveAlertRule({ rule: { ...rule, muted: !rule.muted }, expectedVersion: rule.version, savedBy: subscriber ?? "" });
                    })
                  }
                >
                  Mute<span className="sf-visually-hidden">: {rule.name}</span>
                </button>
                {subscriber && (
                  <button
                    type="button"
                    className="sf-button"
                    disabled={working}
                    aria-pressed={told}
                    onClick={() =>
                      void act(rule, told ? "alert.unsubscribed" : "alert.subscribed", told ? `${rule.name} will no longer tell you.` : `${rule.name} will tell you when it starts firing and when it stops.`, async () => {
                        await alerts.setAlertSubscription({ ruleId: rule.id, subscriber, subscribed: !told });
                      })
                    }
                  >
                    Tell me<span className="sf-visually-hidden">: {rule.name}</span>
                  </button>
                )}
                {onEdit && (
                  <button type="button" className="sf-button" disabled={working} onClick={() => onEdit(rule)}>
                    Edit<span className="sf-visually-hidden">: {rule.name}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="sf-button"
                  disabled={working}
                  onClick={async () => {
                    if (!(await confirm({ title: `Delete the alert "${rule.name}"?`, body: "It will stop being checked and its subscribers will no longer be told. This cannot be undone.", confirmLabel: "Delete alert", danger: true }))) return;
                    void act(rule, "alert.deleted", `Deleted the alert ${rule.name}.`, async () => {
                      await alerts.deleteAlertRule({ id: rule.id });
                    });
                  }}
                >
                  Delete<span className="sf-visually-hidden">: {rule.name}</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="sf-alerts-said" role="status">
        {said}
      </p>
      {element}
    </div>
  );
}

/** A rule as plain data, the form an agent or a page writes it in. */
export interface AlertDraft {
  id?: string;
  name?: string;
  description?: string;
  sourceId: string;
  sql: string;
  column?: string;
  aggregate?: AlertAggregate;
  comparison?: "above" | "below" | "outside";
  threshold?: number;
  upper?: number;
  every?: string;
  owner?: string;
  subscribers?: string[];
}

export const ALERT_AGGREGATES = ["sum", "avg", "count", "count_distinct", "min", "max", "median"] as const;
export type AlertAggregate = (typeof ALERT_AGGREGATES)[number];
const AGGREGATE: Record<AlertAggregate, AggregateFunction> = {
  sum: AggregateFunction.SUM,
  avg: AggregateFunction.AVG,
  count: AggregateFunction.COUNT,
  count_distinct: AggregateFunction.COUNT_DISTINCT,
  min: AggregateFunction.MIN,
  max: AggregateFunction.MAX,
  median: AggregateFunction.MEDIAN,
};
const AGGREGATE_LABEL: Record<AlertAggregate, string> = { sum: "Sum", avg: "Average", count: "Count", count_distinct: "Distinct count", min: "Least", max: "Greatest", median: "Median" };
const COMPARISON = { above: AlertComparison.ABOVE, below: AlertComparison.BELOW, outside: AlertComparison.OUTSIDE } as const;

/** A plain draft as the rule message a backend takes. */
export function alertRuleFromDraft(draft: AlertDraft): AlertRule {
  return create(AlertRuleSchema, {
    id: draft.id ?? "",
    name: draft.name ?? "",
    description: draft.description ?? "",
    sourceId: draft.sourceId,
    sql: draft.sql,
    measure: { function: AGGREGATE[draft.aggregate ?? "sum"], column: draft.column ?? "", alias: "alert_value" },
    comparison: COMPARISON[draft.comparison ?? "above"],
    threshold: draft.threshold ?? 0,
    ...(draft.comparison === "outside" && draft.upper !== undefined ? { upper: draft.upper } : {}),
    every: draft.every ?? "1h",
    owner: draft.owner ?? "",
    subscribers: draft.subscribers ?? [],
  });
}

/** A stored rule as a plain draft, to change in the editor. */
export function alertDraftFromRule(rule: AlertRule): AlertDraft {
  const aggregate = (Object.keys(AGGREGATE) as AlertAggregate[]).find((key) => AGGREGATE[key] === rule.measure?.function) ?? "sum";
  return {
    id: rule.id,
    name: rule.name,
    description: rule.description,
    sourceId: rule.sourceId,
    sql: rule.sql,
    column: rule.measure?.column ?? "",
    aggregate,
    comparison: rule.comparison === AlertComparison.BELOW ? "below" : rule.comparison === AlertComparison.OUTSIDE ? "outside" : "above",
    threshold: rule.threshold,
    upper: rule.upper,
    every: rule.every,
    owner: rule.owner,
    subscribers: [...rule.subscribers],
  };
}

export interface AlertEditorProps {
  /** A new alert to finish, or a stored one to change. */
  draft: AlertDraft;
  /** The stored rule being changed: its version is what the save is based on, and its filters and mute are kept. */
  rule?: AlertRule;
  /** Who proposed it, so the person knows: "Analyst agent". */
  proposedBy?: string;
  /** Who is saving, as the backend knows them. */
  savedBy?: string;
  onSaved?(rule: AlertRule): void;
  onCancel?(): void;
  onContext?: OnContext;
  alerts?: Alerts;
  className?: string;
}

/**
 * One alert to write or change: its name, the number it watches, when it fires, how often it is checked and who is
 * told. "Check now" reads the number with what is on screen and records nothing; nothing is stored until Save.
 */
export function AlertEditor({ draft: given, rule: stored, proposedBy, savedBy, onSaved, onCancel, onContext, alerts: override, className }: AlertEditorProps) {
  const alerts = useAlerts(override);
  const id = useId();
  const [draft, setDraft] = useState<AlertDraft>(given);
  const [limit, setLimit] = useState(given.threshold === undefined ? "" : String(given.threshold));
  const [upper, setUpper] = useState(given.upper === undefined ? "" : String(given.upper));
  const [tell, setTell] = useState((given.subscribers ?? []).join(", "));
  const [problems, setProblems] = useState<string[]>([]);
  const [reading, setReading] = useState<{ text: string; mark: Mark } | undefined>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<AlertRule | undefined>();
  const change = (next: Partial<AlertDraft>) => {
    setDraft((d) => ({ ...d, ...next }));
    setReading(undefined);
    setSaved(undefined);
  };

  const build = (): { rule: AlertRule; problems: string[] } => {
    const comparison = draft.comparison ?? "above";
    const rule = create(AlertRuleSchema, {
      ...alertRuleFromDraft({ ...draft, comparison, threshold: limit.trim() === "" ? Number.NaN : Number(limit), upper: comparison === "outside" && upper.trim() !== "" ? Number(upper) : undefined, subscribers: tell.split(",").map((s) => s.trim()).filter(Boolean) }),
      filters: stored?.filters ?? [],
      muted: stored?.muted ?? false,
      version: stored?.version ?? 0,
    });
    return { rule, problems: alertRuleProblems(rule) };
  };

  const check = async () => {
    const { rule, problems: found } = build();
    setProblems(found);
    if (found.length > 0) return;
    setBusy(true);
    try {
      const { event } = await alerts.checkAlertRule({ target: { case: "draft", value: rule } });
      setReading({ text: `${event?.state === AlertState.FIRING ? "! " : event?.state === AlertState.OK ? "✓ " : ""}${readingText(rule, event)} ${event?.state === AlertState.FIRING ? "It would be firing now." : event?.state === AlertState.OK ? "It would not be firing now." : ""}`.trim(), mark: MARK[event?.state ?? AlertState.UNSPECIFIED] });
      onContext?.({ kind: "alert.tried", summary: `Tried the alert ${rule.name}: ${STATE_WORD[event?.state ?? AlertState.UNSPECIFIED]}.`, subject: { name: rule.name, comparison: draft.comparison ?? "above", threshold: rule.threshold, upper: rule.upper } });
    } catch (e) {
      setReading({ text: messageOf(e), mark: "warn" });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const { rule, problems: found } = build();
    setProblems(found);
    if (found.length > 0) return;
    setBusy(true);
    try {
      const answer = await alerts.saveAlertRule({ rule, expectedVersion: stored?.version ?? 0, savedBy: savedBy ?? "" });
      const kept = answer.rule ?? rule;
      setSaved(kept);
      onContext?.({ kind: stored ? "alert.changed" : "alert.created", summary: `${stored ? "Changed" : "Created"} the alert ${kept.name}: ${alertRuleText(kept)}.`, subject: { alert: kept.id, name: kept.name, version: kept.version } });
      onSaved?.(kept);
    } catch (e) {
      setProblems([messageOf(e)]);
    } finally {
      setBusy(false);
    }
  };

  const comparison = draft.comparison ?? "above";
  return (
    <form
      className={["sf-alert-editor sf-container", className].filter(Boolean).join(" ")}
      aria-labelledby={`${id}-title`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h3 className="sf-alert-editor-title" id={`${id}-title`}>
        {stored ? `Change the alert ${stored.name}` : "New alert"}
      </h3>
      {proposedBy && <p className="sf-plan-review-by">Proposed by {proposedBy}. Nothing is stored until you save it.</p>}
      <TextField label="Name" value={draft.name ?? ""} onChange={(name) => change({ name })} required />
      <TextField label="Why it matters, and what to do" value={draft.description ?? ""} onChange={(description) => change({ description })} rows={2} />
      <fieldset className="sf-alert-editor-group">
        <legend>The number it watches</legend>
        <Select label="How it is summarised" value={draft.aggregate ?? "sum"} onChange={(aggregate) => change({ aggregate: aggregate as AlertAggregate })} options={ALERT_AGGREGATES.map((value) => ({ value, label: AGGREGATE_LABEL[value] }))} />
        <TextField label="Column" value={draft.column ?? ""} onChange={(column) => change({ column })} help={draft.aggregate === "count" ? "Leave empty to count rows." : undefined} />
        <details className="sf-plan-review-sql">
          <summary>The query it reads, on {draft.sourceId}</summary>
          <CodeBlock code={draft.sql ?? ""} language="sql" label="The query it reads" bare />
          {stored && stored.filters.length > 0 && <p className="sf-plan-review-detail">Filtered on {stored.filters.map((f) => f.column).join(", ")}.</p>}
        </details>
      </fieldset>
      <fieldset className="sf-alert-editor-group">
        <legend>When it fires</legend>
        <Select
          label="Fires while the number is"
          value={comparison}
          onChange={(value) => change({ comparison: value as AlertDraft["comparison"] })}
          options={[
            { value: "above", label: "Above a limit" },
            { value: "below", label: "Below a limit" },
            { value: "outside", label: "Outside a range" },
          ]}
        />
        <TextField label={comparison === "outside" ? "Lower limit" : "Limit"} inputMode="decimal" value={limit} onChange={(value) => (setLimit(value), setReading(undefined))} required />
        {comparison === "outside" && <TextField label="Upper limit" inputMode="decimal" value={upper} onChange={(value) => (setUpper(value), setReading(undefined))} required />}
        <Select
          label="Checked"
          value={draft.every ?? "1h"}
          onChange={(every) => change({ every })}
          options={Object.entries(EVERY_TEXT).map(([value, label]) => ({ value, label: label[0]!.toUpperCase() + label.slice(1) }))}
          help="Your backend runs the checks; this is how often it is asked to."
        />
      </fieldset>
      <TextField label="Who is told" value={tell} onChange={setTell} help="Names or addresses your backend understands, separated by commas. They are told when it starts firing and when it stops." />
      {problems.length > 0 && (
        <ul className="sf-alert-editor-problems" role="alert">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <p className="sf-alert-editor-reading" role="status">
        {reading && (
          <span className="sf-check-mark" data-state={reading.mark}>
            {reading.text}
          </span>
        )}
        {saved && `Saved as version ${saved.version}.`}
      </p>
      <div className="sf-alert-editor-actions">
        <button type="submit" className="sf-button" data-variant="primary" disabled={busy}>
          Save alert
        </button>
        <button type="button" className="sf-button" disabled={busy} onClick={() => void check()}>
          Check now
        </button>
        {onCancel && (
          <button type="button" className="sf-button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
