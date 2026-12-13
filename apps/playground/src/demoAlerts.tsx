import { AlertsProvider } from "@surfaces-ui/components";
import { type Alerts, checkAlert, memoryAlerts } from "@surfaces-ui/data";
import { AggregateFunction, AlertComparison, AlertState } from "@surfaces-ui/proto";
import { type ReactNode, useMemo } from "react";
import { exampleProps } from "./catalogExamples.js";
import type { ActiveSource } from "./source.js";

// The playground has no server that keeps alerts, so it keeps some in memory over the picked data: two rules on the
// model's headline number, one set to be firing and one not, with a night of earlier checks made up so the list has
// a history to draw. Checks a person runs here are real: they go through the page's own data source.
const FUNCTION: Record<string, AggregateFunction> = { sum: AggregateFunction.SUM, avg: AggregateFunction.AVG, count: AggregateFunction.COUNT, count_distinct: AggregateFunction.COUNT_DISTINCT, min: AggregateFunction.MIN, max: AggregateFunction.MAX, median: AggregateFunction.MEDIAN };
const round = (n: number) => Number(n.toPrecision(2));

async function demoAlerts(source: ActiveSource): Promise<Alerts> {
  const metric = exampleProps("Metric", source) as { sourceId?: string; sql?: string; column?: string; aggregate?: string; label?: string };
  const base = { sourceId: String(metric.sourceId ?? source.sourceId), sql: String(metric.sql ?? ""), measure: { function: FUNCTION[metric.aggregate ?? "sum"] ?? AggregateFunction.SUM, column: metric.column ?? "" }, every: "1h" };
  const label = metric.label ?? "Headline number";
  const now = await checkAlert({ ...base, name: label, comparison: AlertComparison.ABOVE, threshold: 0 }, source.dataSource);
  const value = now.value ?? 100;
  const hour = (n: number) => new Date(Date.UTC(2026, 10, 12, 2 + n)).toISOString();
  const rules = [
    { ...base, id: "ceiling", name: `${label} over plan`, description: "Tell finance: the plan for the quarter is being passed.", comparison: AlertComparison.ABOVE, threshold: round(value * 0.9), subscribers: ["finance@example.com"], owner: "Ada" },
    { ...base, id: "floor", name: `${label} too low`, description: "Check that last night's load finished.", comparison: AlertComparison.BELOW, threshold: round(value * 0.5), subscribers: ["data-team@example.com", "ada@example.com"], owner: "Grace" },
  ];
  const events = Array.from({ length: 12 }, (_, n) => [
    { ruleId: "ceiling", at: hour(n), state: n >= 8 ? AlertState.FIRING : AlertState.OK, value: round(value * (0.7 + n * 0.027)) },
    { ruleId: "floor", at: hour(n), state: n === 3 ? AlertState.FIRING : AlertState.OK, value: round(value * (n === 3 ? 0.4 : 0.7 + n * 0.027)) },
  ]).flat();
  return memoryAlerts({ dataSource: source.dataSource, rules, events });
}

const CALLS = ["listAlertRules", "saveAlertRule", "deleteAlertRule", "checkAlertRule", "listAlertEvents", "setAlertSubscription"] as const;

// The rules are made from a first reading of the data, which takes a moment. The backend is handed over at once
// and each call waits for them, so the provider is there from the first draw: putting it around the page once the
// rules were ready drew every component under it again, and a form half filled in lost what it held.
function waitingAlerts(source: ActiveSource): Alerts {
  const made = demoAlerts(source).catch(() => memoryAlerts({ dataSource: source.dataSource }));
  const call = (name: (typeof CALLS)[number]) => async (request: never) => (await made)[name](request);
  return Object.fromEntries(CALLS.map((name) => [name, call(name)])) as unknown as Alerts;
}

/** Gives the components inside it the playground's alerts over the picked data. */
export function DemoAlerts({ source, children }: { source: ActiveSource; children: ReactNode }) {
  const alerts = useMemo(() => waitingAlerts(source), [source.dataSource, source.sourceId]); // eslint-disable-line react-hooks/exhaustive-deps
  return <AlertsProvider alerts={alerts}>{children}</AlertsProvider>;
}
