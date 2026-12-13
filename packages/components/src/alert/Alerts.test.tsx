// @vitest-environment jsdom
import { type Alerts, memoryAlerts, memoryDataSource } from "@surfaces-ui/data";
import { AggregateFunction, AlertComparison, AlertState } from "@surfaces-ui/proto";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertEditor, AlertList, AlertsProvider, alertDraftFromRule, alertRuleFromDraft, alertRuleText } from "./Alerts.js";

afterEach(cleanup);

const dataSource = memoryDataSource({
  sourceId: "shop",
  tables: {
    orders: [
      { status: "refunded", amount: 50 },
      { status: "paid", amount: 160 },
    ],
  },
});
const rule = (id: string, name: string, threshold: number, extra: object = {}) => ({
  id,
  name,
  sourceId: "shop",
  sql: "SELECT * FROM orders",
  measure: { function: AggregateFunction.SUM, column: "amount" },
  comparison: AlertComparison.ABOVE,
  threshold,
  every: "1h",
  subscribers: ["ada"],
  ...extra,
});
const backend = (onChange = vi.fn()): Alerts =>
  memoryAlerts({
    dataSource,
    onChange,
    now: () => new Date(Date.UTC(2026, 11, 2, 9)),
    rules: [rule("quiet", "Order value", 500), rule("loud", "Revenue ceiling", 100, { description: "Tell finance." })],
    events: [
      { ruleId: "loud", at: "2026-12-01T01:00:00Z", state: AlertState.OK, value: 90 },
      { ruleId: "loud", at: "2026-12-01T02:00:00Z", state: AlertState.FIRING, value: 180 },
      { ruleId: "loud", at: "2026-12-01T03:00:00Z", state: AlertState.FIRING, value: 210 },
      { ruleId: "quiet", at: "2026-12-01T03:00:00Z", state: AlertState.OK, value: 210 },
    ],
  });
const item = (name: string) => screen.getByRole("heading", { name }).closest("li")!;

