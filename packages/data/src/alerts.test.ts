import { create } from "@bufbuild/protobuf";
import { AggregateFunction, AlertComparison, AlertRuleSchema, AlertState, FilterOperator } from "@surfaces-ui/proto";
import { describe, expect, it, vi } from "vitest";
import { AlertRuleError, alertConditionText, alertEveryMinutes, alertMeasureText, alertRuleProblems, alertStateFor, checkAlert, memoryAlerts } from "./alerts.js";
import { memoryDataSource } from "./memory.js";

const orders = [
  { region: "North", status: "refunded", amount: 40 },
  { region: "North", status: "paid", amount: 60 },
  { region: "South", status: "paid", amount: 100 },
  { region: "South", status: "refunded", amount: 10 },
];
const dataSource = memoryDataSource({ sourceId: "shop", tables: { orders } });
const refunds = {
  id: "refunds",
  name: "Refunds",
  sourceId: "shop",
  sql: "SELECT * FROM orders",
  measure: { function: AggregateFunction.SUM, column: "amount" },
  filters: [{ column: "status", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue" as const, value: "refunded" } }] }],
  comparison: AlertComparison.ABOVE,
  threshold: 45,
  every: "1h",
  subscribers: ["ada"],
};

describe("an alert rule", () => {
  it("says what is wrong with it, one sentence each", () => {
    expect(alertRuleProblems(refunds)).toEqual([]);
    expect(alertRuleProblems({})).toEqual(["Give the alert a name.", "Say which source it reads.", "Give the query it reads.", "Say how the number is summarised: a sum, an average, a count.", "Say when it fires: above, below or outside a range."]);
    expect(alertRuleProblems({ ...refunds, measure: { function: AggregateFunction.SUM } })).toEqual(["Say which column the number is taken from."]);
    expect(alertRuleProblems({ ...refunds, measure: { function: AggregateFunction.COUNT } })).toEqual([]);
    expect(alertRuleProblems({ ...refunds, comparison: AlertComparison.OUTSIDE })).toEqual(["A range needs an upper limit."]);
    expect(alertRuleProblems({ ...refunds, comparison: AlertComparison.OUTSIDE, upper: 10 })).toEqual(["The upper limit must be greater than the lower one."]);
    expect(alertRuleProblems({ ...refunds, every: "hourly" })).toEqual(['Write how often as a number and a unit: "15m", "1h" or "1d".']);
  });

  it("is put in words, and its number held against its limits", () => {
    const rule = create(AlertRuleSchema, { ...refunds, comparison: AlertComparison.OUTSIDE, threshold: 10, upper: 20 });
    expect(alertMeasureText(rule)).toBe("Sum of amount");
    expect(alertConditionText(rule)).toBe("outside 10 to 20");
    expect([5, 10, 15, 20, 25, null, Number.NaN].map((v) => alertStateFor(rule, v))).toEqual([AlertState.FIRING, AlertState.OK, AlertState.OK, AlertState.OK, AlertState.FIRING, AlertState.NO_DATA, AlertState.NO_DATA]);
    expect([alertEveryMinutes("15m"), alertEveryMinutes("2h"), alertEveryMinutes("1d"), alertEveryMinutes("0m"), alertEveryMinutes("soon")]).toEqual([15, 120, 1440, undefined, undefined]);
  });
});

describe("checkAlert", () => {
  it("asks the engine for the one number, with the rule's filters, and holds it against the limit", async () => {
    expect(await checkAlert(refunds, dataSource)).toEqual({ state: AlertState.FIRING, value: 50, summary: "Sum of amount is 50, above 45." });
    expect(await checkAlert({ ...refunds, threshold: 60 }, dataSource)).toEqual({ state: AlertState.OK, value: 50, summary: "Sum of amount is 50, not above 60." });
    expect(await checkAlert({ ...refunds, filters: [], measure: { function: AggregateFunction.COUNT }, comparison: AlertComparison.BELOW, threshold: 10 }, dataSource)).toMatchObject({ state: AlertState.FIRING, value: 4 });
  });

  it("says so when there is nothing to summarise, when the query fails and when the rule is not whole", async () => {
    const none = await checkAlert({ ...refunds, filters: [{ column: "status", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue", value: "lost" } }] }] }, dataSource);
    expect(none.state).toBe(AlertState.NO_DATA);
    const failed = await checkAlert({ ...refunds, sql: "SELECT * FROM nowhere" }, dataSource);
    expect(failed.state).toBe(AlertState.ERROR);
    expect(failed.summary).toMatch(/^The query could not be run: /);
    expect(await checkAlert({ ...refunds, name: "" }, dataSource)).toEqual({ state: AlertState.ERROR, summary: "Give the alert a name." });
  });
});

describe("memoryAlerts", () => {
  const at = (n: number) => () => new Date(Date.UTC(2026, 11, 1, n));

  it("saves a new rule at version 1, a change at the next, and refuses a stale one", async () => {
    const alerts = memoryAlerts({ dataSource });
    const { rule } = await alerts.saveAlertRule({ rule: { ...refunds, id: "" }, expectedVersion: 0, savedBy: "ada" });
    expect(rule).toMatchObject({ id: "alert-1", version: 1, state: AlertState.UNSPECIFIED });
    const changed = await alerts.saveAlertRule({ rule: { ...rule!, threshold: 60 }, expectedVersion: 1 });
    expect(changed.rule).toMatchObject({ version: 2, threshold: 60 });
    await expect(alerts.saveAlertRule({ rule: { ...rule!, threshold: 70 }, expectedVersion: 1 })).rejects.toMatchObject({ code: "stale" });
    await expect(alerts.saveAlertRule({ rule: { ...refunds, name: "" }, expectedVersion: 0 })).rejects.toBeInstanceOf(AlertRuleError);
    await expect(alerts.saveAlertRule({ rule: { ...refunds, id: "gone" }, expectedVersion: 3 })).rejects.toMatchObject({ code: "not_found" });
  });

  it("records a stored rule's checks, says when the state turned, and tells the backend once each way", async () => {
    let hour = 1;
    const onChange = vi.fn();
    const alerts = memoryAlerts({ dataSource, rules: [{ ...refunds, threshold: 60 }], now: () => at(hour)(), onChange });
    const first = await alerts.checkAlertRule({ target: { case: "ruleId", value: "refunds" } });
    expect(first.event).toMatchObject({ state: AlertState.OK, value: 50, changed: false, version: 1 });
    // The limit comes down: the same number now fires.
    const saved = await alerts.saveAlertRule({ rule: { ...(await alerts.listAlertRules({})).rules[0]!, threshold: 45 }, expectedVersion: 1 });
    // What a check found is kept across a save, whatever the client sent back.
    expect(saved.rule).toMatchObject({ state: AlertState.OK, lastValue: 50 });
    hour = 2;
    const second = await alerts.checkAlertRule({ target: { case: "ruleId", value: "refunds" } });
    expect(second.event).toMatchObject({ state: AlertState.FIRING, changed: true, version: 2 });
    hour = 3;
    await alerts.checkAlertRule({ target: { case: "ruleId", value: "refunds" } });
    expect(onChange).toHaveBeenCalledTimes(1);
    const rule = (await alerts.listAlertRules({ sourceId: "shop" })).rules[0]!;
    expect(rule).toMatchObject({ state: AlertState.FIRING, lastValue: 50, lastChecked: "2026-12-01T03:00:00.000Z", since: "2026-12-01T02:00:00.000Z" });
    expect((await alerts.listAlertEvents({ ruleId: "refunds" })).events.map((e) => e.at.slice(11, 13))).toEqual(["03", "02", "01"]);
    expect((await alerts.listAlertRules({ sourceId: "elsewhere" })).rules).toEqual([]);
  });

  it("checks a draft without recording it, and tells nobody about a muted rule", async () => {
    const onChange = vi.fn();
    const alerts = memoryAlerts({ dataSource, rules: [{ ...refunds, muted: true, threshold: 60 }], onChange });
    const draft = await alerts.checkAlertRule({ target: { case: "draft", value: refunds } });
    expect(draft.event).toMatchObject({ state: AlertState.FIRING, value: 50 });
    expect((await alerts.listAlertEvents({})).events).toEqual([]);
    await alerts.checkAlertRule({ target: { case: "ruleId", value: "refunds" } });
    await alerts.saveAlertRule({ rule: { ...(await alerts.listAlertRules({})).rules[0]!, threshold: 45 }, expectedVersion: 1 });
    await alerts.checkAlertRule({ target: { case: "ruleId", value: "refunds" } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds and removes one subscriber without a new version, and starts from earlier checks", async () => {
    const alerts = memoryAlerts({
      dataSource,
      rules: [refunds],
      events: [
        { ruleId: "refunds", at: "2026-11-30T01:00:00Z", state: AlertState.OK, value: 30 },
        { ruleId: "refunds", at: "2026-11-30T02:00:00Z", state: AlertState.FIRING, value: 50 },
        { ruleId: "refunds", at: "2026-11-30T03:00:00Z", state: AlertState.FIRING, value: 52 },
      ],
    });
    expect((await alerts.listAlertRules({})).rules[0]).toMatchObject({ state: AlertState.FIRING, lastValue: 52, since: "2026-11-30T02:00:00Z" });
    const added = await alerts.setAlertSubscription({ ruleId: "refunds", subscriber: "grace", subscribed: true });
    expect(added.rule).toMatchObject({ subscribers: ["ada", "grace"], version: 1 });
    const removed = await alerts.setAlertSubscription({ ruleId: "refunds", subscriber: "ada", subscribed: false });
    expect(removed.rule!.subscribers).toEqual(["grace"]);
    await alerts.deleteAlertRule({ id: "refunds" });
    await expect(alerts.checkAlertRule({ target: { case: "ruleId", value: "refunds" } })).rejects.toMatchObject({ code: "not_found" });
  });
});
