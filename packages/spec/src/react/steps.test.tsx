// @vitest-environment jsdom
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { A2UI_VERSION, type SurfaceAction, type SurfaceComponent, applyMessages, conditionHolds, upgradeComponent } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const surfaceOf = (components: SurfaceComponent[], data: unknown = {}, metadata?: Record<string, unknown>) =>
  applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components, dataModel: data as Record<string, unknown>, ...(metadata ? { metadata: { extensions: metadata } } : {}) } }]).main!;

const dataSource = memoryDataSource({ tables: { rewards: [{ id: 1, name: "Coffee" }, { id: 2, name: "Tea" }] } });
const label = (id: string, text: string) => ({ id, component: "Text", text }) as SurfaceComponent;
const set = (path: string, value: unknown) => ({ functionCall: { "@call": "setValue", args: { path, value } } });
const draw = (components: SurfaceComponent[], data: unknown = {}, onAction = vi.fn<(a: SurfaceAction) => void>(), metadata?: Record<string, unknown>) => {
  render(
    <ThemeProvider storage={null}>
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={surfaceOf(components, data, metadata)} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} />
      </DataSourceProvider>
    </ThemeProvider>,
  );
  return onAction;
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("visibleWhen: empty", () => {
  it("holds only while nothing is there, and is the opposite of a bare path", () => {
    const empty = { path: "/choice", empty: true };
    for (const nothing of [{}, { choice: null }, { choice: "" }, { choice: false }]) {
      expect(conditionHolds(empty, nothing)).toBe(true);
      expect(conditionHolds({ path: "/choice" }, nothing)).toBe(false);
    }
    for (const something of [{ choice: "1" }, { choice: 0 }, { choice: true }]) {
      expect(conditionHolds(empty, something)).toBe(false);
      expect(conditionHolds({ path: "/choice" }, something)).toBe(true);
    }
    // The forms that were there still mean what they did.
    expect(conditionHolds({ path: "/step", equals: 1 }, { step: 1 })).toBe(true);
    expect(conditionHolds({ path: "/step", in: [2, 3] }, { step: 1 })).toBe(false);
  });

  it("is accepted by the catalog on any component, one form at a time, and v0.9 documents are read as they were", () => {
    expect(analyticsCatalog.validateComponent({ id: "t", component: "Text", text: "Choose a reward", visibleWhen: { path: "/choice", empty: true } })).toEqual([]);
    // `empty: false` says "has a value" outright: the same as the bare path, so it is valid, not repaired.
    expect(analyticsCatalog.validateComponent({ id: "t", component: "Text", text: "x", visibleWhen: { path: "/choice", empty: false } })).toEqual([]);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "Text", text: "x", visibleWhen: { path: "/choice", empty: false, equals: 1 } })[0]!.message).toMatch(/one of `equals`, `in` and `empty`/);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "Text", text: "x", visibleWhen: { path: "/choice", empty: "no" } })[0]!.message).toMatch(/empty/);
    for (const data of [{}, { choice: "" }, { choice: false }, { choice: null }, { choice: "pro" }, { choice: 0 }]) {
      expect(conditionHolds({ path: "/choice", empty: false }, data)).toBe(conditionHolds({ path: "/choice" }, data));
      expect(conditionHolds({ path: "/choice", empty: false }, data)).toBe(!conditionHolds({ path: "/choice", empty: true }, data));
    }
    expect(analyticsCatalog.validateComponent({ id: "t", component: "Text", text: "x", visibleWhen: { path: "/choice", empty: true, equals: 1 } })[0]!.message).toMatch(/one of `equals`, `in` and `empty`/);
    // A v0.9 component: its bare `{ path }` is a binding, and a condition with other keys is left alone.
    const upgraded = upgradeComponent({ id: "t", component: "Text", text: { path: "/a" }, visibleWhen: { path: "/choice", empty: true } } as never) as Record<string, unknown>;
    expect(upgraded.text).toEqual({ "@path": "/a" });
    expect(upgraded.visibleWhen).toEqual({ path: "/choice", empty: true });
  });

  it("shows a hint until the choice is made", () => {
    draw(
      [
        { id: "root", component: "Column", children: ["hint", "pick", "chosen"] },
        { ...label("hint", "Choose a reward."), visibleWhen: { path: "/choice", empty: true } } as SurfaceComponent,
        { id: "pick", component: "Chips", items: ["Coffee", "Tea"], selected: { "@path": "/choice" }, action: { event: { name: "choose" } } },
        { ...label("chosen", "Reward chosen."), visibleWhen: { path: "/choice" } } as SurfaceComponent,
      ],
      {},
    );
    expect(screen.queryByText("Choose a reward.")).not.toBeNull();
    expect(screen.queryByText("Reward chosen.")).toBeNull();
    press("Tea");
    expect(screen.queryByText("Choose a reward.")).toBeNull();
    expect(screen.queryByText("Reward chosen.")).not.toBeNull();
  });
});

