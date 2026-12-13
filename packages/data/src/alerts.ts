import { create, type DescMessage, type MessageInitShape } from "@bufbuild/protobuf";
import {
  AggregateFunction,
  AlertComparison,
  type AlertEvent,
  AlertEventSchema,
  type AlertRule,
  AlertRuleSchema,
  AlertState,
  type CheckAlertRuleRequestSchema,
  type CheckAlertRuleResponse,
  CheckAlertRuleResponseSchema,
  type DeleteAlertRuleRequestSchema,
  type DeleteAlertRuleResponse,
  DeleteAlertRuleResponseSchema,
  type ListAlertEventsRequestSchema,
  type ListAlertEventsResponse,
  ListAlertEventsResponseSchema,
  type ListAlertRulesRequestSchema,
  type ListAlertRulesResponse,
  ListAlertRulesResponseSchema,
  type SaveAlertRuleRequestSchema,
  type SaveAlertRuleResponse,
  SaveAlertRuleResponseSchema,
  type SetAlertSubscriptionRequestSchema,
  type SetAlertSubscriptionResponse,
  SetAlertSubscriptionResponseSchema,
} from "@surfaces-ui/proto";
import { DataType } from "apache-arrow";
import type { CallOptions, DataSource } from "./datasource.js";
import { collect } from "./result.js";

type Unary<Req extends DescMessage, Res> = (request: MessageInitShape<Req>, options?: CallOptions) => Promise<Res>;

/**
 * Rules that watch one number and say when it leaves the range it was given. A rule reads through a `DataSource`
 * like any view; this service keeps the rules, who is told and what each check found. It sends nothing: telling the
 * subscribers, and deciding when a rule is checked, are the backend's. `checkAlert` is the check itself, a plain
 * function a backend calls from its own scheduler.
 */
export interface Alerts {
  listAlertRules: Unary<typeof ListAlertRulesRequestSchema, ListAlertRulesResponse>;
  /** Stores a new rule (`expectedVersion` 0) or a changed one. A save based on a version that is no longer stored is refused. */
  saveAlertRule: Unary<typeof SaveAlertRuleRequestSchema, SaveAlertRuleResponse>;
  deleteAlertRule: Unary<typeof DeleteAlertRuleRequestSchema, DeleteAlertRuleResponse>;
  /** Reads the number now. A stored rule's check is recorded; a draft's is not. */
  checkAlertRule: Unary<typeof CheckAlertRuleRequestSchema, CheckAlertRuleResponse>;
  /** Newest first. */
  listAlertEvents: Unary<typeof ListAlertEventsRequestSchema, ListAlertEventsResponse>;
  setAlertSubscription: Unary<typeof SetAlertSubscriptionRequestSchema, SetAlertSubscriptionResponse>;
}

/** Thrown when a rule cannot be saved; `problems` says why, one sentence each. */
export class AlertRuleError extends Error {
  constructor(
    readonly problems: string[],
    readonly code: "invalid" | "stale" | "not_found" = "invalid",
  ) {
    super(problems.join(" "));
    this.name = "AlertRuleError";
  }
}

const EVERY = /^(\d{1,4})(m|h|d)$/;
const FUNCTION_WORD: Partial<Record<AggregateFunction, string>> = {
  [AggregateFunction.COUNT]: "Count",
  [AggregateFunction.COUNT_DISTINCT]: "Distinct count",
  [AggregateFunction.APPROX_COUNT_DISTINCT]: "Distinct count",
  [AggregateFunction.SUM]: "Sum",
  [AggregateFunction.AVG]: "Average",
  [AggregateFunction.MIN]: "Least",
  [AggregateFunction.MAX]: "Greatest",
  [AggregateFunction.MEDIAN]: "Median",
  [AggregateFunction.STDDEV]: "Standard deviation",
  [AggregateFunction.VARIANCE]: "Variance",
  [AggregateFunction.PERCENTILE]: "Percentile",
};

/** How often a rule asks to be checked, in minutes; undefined when `every` is empty or cannot be read. */
export function alertEveryMinutes(every: string): number | undefined {
  const found = EVERY.exec(every.trim());
  if (!found) return undefined;
  const n = Number(found[1]);
  return n > 0 ? n * { m: 1, h: 60, d: 1440 }[found[2] as "m" | "h" | "d"] : undefined;
}

/** What is wrong with a rule, one sentence each; empty when it can be saved. */
export function alertRuleProblems(given: MessageInitShape<typeof AlertRuleSchema> | AlertRule): string[] {
  const rule = create(AlertRuleSchema, given as MessageInitShape<typeof AlertRuleSchema>);
  const problems: string[] = [];
  if (!rule.name.trim()) problems.push("Give the alert a name.");
  if (!rule.sourceId) problems.push("Say which source it reads.");
  if (!rule.sql.trim()) problems.push("Give the query it reads.");
  const fn = rule.measure?.function ?? AggregateFunction.UNSPECIFIED;
  if (fn === AggregateFunction.UNSPECIFIED) problems.push("Say how the number is summarised: a sum, an average, a count.");
  else if (!rule.measure?.column && fn !== AggregateFunction.COUNT) problems.push("Say which column the number is taken from.");
  if (rule.comparison === AlertComparison.UNSPECIFIED) problems.push("Say when it fires: above, below or outside a range.");
  if (!Number.isFinite(rule.threshold)) problems.push("The limit must be a number.");
  if (rule.comparison === AlertComparison.OUTSIDE) {
    if (rule.upper === undefined || !Number.isFinite(rule.upper)) problems.push("A range needs an upper limit.");
    else if (rule.upper <= rule.threshold) problems.push("The upper limit must be greater than the lower one.");
  }
  if (rule.every && alertEveryMinutes(rule.every) === undefined) problems.push('Write how often as a number and a unit: "15m", "1h" or "1d".');
  return problems;
}

