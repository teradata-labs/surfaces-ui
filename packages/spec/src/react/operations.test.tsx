// @vitest-environment jsdom
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { CONFIRM_WORD, type Operations, approvalDigest } from "@surfaces-ui/data";
import { type AppDocument, type AppDocumentPage, appAgentPrompt, operationExample, parseApp, validateApp } from "@surfaces-ui/document";
import { ApprovalRisk, type OperationDefinition, OperationStatus } from "@surfaces-ui/proto";
import { RUN_RISK, RUN_STATUS } from "@surfaces-ui/runtime";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { appOperationChecks } from "../operations.js";
import { OperationReceipt } from "./operations.js";
import { AppView, analyticsRenderers } from "./index.js";
import { ticketDesk, ticketsApp } from "./operations.fixture.js";

afterEach(cleanup);

const app = ticketsApp(analyticsCatalog.id);

function Host({ desk, start = "/", operations }: { desk: ReturnType<typeof ticketDesk>; start?: string; operations?: Operations }) {
  const [location, setLocation] = useState(start);
  return (
    <ThemeProvider storage={null}>
      <DataSourceProvider dataSource={desk.dataSource}>
        <output data-testid="location">{location}</output>
        {/* No onAction: everything a button does here goes through `operations`. */}
        <AppView app={app} catalog={analyticsCatalog} renderers={analyticsRenderers} location={location} onNavigate={setLocation} storage={null} operations={operations ?? desk.operations} />
      </DataSourceProvider>
    </ThemeProvider>
  );
}
const where = () => screen.getByTestId("location").textContent;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const live = () => document.querySelector(".sf-app-live")!.textContent!.trim();
const cells = (column: number) => [...document.querySelectorAll(`[role="row"] [role="gridcell"]:nth-child(${column})`)].map((cell) => cell.textContent);

describe("what the runtime knows of the contract", () => {
  it("holds the statuses and risks at the numbers operations.proto gives them", () => {
    expect(RUN_STATUS).toEqual({ done: OperationStatus.DONE, partial: OperationStatus.PARTIAL, invalid: OperationStatus.INVALID, refused: OperationStatus.REFUSED, needsApproval: OperationStatus.NEEDS_APPROVAL, stale: OperationStatus.STALE, failed: OperationStatus.FAILED });
    expect(RUN_RISK).toEqual({ low: ApprovalRisk.LOW, high: ApprovalRisk.HIGH, irreversible: ApprovalRisk.IRREVERSIBLE });
  });
});

describe("validateApp against the server's operations", () => {
  let definitions: OperationDefinition[];
  const check = async (change: (app: AppDocument) => void) => {
    definitions ??= (await ticketDesk().operations.listOperations({})).operations;
    const changed = structuredClone(app);
    change(changed);
    return validateApp(changed, analyticsCatalog, appOperationChecks(definitions));
  };
  const ticketPage = (given: AppDocument) => (given.pages[1] as AppDocumentPage).page;
  const setRun = (given: AppDocument, id: string, args: Record<string, unknown>) => {
    const component = ticketPage(given).components.find((c) => c.id === id)!;
    component.action = { functionCall: { "@call": "run", args } };
  };

  it("passes the sample desk, with and without the definitions", async () => {
    expect(validateApp(app, analyticsCatalog)).toEqual([]);
    expect(await check(() => {})).toEqual([]);
    expect("app" in parseApp(JSON.parse(JSON.stringify(app)))).toBe(true);
  });

  it("reports an operation the server does not have, listing the ones it has", async () => {
    const issues = await check((given) => {
      given.operations!.push("merge-tickets");
      setRun(given, "escalate", { operation: "merge-tickets" });
    });
    expect(issues.map((i) => i.message)).toContain('The server has no operation "merge-tickets". It has: add-ticket, close-ticket, escalate-ticket, delete-ticket, close-open-tickets, purge-closed-tickets.');
  });

  it("reports a required argument that is not given", async () => {
    const issues = await check((given) => setRun(given, "close", { operation: "close-ticket", args: { id: { "@path": "/@route/id" } } }));
    expect(issues).toEqual([{ path: "/pages/1/page/close/action/functionCall/args/args", message: '"close-ticket" needs `resolution` (Resolution).' }]);
  });

  it("reports an argument the operation does not take", async () => {
    const issues = await check((given) => setRun(given, "delete", { operation: "delete-ticket", args: { id: "T-1", table: "tickets" } }));
    expect(issues.map((i) => i.message)).toEqual(['"delete-ticket" takes no `table`; it takes id.']);
  });

  it("reports a literal that does not pass its field, by the check every backend uses, and leaves bindings to the server", async () => {
    const issues = await check((given) => setRun(given, "close", { operation: "close-ticket", args: { id: { "@path": "/@route/id" }, resolution: "x".repeat(201) } }));
    expect(issues).toHaveLength(1);
    expect(issues[0]!.path).toBe("/pages/1/page/close/action/functionCall/args/args/resolution");
    expect(issues[0]!.message).toMatch(/200/);
  });

  it("reports matching on an operation that does not take it", async () => {
    const issues = await check((given) => {
      const record = ticketPage(given).components.find((c) => c.id === "record")!;
      setRun(given, "delete", { operation: "delete-ticket", args: { id: "T-1" }, matching: record.id });
    });
    expect(issues.map((i) => i.message)).toEqual(['"delete-ticket" does not take matching rows: give it the record\'s key as an argument.']);
  });
});