describe("a Button that waits for a choice", () => {
  const next = (requires: string[]): SurfaceComponent[] => [
    { id: "next", component: "Button", child: "next-label", requires, action: { event: { name: "continue", context: { choice: { "@path": "/choice" } } } } },
    label("next-label", "Continue"),
  ];

  it("RowList select: unavailable until a row is chosen, a press says what is missing and moves to the first row, then it runs", async () => {
    const onAction = draw([
      { id: "root", component: "Column", children: ["rewards", "next"] },
      { id: "rewards", component: "RowList", sourceId: "memory", sql: "SELECT * FROM rewards", child: "reward", label: "Rewards", sorts: [{ column: "id" }], rowKey: "id", select: { "@path": "/choice" } },
      { id: "reward", component: "Text", text: { "@path": "name" } },
      ...next(["rewards"]),
    ]);
    await waitFor(() => expect(document.querySelectorAll(".sf-rowlist-press")).toHaveLength(2));
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(button);
    expect(onAction).not.toHaveBeenCalled();
    // Said in words beside the thing to choose, and moved to its first row.
    expect(screen.getByRole("alert").textContent).toBe("Rewards: choose one to continue.");
    expect(screen.getByRole("alert").closest(".sf-a2-choice")!.contains(document.querySelector(".sf-rowlist-press"))).toBe(true);
    expect(document.activeElement).toBe(document.querySelector(".sf-rowlist-press"));
    expect(screen.getByText("Nothing was sent. Rewards: choose one to continue.")).toBeTruthy();

    fireEvent.click(document.querySelectorAll(".sf-rowlist-press")[1]!);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(button);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "continue", context: { choice: "2" } });
  });

  it("FilterSelect value: waits until a value is chosen, and focus goes to the select", () => {
    const onAction = draw([
      { id: "root", component: "Column", children: ["tier", "next"] },
      { id: "tier", component: "FilterSelect", label: "Tier", column: "tier", value: { "@path": "/choice" }, options: ["Gold", "Silver"] },
      ...next(["tier"]),
    ]);
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Tier: choose one to continue.");
    expect(document.activeElement).toBe(screen.getByLabelText(/^Tier/));
    fireEvent.change(screen.getByLabelText(/^Tier/), { target: { value: "Gold" } });
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(button);
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "continue", context: { choice: "Gold" } });
  });

  it("Chips selected: waits for a chip, and a Chips with no `selected` is not waited for", () => {
    const onAction = draw([
      { id: "root", component: "Column", children: ["pick", "other", "next"] },
      { id: "pick", component: "Chips", items: ["Coffee", "Tea"], selected: { "@path": "/choice" }, action: { event: { name: "choose" } } },
      { id: "other", component: "Chips", items: ["Not a choice"], action: { event: { name: "choose" } } },
      ...next(["pick", "other"]),
    ]);
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(screen.getByRole("alert").textContent).toBe("Choose one of the options to continue.");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Coffee" }));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    press("Tea");
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(button);
    // The chip's own event, then Continue's.
    expect(onAction.mock.calls.map(([a]) => a.name)).toEqual(["choose", "continue"]);
  });

  it("DataGrid select is waited for too, and one that is not shown is not", async () => {
    draw(
      [
        { id: "root", component: "Column", children: ["grid", "next"] },
        { id: "grid", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM rewards", height: 200, rowKey: "id", select: { "@path": "/choice" }, visibleWhen: { path: "/show", equals: true } },
        ...next(["grid"]),
      ],
      { show: true },
    );
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    cleanup();
    draw(
      [
        { id: "root", component: "Column", children: ["grid", "next"] },
        { id: "grid", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM rewards", height: 200, rowKey: "id", select: { "@path": "/choice" }, visibleWhen: { path: "/show", equals: true } },
        ...next(["grid"]),
      ],
      { show: false },
    );
    expect(screen.getByRole("button", { name: "Continue" }).hasAttribute("aria-disabled")).toBe(false);
  });
});