describe("AlertList", () => {
  it("lists firing alerts first, with what each watches, how it stands and how its last checks went", async () => {
    render(<AlertList alerts={backend()} sourceId="shop" />);
    await screen.findByRole("list", { name: "Alerts" });
    expect(screen.getByText("1 alert is firing.")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Revenue ceiling", "Order value"]);
    const loud = item("Revenue ceiling");
    expect(loud.getAttribute("data-state")).toBe("fail");
    expect(loud.textContent).toContain("Sum of amount above 100, checked every hour");
    expect(loud.textContent).toContain("! Firing");
    expect(loud.textContent).toContain("210");
    expect(loud.textContent).toContain("Since Dec 1, 02:00 AM UTC.");
    expect(loud.textContent).toContain("Tells ada.");
    // Oldest first; the strip is for the eye, and a sentence says the same.
    expect([...loud.querySelectorAll(".sf-quality-cell")].map((c) => c.getAttribute("data-state"))).toEqual(["pass", "fail", "fail"]);
    expect(loud.querySelector(".sf-quality-strip")?.getAttribute("aria-hidden")).toBe("true");
    expect(loud.textContent).toContain("Of the last 3 checks, 2 found it firing.");
    expect(item("Order value").textContent).toContain("✓ Within limits");
  });

  it("checks one now, mutes it and adds the person to those told, saying what happened each time", async () => {
    const onContext = vi.fn();
    const alerts = backend();
    render(<AlertList alerts={alerts} subscriber="grace" onContext={onContext} />);
    await screen.findByRole("list", { name: "Alerts" });
    fireEvent.click(within(item("Order value")).getByRole("button", { name: /^Check now/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Order value: Sum of amount is 210; it fires above 500."));
    expect((await alerts.listAlertEvents({ ruleId: "quiet" })).events).toHaveLength(2);

    const mute = () => within(item("Order value")).getByRole("button", { name: /^Mute/ });
    expect(mute().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(mute());
    await waitFor(() => expect(mute().getAttribute("aria-pressed")).toBe("true"));
    expect(item("Order value").textContent).toContain("Muted: checked, but nobody is told.");

    const tell = () => within(item("Order value")).getByRole("button", { name: /^Tell me/ });
    fireEvent.click(tell());
    await waitFor(() => expect(tell().getAttribute("aria-pressed")).toBe("true"));
    expect(item("Order value").textContent).toContain("Tells ada, grace.");
    expect(onContext.mock.calls.map((c) => c[0].kind)).toEqual(["alert.checked", "alert.muted", "alert.subscribed"]);
  });

  it("deletes only after the person confirms, and offers edit and new when a host takes them", async () => {
    const onEdit = vi.fn();
    const alerts = backend();
    render(<AlertList alerts={alerts} onEdit={onEdit} />);
    await screen.findByRole("list", { name: "Alerts" });
    fireEvent.click(screen.getByRole("button", { name: "New alert" }));
    expect(onEdit).toHaveBeenLastCalledWith();
    fireEvent.click(within(item("Order value")).getByRole("button", { name: /^Edit/ }));
    expect(onEdit.mock.calls[1]![0]).toMatchObject({ id: "quiet" });

    fireEvent.click(within(item("Order value")).getByRole("button", { name: /^Delete/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect((await alerts.listAlertRules({})).rules).toHaveLength(2);
    fireEvent.click(within(item("Order value")).getByRole("button", { name: /^Delete/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete alert" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Order value" })).toBeNull());
    expect((await alerts.listAlertRules({})).rules.map((r) => r.id)).toEqual(["loud"]);
  });

  it("says so when there are none, when the backend fails and when there is no backend", async () => {
    render(<AlertList alerts={memoryAlerts({ dataSource })} />);
    expect(await screen.findByText("No alerts yet.")).toBeTruthy();
    cleanup();
    render(<AlertList alerts={{ ...backend(), listAlertRules: async () => Promise.reject(new Error("The alert service is not reachable.")) }} />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The alert service is not reachable."));
    cleanup();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<AlertList />)).toThrow(/No Alerts backend/);
    quiet.mockRestore();
  });
});

describe("AlertEditor", () => {
  const draft = { sourceId: "shop", sql: "SELECT * FROM orders", column: "amount", aggregate: "sum" as const, comparison: "above" as const, threshold: 100, name: "Revenue ceiling", subscribers: ["ada"] };

  it("tries a draft without storing it, then saves it at version 1 and tells the agent", async () => {
    const alerts = backend();
    const onSaved = vi.fn();
    const onContext = vi.fn();
    render(
      <AlertsProvider alerts={alerts}>
        <AlertEditor draft={{ ...draft, name: "Big orders" }} proposedBy="Analyst agent" savedBy="grace" onSaved={onSaved} onContext={onContext} />
      </AlertsProvider>,
    );
    expect(screen.getByText(/Proposed by Analyst agent/)).toBeTruthy();
    // The query it reads is highlighted like every other code view, never a plain block of text.
    const query = document.querySelector('.sf-plan-review-sql code[data-language="sql"]')!;
    expect(query.textContent).toBe("SELECT * FROM orders");
    expect([...query.querySelectorAll(".sf-tok-keyword")].map((token) => token.textContent)).toEqual(["SELECT", "FROM"]);
    fireEvent.click(screen.getByRole("button", { name: "Check now" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("! Sum of amount is 210; it fires above 100. It would be firing now."));
    expect((await alerts.listAlertRules({})).rules).toHaveLength(2);

    fireEvent.change(screen.getByLabelText(/^Limit/), { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "Save alert" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls[0]![0]).toMatchObject({ name: "Big orders", threshold: 250, version: 1, subscribers: ["ada"] });
    expect(screen.getByRole("status").textContent).toBe("Saved as version 1.");
    expect(onContext.mock.calls.map((c) => c[0].kind)).toEqual(["alert.tried", "alert.created"]);
    expect((await alerts.listAlertRules({})).rules).toHaveLength(3);
  });

  it("says what is missing before anything is sent, and asks for both limits of a range", async () => {
    const alerts = backend();
    const save = vi.spyOn(alerts, "saveAlertRule");
    render(<AlertEditor alerts={alerts} draft={{ ...draft, name: "", threshold: undefined }} />);
    fireEvent.click(screen.getByRole("button", { name: "Save alert" }));
    expect(within(screen.getByRole("alert")).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Give the alert a name.", "The limit must be a number."]);
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Fires while/), { target: { value: "outside" } });
    expect(screen.getByLabelText(/^Lower limit/)).toBeTruthy();
    expect(screen.getByLabelText(/^Upper limit/)).toBeTruthy();
  });

  it("changes a stored alert from the version it opened, keeping its filters and mute, and says so when it is stale", async () => {
    const alerts = backend();
    const stored = (await alerts.listAlertRules({})).rules.find((r) => r.id === "loud")!;
    await alerts.saveAlertRule({ rule: { ...stored, muted: true }, expectedVersion: 1 });
    render(<AlertEditor alerts={alerts} draft={alertDraftFromRule(stored)} rule={stored} />);
    expect(screen.getByRole("heading", { name: "Change the alert Revenue ceiling" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save alert" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/has changed since you opened it/));
  });

  it("goes between a plain draft and the rule a backend takes", () => {
    const made = alertRuleFromDraft({ ...draft, comparison: "outside", threshold: 10, upper: 20, every: "1d" });
    expect(made).toMatchObject({ comparison: AlertComparison.OUTSIDE, threshold: 10, upper: 20, every: "1d", measure: { function: AggregateFunction.SUM, column: "amount" } });
    expect(alertRuleText(made)).toBe("Sum of amount outside 10 to 20, checked every day");
    expect(alertDraftFromRule(made)).toMatchObject({ comparison: "outside", threshold: 10, upper: 20, aggregate: "sum", column: "amount" });
  });
});