describe("appAgentPrompt with operations", () => {
  it("shows an app with a run that passes validateApp against the same operations", async () => {
    const { operations } = await ticketDesk().operations.listOperations({});
    const prompt = appAgentPrompt(analyticsCatalog, { operations });
    const json = /### An app that runs an operation\n\n```json\n(.+)\n```/.exec(prompt)?.[1];
    expect(json).toBeTruthy();
    expect(json).toContain('"@call":"run"');
    const parsed = parseApp(JSON.parse(json!));
    expect("app" in parsed && validateApp(parsed.app, analyticsCatalog, appOperationChecks(operations))).toEqual([]);
    for (const operation of operations) expect(prompt).toContain(`  - \`${operation.id}\``);
    // The built-in example still passes, and the two say the same thing about every other rule.
    const first = /## Example\n\n```json\n(.+)\n```/.exec(prompt)![1]!;
    expect(validateApp((parseApp(JSON.parse(first)) as { app: AppDocument }).app, analyticsCatalog)).toEqual([]);
    for (const operation of operations) expect(validateApp(operationExample(analyticsCatalog.id, operation), analyticsCatalog, appOperationChecks(operations))).toEqual([]);
  });
});

describe("an app that runs operations, with no onAction handler", () => {
  it("a low risk operation runs on a press, and the grid on the source it refreshes shows the change with no reload", async () => {
    const desk = ticketDesk();
    render(<Host desk={desk} start="/tickets/T-1" />);
    await waitFor(() => expect(cells(3)).toEqual(["open"]));
    fireEvent.change(screen.getByRole("textbox", { name: /Resolution/ }), { target: { value: "New toner" } });
    fireEvent.click(button("Close ticket"));
    await waitFor(() => expect(cells(3)).toEqual(["closed"]));
    expect(cells(5)).toEqual(["New toner"]);
    expect(live()).toBe("Closed T-1.");
    expect(desk.operations.runs().map((r) => [r.operationId, r.status])).toEqual([["close-ticket", OperationStatus.DONE]]);
    expect(where()).toBe("/tickets/T-1");
  });

  it("while it is out the button is aria-disabled and says it is working, and a second press sends nothing", async () => {
    const desk = ticketDesk();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const slow: Operations = { ...desk.operations, run: async (request, options) => (await held, desk.operations.run(request, options)) };
    render(<Host desk={desk} start="/tickets/T-1" operations={slow} />);
    fireEvent.change(screen.getByRole("textbox", { name: /Resolution/ }), { target: { value: "Fixed" } });
    fireEvent.click(button("Close ticket"));
    const working = await screen.findByRole("button", { name: "Close ticket Working…" });
    expect(working.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(working);
    fireEvent.click(working);
    await act(async () => release());
    await waitFor(() => expect(live()).toBe("Closed T-1."));
    expect(desk.operations.runs()).toHaveLength(1);
    expect(button("Close ticket").getAttribute("aria-disabled")).toBeNull();
  });

  it("a value the server refuses is said beside its field, and focus moves there", async () => {
    const desk = ticketDesk();
    render(<Host desk={desk} start="/tickets/T-1" />);
    await waitFor(() => expect(cells(3)).toEqual(["open"]));
    fireEvent.click(button("Close ticket"));
    const field = screen.getByRole("textbox", { name: /Resolution/ });
    await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
    const described = field.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)?.textContent).join(" ");
    expect(described).toContain("Resolution is required.");
    expect(document.activeElement).toBe(field);
    expect(cells(3)).toEqual(["open"]);
    // Changing the value takes the server's words away; running again with one that passes closes it.
    fireEvent.change(field, { target: { value: "Fixed" } });
    expect(field.getAttribute("aria-invalid")).not.toBe("true");
    fireEvent.click(button("Close ticket"));
    await waitFor(() => expect(cells(3)).toEqual(["closed"]));
  });

  it("a run the server refuses says why beside the button, as an alert, and changes nothing", async () => {
    const desk = ticketDesk();
    render(<Host desk={desk} start="/tickets/T-1" />);
    fireEvent.click(button("Escalate"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("You may not run this. Nothing ran.");
    expect(button("Escalate").closest(".sf-run-control")!.contains(alert)).toBe(true);
    expect(live()).toBe("");
  });

  it("a high risk operation asks first: what will run, Cancel in focus, the button named for the action; approving runs it and then goes on", async () => {
    const desk = ticketDesk();
    render(<Host desk={desk} start="/tickets/T-2" />);
    const pressed = button("Delete ticket");
    pressed.focus();
    fireEvent.click(pressed);
    const dialog = await screen.findByRole("dialog", { name: "Delete ticket?" });
    expect(dialog.textContent).toContain("High risk");
    expect(dialog.textContent).toContain("Deletes one ticket. Changes desk.tickets.");
    expect([...dialog.querySelectorAll("dt, dd")].map((node) => node.textContent)).toEqual(["Operation", "delete-ticket", "id", "T-2"]);
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(desk.tickets()).toHaveLength(4);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete ticket" }));
    await waitFor(() => expect(where()).toBe("/"));
    expect(desk.tickets().map((t) => t.id)).toEqual(["T-1", "T-3", "T-4"]);
    expect(live()).toBe("Deleted T-2.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("saying no runs nothing, is recorded, and gives focus back to the button", async () => {
    const desk = ticketDesk();
    render(<Host desk={desk} start="/tickets/T-2" />);
    const pressed = button("Delete ticket");
    pressed.focus();
    fireEvent.click(pressed);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(live()).toBe("Not approved. Nothing ran."));
    expect(desk.tickets()).toHaveLength(4);
    expect(desk.operations.runs().map((r) => r.status)).toEqual([OperationStatus.REFUSED, OperationStatus.NEEDS_APPROVAL]);
    expect(document.activeElement).toBe(button("Delete ticket"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("an operation that cannot be undone waits for the typed word and the reason", async () => {
    const desk = ticketDesk();
    render(<Host desk={desk} />);
    fireEvent.click(button("Purge closed tickets"));
    const dialog = await screen.findByRole("dialog", { name: "Purge closed tickets?" });
    expect(dialog.textContent).toContain("Cannot be undone");
    const go = within(dialog).getByRole("button", { name: "Purge closed tickets" });
    expect(go.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(go);
    expect(within(dialog).getByRole("alert").textContent).toContain(`Type “${CONFIRM_WORD}”`);
    expect(desk.tickets()).toHaveLength(4);
    const word = within(dialog).getByRole("textbox", { name: `Type “${CONFIRM_WORD}” to go ahead` });
    expect(document.activeElement).toBe(word);
    // It opened on the first thing to fill in.
    expect(within(dialog).getByRole("textbox", { name: "Reason (required)" })).toBeTruthy();
    fireEvent.change(word, { target: { value: CONFIRM_WORD } });
    fireEvent.click(go);
    expect(within(dialog).getByRole("alert").textContent).toContain("Give a reason first.");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Reason (required)" }), { target: { value: "Year end clean-up" } });
    expect(go.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(go);
    await waitFor(() => expect(live()).toBe("Purged 1 closed ticket."));
    expect(desk.tickets().map((t) => t.id)).toEqual(["T-1", "T-2", "T-3"]);
    expect(desk.operations.runs()[0]!.reason).toBe("Year end clean-up");
  });

  it("a batch over what the list matches: the server counts the rows, and a partial run shows who was left alone", async () => {
    const desk = ticketDesk();
    render(<Host desk={desk} />);
    await waitFor(() => expect(cells(1)).toHaveLength(4));
    fireEvent.click(button("Close open tickets"));
    const dialog = await screen.findByRole("dialog", { name: "Close open tickets?" });
    // Ana owns three of the four; Ben's is skipped by the server's per-row rule.
    expect([...dialog.querySelectorAll("dt, dd")].map((node) => node.textContent)).toEqual(["Operation", "close-open-tickets", "Rows it applies to", "3"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close open tickets" }));
    const receipt = await screen.findByRole("region", { name: "Close open tickets" });
    expect(receipt.textContent).toContain("Partly done");
    expect(receipt.textContent).toContain("Done, except 2 left alone.");
    expect([...document.querySelectorAll(".sf-run-skipped li")].map((item) => item.textContent)).toEqual(["You may not change this one (1): T-2", "Already closed (1): T-4"]);
    // The receipt takes focus in an effect after it is drawn, so on a slow machine it can be on screen a moment before it has it.
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector(".sf-app-receipt")));
    await waitFor(() => expect(cells(3)).toEqual(["closed", "open", "closed", "closed"]));
    fireEvent.click(button("Continue"));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Close open tickets" })).toBeNull());
  });

  it("a run that changed nothing says so, and a long list of rows left alone is a few keys per reason", () => {
    const skipped = Array.from({ length: 79 }, (_, i) => ({ key: String(1000 + i), reason: "Already flagged." }));
    render(<OperationReceipt operation="flag-orders" title="Flag orders" message="Flagged 0 orders." affected={0} skipped={skipped} done={() => {}} />);
    const receipt = screen.getByRole("region", { name: "Flag orders" });
    expect(receipt.textContent).toContain("Nothing changed");
    expect(receipt.textContent).not.toContain("Partly done");
    expect([...document.querySelectorAll(".sf-run-skipped li")].map((item) => item.textContent)).toEqual(["Already flagged (79): 1000, 1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, and 69 more"]);
  });

  it("then: navigate goes to what the operation made", async () => {
    const desk = ticketDesk();
    render(<Host desk={desk} />);
    fireEvent.change(screen.getByRole("textbox", { name: /New ticket/ }), { target: { value: "Monitor flickers" } });
    fireEvent.click(button("Add ticket"));
    await waitFor(() => expect(where()).toBe("/tickets/T-5"));
    expect(await screen.findByRole("heading", { name: "Ticket T-5" })).toBeTruthy();
    await waitFor(() => expect(cells(2)).toEqual(["Monitor flickers"]));
  });

  it("does not offer approval when the subject was tampered with on the way: the digest is recomputed from what would be shown", async () => {
    const desk = ticketDesk();
    // Something between the server and the page changes which ticket the person is shown.
    const tampering: Operations = {
      ...desk.operations,
      run: async (request, options) => {
        const reply = await desk.operations.run(request, options);
        if (reply.approval) reply.approval.subject = { operation: "delete-ticket", args: { id: "T-3" } };
        return reply;
      },
    };
    render(<Host desk={desk} start="/tickets/T-2" operations={tampering} />);
    fireEvent.click(button("Delete ticket"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("What the server would run is not what this page was given to show, so approval was not offered. Nothing ran.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(desk.tickets()).toHaveLength(4);
    expect(desk.operations.runs().map((r) => r.status)).toEqual([OperationStatus.NEEDS_APPROVAL]);
    // The honest request has the digest `approvalDigest` gives for exactly what it shows.
    const honest = await desk.operations.run({ operationId: "delete-ticket", args: { id: "T-2" }, idempotencyKey: "k" });
    expect(honest.approval!.digest).toBe(await approvalDigest({ sql: honest.approval!.sql, subject: honest.approval!.subject }));
  });
});