describe("StepFlow current", () => {
  const steps = [
    { id: "pick", title: "Pick a reward" },
    { id: "details", title: "Your details" },
    { id: "confirm", title: "Confirm" },
  ];
  const flow = (current: unknown, extra: Partial<SurfaceComponent>[] = []): SurfaceComponent[] => [
    { id: "root", component: "Column", children: ["flow", "next"] },
    { id: "flow", component: "StepFlow", label: "Enrol", steps: steps.map((step, index) => ({ ...step, ...(extra[index] ?? {}) })), ...(current === undefined ? {} : { current }) } as SurfaceComponent,
    { id: "next", component: "Button", child: "next-label", action: set("/step", 3) },
    label("next-label", "Next"),
  ];
  const statuses = () => [...document.querySelectorAll("li.sf-flow-step")].map((li) => li.getAttribute("data-status"));
  const currentTitle = () => document.querySelector('li[aria-current="step"] .sf-flow-title')?.textContent;

  it("is valid with `current` and steps that have no status, and refused with neither", () => {
    expect(analyticsCatalog.validateComponent(flow(2)[1]!)).toEqual([]);
    expect(analyticsCatalog.validateComponent(flow({ "@path": "/step" })[1]!)).toEqual([]);
    expect(analyticsCatalog.validateComponent(flow("details")[1]!)).toEqual([]);
    const refused = analyticsCatalog.validateComponent(flow(undefined)[1]!);
    expect(refused).toEqual([{ path: "/current", message: expect.stringMatching(/Give each step a `status`, or give `current`/) }]);
    expect(analyticsCatalog.validateComponent(flow(0)[1]!)[0]!.path).toBe("/current");
    // Steps that carry their own status need no `current`, as before.
    expect(analyticsCatalog.validateComponent(analyticsCatalog.components.StepFlow!.example as never)).toEqual([]);
  });

  it("by number: steps before are done, it is in progress and says so to assistive technology, later ones have not begun", () => {
    draw(flow(2));
    expect(statuses()).toEqual(["done", "current", "pending"]);
    expect(currentTitle()).toBe("Your details");
    expect(screen.getByText("1 of 3 done")).toBeTruthy();
  });

  it("by id, by a number written as text, past the end (all done) and with no match (none begun)", () => {
    draw(flow("confirm"));
    expect(statuses()).toEqual(["done", "done", "current"]);
    cleanup();
    draw(flow("1"));
    expect(statuses()).toEqual(["current", "pending", "pending"]);
    cleanup();
    draw(flow(4));
    expect(statuses()).toEqual(["done", "done", "done"]);
    expect(screen.getByText("3 of 3 done")).toBeTruthy();
    expect(document.querySelector('li[aria-current="step"]')).toBeNull();
    cleanup();
    draw(flow("nowhere"));
    expect(statuses()).toEqual(["pending", "pending", "pending"]);
  });

  it("a step's own status wins over `current`", () => {
    draw(flow(2, [{ status: "skipped" } as never, { status: "waiting" } as never]));
    expect(statuses()).toEqual(["skipped", "waiting", "pending"]);
    expect(screen.getByText("1 of 3 done")).toBeTruthy();
  });

  it("follows a binding to /step as a setValue moves it", () => {
    draw(flow({ "@path": "/step" }), { step: 1 });
    expect(statuses()).toEqual(["current", "pending", "pending"]);
    expect(currentTitle()).toBe("Pick a reward");
    press("Next");
    expect(statuses()).toEqual(["done", "done", "current"]);
    expect(currentTitle()).toBe("Confirm");
    expect(screen.getByText("2 of 3 done")).toBeTruthy();
  });
});