/** The number a rule watches, in words: "Sum of amount". */
export function alertMeasureText(rule: AlertRule): string {
  const fn = rule.measure?.function ?? AggregateFunction.UNSPECIFIED;
  const word = FUNCTION_WORD[fn] ?? "Value";
  return rule.measure?.column ? `${word} of ${rule.measure.column}` : fn === AggregateFunction.COUNT ? "Count of rows" : word;
}

/** When a rule fires, in words: "above 5", "outside 10 to 20". */
export function alertConditionText(rule: AlertRule, format: (n: number) => string = String): string {
  if (rule.comparison === AlertComparison.ABOVE) return `above ${format(rule.threshold)}`;
  if (rule.comparison === AlertComparison.BELOW) return `below ${format(rule.threshold)}`;
  if (rule.comparison === AlertComparison.OUTSIDE) return `outside ${format(rule.threshold)} to ${format(rule.upper ?? rule.threshold)}`;
  return "with no limit set";
}

/** How a number stands against a rule's limits. */
export function alertStateFor(rule: AlertRule, value: number | null | undefined): AlertState {
  if (value == null || !Number.isFinite(value)) return AlertState.NO_DATA;
  if (rule.comparison === AlertComparison.ABOVE) return value > rule.threshold ? AlertState.FIRING : AlertState.OK;
  if (rule.comparison === AlertComparison.BELOW) return value < rule.threshold ? AlertState.FIRING : AlertState.OK;
  if (rule.comparison === AlertComparison.OUTSIDE) return value < rule.threshold || value > (rule.upper ?? rule.threshold) ? AlertState.FIRING : AlertState.OK;
  return AlertState.OK;
}

/** A decimal comes back as its digits without the point; read it with its scale. */
function numberOf(value: unknown, type: DataType): number | null {
  if (value == null) return null;
  let number = Number(value);
  if (DataType.isDecimal(type)) {
    const digits = String(value);
    const negative = digits.startsWith("-");
    const body = (negative ? digits.slice(1) : digits).padStart(type.scale + 1, "0");
    number = Number(`${negative ? "-" : ""}${body.slice(0, body.length - type.scale)}.${body.slice(body.length - type.scale) || "0"}`);
  }
  return Number.isFinite(number) ? number : null;
}

/** What one check found: a state, the number and a sentence. Nothing is stored. */
export interface AlertReading {
  state: AlertState;
  value?: number;
  summary: string;
}

/**
 * Checks a rule now: asks the engine for the one summarised number through a read-only `DataSource` and holds it
 * against the rule's limits. This is the whole check, for a backend to call from its own scheduler; it stores
 * nothing and tells nobody.
 */
export async function checkAlert(given: MessageInitShape<typeof AlertRuleSchema> | AlertRule, dataSource: DataSource, options?: CallOptions): Promise<AlertReading> {
  const rule = create(AlertRuleSchema, given as MessageInitShape<typeof AlertRuleSchema>);
  const problems = alertRuleProblems(rule);
  if (problems.length > 0) return { state: AlertState.ERROR, summary: problems.join(" ") };
  const measure = alertMeasureText(rule);
  try {
    const result = await collect(
      dataSource.execute(
        { sourceId: rule.sourceId, query: { baseSql: rule.sql, filters: rule.filters, aggregates: [{ function: rule.measure!.function, column: rule.measure!.column, percentile: rule.measure!.percentile, alias: "alert_value" }], page: { limit: 1 } } },
        options,
      ),
    );
    const field = result.table.schema.fields.find((f) => f.name === "alert_value");
    const value = field ? numberOf(result.table.getChild("alert_value")?.get(0), field.type) : null;
    const state = alertStateFor(rule, value);
    if (value == null) return { state, summary: `${measure} has no value: the query answered with nothing to summarise.` };
    const within = state === AlertState.FIRING ? alertConditionText(rule) : `not ${alertConditionText(rule)}`;
    return { state, value, summary: `${measure} is ${value}, ${within}.` };
  } catch (error) {
    return { state: AlertState.ERROR, summary: `The query could not be run: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export interface MemoryAlertsOptions {
  /** What the rules read through. */
  dataSource: DataSource;
  rules?: MessageInitShape<typeof AlertRuleSchema>[];
  /** What earlier checks found, in any order. */
  events?: MessageInitShape<typeof AlertEventSchema>[];
  now?: () => Date;
  /** Called when a stored rule that is not muted starts firing or stops: where a backend would tell the subscribers. */
  onChange?(rule: AlertRule, event: AlertEvent): void;
}

/** Alerts kept in memory, for tests, demos and a reference: every rule of `Alerts`, with checks run through `checkAlert`. */
export function memoryAlerts(options: MemoryAlertsOptions): Alerts {
  const now = options.now ?? (() => new Date());
  const rules = new Map<string, AlertRule>();
  const events: AlertEvent[] = (options.events ?? []).map((e) => create(AlertEventSchema, e)).sort((a, b) => b.at.localeCompare(a.at));
  let next = 1;
  for (const given of options.rules ?? []) {
    const rule = create(AlertRuleSchema, given);
    const last = events.find((e) => e.ruleId === rule.id);
    rules.set(rule.id, create(AlertRuleSchema, { ...rule, version: rule.version || 1, ...(last && !rule.lastChecked ? { state: last.state, lastValue: last.value, lastChecked: last.at, since: sinceOf(events, rule.id) } : {}) }));
  }
  const found = (id: string) => {
    const rule = rules.get(id);
    if (!rule) throw new AlertRuleError([`There is no alert with the id ${id}.`], "not_found");
    return rule;
  };

  return {
    async listAlertRules(request) {
      const all = [...rules.values()].filter((rule) => !request.sourceId || rule.sourceId === request.sourceId);
      return create(ListAlertRulesResponseSchema, { rules: all.sort((a, b) => a.name.localeCompare(b.name)) });
    },
    async saveAlertRule(request) {
      const given = create(AlertRuleSchema, request.rule ?? {});
      const problems = alertRuleProblems(given);
      if (problems.length > 0) throw new AlertRuleError(problems);
      const stored = given.id ? rules.get(given.id) : undefined;
      const expected = request.expectedVersion ?? 0;
      if (stored && stored.version !== expected) throw new AlertRuleError([`This alert has changed since you opened it (it is at version ${stored.version}). Open it again and make the change there.`], "stale");
      if (!stored && expected !== 0) throw new AlertRuleError([`There is no alert with the id ${given.id}.`], "not_found");
      const id = given.id || `alert-${next++}`;
      // What a check found is the server's to say, whatever the client sent.
      const rule = create(AlertRuleSchema, { ...given, id, version: (stored?.version ?? 0) + 1, state: stored?.state ?? AlertState.UNSPECIFIED, lastValue: stored?.lastValue, lastChecked: stored?.lastChecked ?? "", since: stored?.since ?? "" });
      rules.set(id, rule);
      return create(SaveAlertRuleResponseSchema, { rule });
    },
    async deleteAlertRule(request) {
      found(request.id ?? "");
      rules.delete(request.id ?? "");
      return create(DeleteAlertRuleResponseSchema, {});
    },
    async checkAlertRule(request, callOptions) {
      const target = request.target;
      const at = now().toISOString();
      if (target?.case === "draft") {
        const draft = create(AlertRuleSchema, target.value);
        const reading = await checkAlert(draft, options.dataSource, callOptions);
        return create(CheckAlertRuleResponseSchema, { event: { ruleId: draft.id, at, ...reading, version: draft.version } });
      }
      const rule = found(target?.case === "ruleId" ? target.value : "");
      const reading = await checkAlert(rule, options.dataSource, callOptions);
      const changed = rule.state !== AlertState.UNSPECIFIED && rule.state !== reading.state;
      const event = create(AlertEventSchema, { ruleId: rule.id, at, ...reading, changed, version: rule.version });
      events.unshift(event);
      const updated = create(AlertRuleSchema, { ...rule, state: reading.state, lastValue: reading.value, lastChecked: at, since: changed || !rule.since ? at : rule.since });
      rules.set(rule.id, updated);
      const firing = (state: AlertState) => state === AlertState.FIRING;
      if (changed && !rule.muted && firing(rule.state) !== firing(reading.state)) options.onChange?.(updated, event);
      return create(CheckAlertRuleResponseSchema, { event });
    },
    async listAlertEvents(request) {
      const listed = events.filter((e) => !request.ruleId || e.ruleId === request.ruleId);
      return create(ListAlertEventsResponseSchema, { events: listed.slice(0, request.pageSize || 50) });
    },
    async setAlertSubscription(request) {
      const rule = found(request.ruleId ?? "");
      const who = (request.subscriber ?? "").trim();
      if (!who) throw new AlertRuleError(["Say who to tell."]);
      const others = rule.subscribers.filter((s) => s !== who);
      const updated = create(AlertRuleSchema, { ...rule, subscribers: request.subscribed ? [...others, who] : others });
      rules.set(rule.id, updated);
      return create(SetAlertSubscriptionResponseSchema, { rule: updated });
    },
  };
}

/** When a rule came to stand as it does: the oldest check of its latest unbroken run of one state. `events` are newest first. */
function sinceOf(events: AlertEvent[], ruleId: string): string {
  const own = events.filter((e) => e.ruleId === ruleId);
  let since = own[0]?.at ?? "";
  for (const event of own) {
    if (event.state !== own[0]!.state) break;
    since = event.at;
  }
  return since;
}