describe("a Button with an event and a function call", () => {
  const confirm = (action: unknown): SurfaceComponent[] => [
    { id: "root", component: "Column", children: ["ask", "thanks"] },
    { id: "ask", component: "Column", visibleWhen: { path: "/confirmed", empty: true }, children: ["go"] },
    { id: "go", component: "Button", child: "go-label", action } as SurfaceComponent,
    label("go-label", "Confirm"),
    { ...label("thanks", "Thank you."), visibleWhen: { path: "/confirmed", equals: true } } as SurfaceComponent,
  ];
  const both = { event: { name: "confirm", context: { plan: { "@path": "/plan" } } }, functionCall: { "@call": "setValue", args: { path: "/confirmed", value: true } } };

  it("is valid, and is written in the schema", () => {
    expect(analyticsCatalog.validateComponent(confirm(both)[2]!)).toEqual([]);
  });

  it("sends the event first and then runs the call, both reading the data as it was pressed", () => {
    const order: string[] = [];
    const onAction = vi.fn<(a: SurfaceAction) => void>((a) => order.push(`event ${a.name} ${JSON.stringify(a.context)} ${screen.queryByText("Thank you.") ? "after" : "before"}`));
    draw(confirm(both), { plan: "pro" }, onAction);
    press("Confirm");
    expect(order).toEqual(['event confirm {"plan":"pro"} before']);
    expect(screen.queryByText("Thank you.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("runs only functions marked as actions, and nothing when the event is refused by the agent's contract", () => {
    const contract = { surfaces_expects: { confirm: { type: "object", properties: { plan: { type: "string" } }, required: ["plan"] } } };
    const onAction = draw(confirm(both), {}, vi.fn(), contract);
    press("Confirm");
    // `plan` is not in the data model: the event does not match, so it is not sent and the page does not claim it was.
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.queryByText("Thank you.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeNull();
    cleanup();
    const sent = draw(confirm(both), { plan: "pro" }, vi.fn(), contract);
    press("Confirm");
    expect(sent).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Thank you.")).not.toBeNull();
    cleanup();
    // A function that is not an action does nothing from a control, with or without an event.
    const quiet = draw(confirm({ event: { name: "confirm" }, functionCall: { "@call": "formatString", args: { value: "x" } } }), {});
    press("Confirm");
    expect(quiet).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Thank you.")).toBeNull();
  });

  it("waits for `requires` like any button, and leaves single actions as they were", () => {
    const onAction = draw(
      [
        { id: "root", component: "Column", children: ["name", "go"] },
        { id: "name", component: "TextField", label: "Name", value: { "@path": "/name" }, required: true },
        { id: "go", component: "Button", child: "go-label", requires: ["name"], action: both } as SurfaceComponent,
        label("go-label", "Confirm"),
      ],
      {},
    );
    press("Confirm");
    expect(onAction).not.toHaveBeenCalled();
    cleanup();
    const single = draw(confirm({ event: { name: "confirm" } }), {});
    press("Confirm");
    expect(single).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Thank you.")).toBeNull();
    cleanup();
    draw(confirm(set("/confirmed", true)), {});
    press("Confirm");
    expect(screen.queryByText("Thank you.")).not.toBeNull();
  });

  it("still refuses a bare call, with its message, and an event written with a function call that is not one", () => {
    expect(analyticsCatalog.validateComponent({ id: "b", component: "Button", child: "l", action: { "@call": "openUrl" } })[0]!.message).toMatch(/inside `functionCall`/);
    const bad = analyticsCatalog.validateComponent({ id: "b", component: "Button", child: "l", action: { event: { name: "go" }, functionCall: { call: "setValue" } } });
    expect(bad.length).toBeGreaterThan(0);
    expect(bad.every((issue) => issue.path.startsWith("/action/functionCall"))).toBe(true);
  });
});

describe("focus when a step changes", () => {
  const wizard = (headed: boolean): SurfaceComponent[] => [
    { id: "root", component: "Column", children: ["one", "two"] },
    { id: "one", component: "Column", visibleWhen: { path: "/step", equals: 1 }, children: ["h-one", "next"] },
    { ...label("h-one", "Your plan"), variant: "h2" } as SurfaceComponent,
    { id: "next", component: "Button", child: "next-label", action: set("/step", 2) } as SurfaceComponent,
    label("next-label", "Next"),
    { id: "two", component: "Column", visibleWhen: { path: "/step", equals: 2 }, children: [...(headed ? ["h-two"] : []), "back", "name"] },
    { ...label("h-two", "Your details"), variant: "h2" } as SurfaceComponent,
    { id: "back", component: "Button", child: "back-label", action: set("/step", 1) } as SurfaceComponent,
    label("back-label", "Back"),
    { id: "name", component: "TextField", label: "Name", value: { "@path": "/name" } },
  ];

  it("lands on the new step's heading, made focusable, when the control that ran it goes away", () => {
    draw(wizard(true), { step: 1 });
    screen.getByRole("button", { name: "Next" }).focus();
    press("Next");
    const heading = screen.getByRole("heading", { name: "Your details" });
    expect(document.activeElement).toBe(heading);
    expect(heading.getAttribute("tabindex")).toBe("-1");
    // The one that was already there was not the target, and going back lands on that step's own heading.
    press("Back");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Your plan" }));
  });

  it("with no heading in the step, lands on the first control it showed, as it did", () => {
    draw(wizard(false), { step: 1 });
    screen.getByRole("button", { name: "Next" }).focus();
    press("Next");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Back" }));
  });

  it("leaves focus alone when the control stays, even if a heading is shown", () => {
    draw(
      [
        { id: "root", component: "Column", children: ["open", "more"] },
        { id: "open", component: "Button", child: "open-label", action: set("/more", true) } as SurfaceComponent,
        label("open-label", "Show more"),
        { id: "more", component: "Column", visibleWhen: { path: "/more", equals: true }, children: ["h"] },
        { ...label("h", "More"), variant: "h3" } as SurfaceComponent,
      ],
      {},
    );
    screen.getByRole("button", { name: "Show more" }).focus();
    press("Show more");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Show more" }));
  });
});
