// @vitest-environment jsdom
import { A2UI_VERSION, type AppDocument, type PageDocument, type SurfaceAction, action, childList, dataBinding, defineCatalog, dynamicString, pageSurface } from "@surfaces-ui/document";
import { createRecorder } from "@surfaces-ui/trace";
import { TraceProvider } from "@surfaces-ui/trace/react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppView, type AppViewProps, type ComponentRenderer, RUN_RISK, RUN_STATUS, type RunApproval, type RunOperations, type RunRequest, type RunResponse, type RunState, SurfaceView, operationRunner, useRefreshedAt, useRunFieldError, useRunState } from "./index.js";

afterEach(cleanup);

// A team's own catalog and plain HTML renderers: nothing here is from @surfaces-ui/components or @surfaces-ui/data.
const catalog = defineCatalog({
  id: "urn:test:ops:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
    Entry: { description: "A text box.", props: { label: z.string(), value: dataBinding }, example: { id: "e", component: "Entry", label: "Name", value: { "@path": "/name" } } },
    Press: { description: "A button.", props: { label: z.string(), action }, events: { press: { description: "When pressed." } }, example: { id: "p", component: "Press", label: "Go", action: { event: { name: "go" } } } },
    List: { description: "Rows.", props: { sourceId: z.string(), sql: z.string() }, example: { id: "l", component: "List", sourceId: "s", sql: "SELECT 1" } },
  },
});

function Press({ id, label, press }: { id: string; label: string; press(): void }) {
  const { state, reread } = useRunState(id);
  const working = state?.status === "running" || state?.status === "approving";
  return (
    <>
      <button type="button" aria-disabled={working || undefined} onClick={press}>
        {working ? `${label} (working)` : label}
      </button>
      {state && ["refused", "stale", "failed", "invalid"].includes(state.status) && <p role="alert">{state.message}</p>}
      {reread && (
        <button type="button" onClick={reread}>
          Read again
        </button>
      )}
    </>
  );
}
function Entry({ label, value, path, change }: { label: string; value: string; path: string; change(value: string): void }) {
  const refused = useRunFieldError(path);
  return (
    <label>
      {label}
      <input value={value} onChange={(event) => change(event.target.value)} aria-invalid={refused.message ? true : undefined} />
      {refused.message && <span data-first={refused.first}>{refused.message}</span>}
    </label>
  );
}
function List({ sourceId }: { sourceId: string }) {
  return <p data-testid={`list-${sourceId}`}>{useRefreshedAt(sourceId) ?? "never"}</p>;
}
const renderers: Record<string, ComponentRenderer> = {
  Stack: ({ component, children }) => <div>{children(component.children)}</div>,
  Words: ({ props }) => <p>{String(props.text ?? "")}</p>,
  Entry: ({ props, component, setData }) => <Entry label={String(props.label)} value={String(props.value ?? "")} path={(component.value as { "@path": string })["@path"]} change={(value) => setData(component.value, value)} />,
  Press: ({ props, component, dispatch }) => <Press id={component.id} label={String(props.label)} press={() => dispatch(component.action)} />,
  List: ({ props }) => <List sourceId={String(props.sourceId)} />,
};

const page = (id: string, components: PageDocument["components"]): PageDocument => ({ id, title: id, catalogId: catalog.id, a2ui: A2UI_VERSION, components });
const run = (args: Record<string, unknown>) => ({ functionCall: { "@call": "run", args } });
const app: AppDocument = {
  id: "desk",
  title: "Desk",
  catalogId: catalog.id,
  a2ui: A2UI_VERSION,
  operations: ["close-ticket", "delete-ticket"],
  pages: [
    {
      route: "/tickets/[id]",
      page: page("ticket", [
        { id: "root", component: "Stack", children: ["note", "list", "other", "close", "delete", "cheat", "shown"] },
        { id: "note", component: "Entry", label: "Resolution", value: { "@path": "/draft/resolution" } },
        { id: "list", component: "List", sourceId: "support", sql: "SELECT * FROM tickets" },
        { id: "other", component: "List", sourceId: "billing", sql: "SELECT * FROM invoices" },
        { id: "close", component: "Press", label: "Close ticket", action: run({ operation: "close-ticket", args: { id: { "@path": "/@route/id" }, resolution: { "@path": "/draft/resolution" } }, then: { "@call": "navigate", args: { to: "/closed/[id]", values: { id: { "@path": "/@run/close/result/id" } } } } }) },
        { id: "delete", component: "Press", label: "Delete ticket", action: run({ operation: "delete-ticket", args: { id: { "@path": "/@route/id" } } }) },
        { id: "cheat", component: "Press", label: "Cheat", action: { functionCall: { "@call": "setValue", args: { path: "/@run/close", value: { status: "done", operation: "close-ticket" } } } } },
        { id: "shown", component: "Words", text: { "@call": "formatString", args: { value: "close: ${/@run/close/status|idle}" } } },
      ]),
    },
    { route: "/closed/[id]", page: page("closed", [{ id: "root", component: "Words", text: { "@call": "formatString", args: { value: "Closed ${/@route/id}" } } }]) },
    { route: "/", page: page("home", [{ id: "root", component: "Words", text: "Home" }]) },
  ],
};

const reply = (given: Partial<RunResponse>): RunResponse => ({ status: RUN_STATUS.done, errors: [], message: "", affected: 0, skipped: [], runId: "run-1", ...given });
const approval = (given: Partial<RunApproval> = {}): RunApproval => ({ id: "apr-1", title: "Delete ticket?", detail: "Deletes it.", sql: "", subject: { operation: "delete-ticket", args: { id: "T-1" } }, digest: "d:delete-ticket", expiresAt: new Date(Date.now() + 60_000).toISOString(), risk: RUN_RISK.high, reasonRequired: false, ...given });
/** A digest a test can read: it changes with the operation and each argument. */
const digest = async (content: { sql: string; subject: Record<string, unknown> }) => `d:${String(content.subject.operation)}${Object.keys((content.subject.args as object) ?? {}).length > 1 ? ":changed" : ""}`;

/** Operations a test scripts: each call to `run` takes the next answer. */
function scripted(answers: (RunResponse | Error | Promise<RunResponse>)[], refreshes: string[] = ["support"]): RunOperations & { requests: RunRequest[] } {
  const requests: RunRequest[] = [];
  return {
    requests,
    run: async (request) => {
      requests.push(request);
      const next = answers.shift();
      if (!next) throw new Error("No answer scripted.");
      if (next instanceof Error) throw next;
      return next;
    },
    getOperation: async ({ id }) => ({ operation: { title: id === "close-ticket" ? "Close ticket" : "Delete ticket", refreshes } }),
  };
}

function Host({ operations, start = "/tickets/T-1", ...more }: { operations?: RunOperations; start?: string } & Partial<AppViewProps>) {
  const [location, setLocation] = useState(start);
  return (
    <>
      <output data-testid="location">{location}</output>
      {/* What a person does by going elsewhere themselves: the host's own link, or Back. */}
      <button type="button" onClick={() => setLocation("/")}>
        Elsewhere
      </button>
      <AppView app={app} catalog={catalog} renderers={renderers} location={location} onNavigate={setLocation} storage={null} operations={operations} digest={digest} {...more} />
    </>
  );
}
const where = () => screen.getByTestId("location").textContent;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const live = () => document.querySelector(".sf-app-live")!.textContent!.trim();

describe("AppView and operations, with a team's own components", () => {
  it("runs a low risk operation on a press: one request with the arguments, the views it changed read again, the message is said and then runs", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.done, message: "Closed T-1.", result: { id: "T-1" }, affected: 1 })]);
    render(<Host operations={operations} />);
    expect(screen.getByText("close: idle")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Resolution"), { target: { value: "Fixed" } });
    press("Close ticket");
    // While it is out the control says so, and the page's data holds it.
    expect(screen.getByRole("button", { name: "Close ticket (working)" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("close: running")).toBeTruthy();
    // `then` read the operation's answer at /@run/close/result and went there.
    await waitFor(() => expect(where()).toBe("/closed/T-1"));
    expect(screen.getByText("Closed T-1")).toBeTruthy();
    expect(operations.requests).toHaveLength(1);
    expect(operations.requests[0]).toMatchObject({ operationId: "close-ticket", args: { id: "T-1", resolution: "Fixed" }, surfaceId: "ticket:/tickets/T-1", route: "/tickets/[id]" });
    expect(operations.requests[0]!.idempotencyKey.length).toBeGreaterThan(10);
    expect(operations.requests[0]!.approval).toBeUndefined();
    expect(live()).toBe("Closed T-1.");
    expect(document.querySelector(".sf-app-live")!.getAttribute("aria-live")).toBe("polite");
  });

  it("tells only the views on a source the operation refreshes to read again", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.done, message: "Deleted." })]);
    render(<Host operations={operations} confirm={async () => ({ allow: true })} />);
    expect(screen.getByTestId("list-support").textContent).toBe("never");
    press("Delete ticket");
    await waitFor(() => expect(screen.getByTestId("list-support").textContent).not.toBe("never"));
    expect(Number.isNaN(Date.parse(screen.getByTestId("list-support").textContent!))).toBe(false);
    expect(screen.getByTestId("list-billing").textContent).toBe("never");
  });

  it("sends nothing for a second press while the first is out", async () => {
    let finish: (value: RunResponse) => void = () => {};
    const operations = scripted([new Promise<RunResponse>((resolve) => (finish = resolve))]);
    render(<Host operations={operations} />);
    press("Close ticket");
    press(/Close ticket/);
    press(/Close ticket/);
    await act(async () => finish(reply({ status: RUN_STATUS.failed, message: "It failed." })));
    expect(operations.requests).toHaveLength(1);
    // Once it has answered, the control can be pressed again, under a new key.
    operations.run = async (request) => (operations.requests.push(request), reply({ status: RUN_STATUS.failed, message: "It failed." }));
    press("Close ticket");
    await waitFor(() => expect(operations.requests).toHaveLength(2));
    expect(operations.requests[1]!.idempotencyKey).not.toBe(operations.requests[0]!.idempotencyKey);
  });

  it("INVALID: each error is beside the input its argument was read from, and nothing else changes", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.invalid, message: "Nothing ran. Fix the fields marked.", errors: [{ field: "resolution", message: "Resolution is required." }] })]);
    render(<Host operations={operations} />);
    press("Close ticket");
    const error = await screen.findByText("Resolution is required.");
    expect(error.getAttribute("data-first")).toBe("true");
    expect(screen.getByLabelText(/Resolution/).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("close: invalid")).toBeTruthy();
    expect(where()).toBe("/tickets/T-1");
    expect(screen.getByTestId("list-support").textContent).toBe("never");
    expect(live()).toBe("");
  });

  it("clears what the last run said when another starts, so a refusal never sits under an older done", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.done, message: "Deleted." }), reply({ status: RUN_STATUS.invalid, message: "Nothing ran.", errors: [{ field: "resolution", message: "Resolution is required." }] })]);
    render(<Host operations={operations} confirm={async () => ({ allow: true })} />);
    press("Delete ticket");
    await waitFor(() => expect(live()).toBe("Deleted."));
    press("Close ticket");
    await screen.findByText("Resolution is required.");
    expect(live()).toBe("");
  });

  it.each([
    ["REFUSED", RUN_STATUS.refused, "You may not run this. Nothing ran.", "refused"],
    ["FAILED", RUN_STATUS.failed, "The operation failed. It may not have changed anything.", "failed"],
  ])("%s: the message is an alert where the control is, and nothing else changes", async (_name, status, message, word) => {
    const operations = scripted([reply({ status, message })]);
    render(<Host operations={operations} />);
    press("Close ticket");
    expect((await screen.findByRole("alert")).textContent).toBe(message);
    expect(screen.getByText(`close: ${word}`)).toBeTruthy();
    expect(where()).toBe("/tickets/T-1");
    expect(screen.getByTestId("list-support").textContent).toBe("never");
    expect(live()).toBe("");
    // The control is no longer marked as working.
    expect(screen.getByRole("button", { name: "Close ticket" }).getAttribute("aria-disabled")).toBeNull();
  });

  it("STALE: says so, and offers to read the record again, which refreshes its views and clears the message", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.stale, message: "This changed since you read it." })]);
    render(<Host operations={operations} />);
    press("Close ticket");
    expect((await screen.findByRole("alert")).textContent).toBe("This changed since you read it.");
    expect(screen.getByTestId("list-support").textContent).toBe("never");
    press("Read again");
    await waitFor(() => expect(screen.getByTestId("list-support").textContent).not.toBe("never"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("close: idle")).toBeTruthy();
  });

  it("answers a call that could not be made with a fixed sentence, never the error's own text", async () => {
    const operations = scripted([new Error("connect ECONNREFUSED 10.0.0.7 password=hunter2")]);
    render(<Host operations={operations} />);
    press("Close ticket");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The operation could not be reached, so it is not known whether anything changed. Check before trying again.");
    expect(document.body.textContent).not.toContain("hunter2");
  });

  it("NEEDS_APPROVAL: asks with the host's dialog, then sends the same arguments and key with the answer and the checked digest", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.needsApproval, approval: approval() }), reply({ status: RUN_STATUS.done, message: "Deleted T-1.", affected: 1 })]);
    const confirm = vi.fn(async (_request: RunApproval) => ({ allow: true, reason: "Duplicate" }));
    render(<Host operations={operations} confirm={confirm} />);
    press("Delete ticket");
    await waitFor(() => expect(live()).toBe("Deleted T-1."));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]![0]).toMatchObject({ id: "apr-1", title: "Delete ticket?", subject: { operation: "delete-ticket", args: { id: "T-1" } } });
    const [first, second] = operations.requests;
    expect(first!.approval).toBeUndefined();
    expect(second).toMatchObject({ operationId: "delete-ticket", args: first!.args, idempotencyKey: first!.idempotencyKey, approval: { id: "apr-1", allow: true, reason: "Duplicate", digest: "d:delete-ticket" } });
  });

  it("does not offer approval when the digest of what it would show is not the server's: the subject was tampered with", async () => {
    // The server's digest is of deleting T-1; what arrived to be shown has another argument in it.
    const tampered = approval({ subject: { operation: "delete-ticket", args: { id: "T-1", all: true } } });
    const operations = scripted([reply({ status: RUN_STATUS.needsApproval, approval: tampered })]);
    const confirm = vi.fn(async () => ({ allow: true }));
    render(<Host operations={operations} confirm={confirm} />);
    press("Delete ticket");
    expect((await screen.findByRole("alert")).textContent).toBe("What the server would run is not what this page was given to show, so approval was not offered. Nothing ran.");
    expect(confirm).not.toHaveBeenCalled();
    expect(operations.requests).toHaveLength(1);
  });

  it("does not offer approval of another operation than the one pressed, of an expired request, or with no way to check or ask", async () => {
    const cases: [Partial<RunApproval>, Partial<AppViewProps>, string][] = [
      [{ subject: { operation: "close-ticket", args: {} }, digest: "d:close-ticket" }, {}, "The server asked for approval of another operation than the one pressed, so approval was not offered. Nothing ran."],
      [{ expiresAt: new Date(Date.now() - 1000).toISOString() }, {}, "The approval ran out of time before it could be shown. Nothing ran. Try again."],
      [{}, { digest: undefined }, "This needs a person's approval, and this page cannot check what it would be approving. Nothing ran."],
      [{}, { confirm: undefined }, "This needs a person's approval, and this page has no way to ask for it. Nothing ran."],
    ];
    for (const [given, props, message] of cases) {
      const operations = scripted([reply({ status: RUN_STATUS.needsApproval, approval: approval(given) })]);
      const confirm = vi.fn(async () => ({ allow: true }));
      const view = render(<Host operations={operations} confirm={confirm} {...props} />);
      press("Delete ticket");
      expect((await screen.findByRole("alert")).textContent).toBe(message);
      expect(confirm).not.toHaveBeenCalled();
      expect(operations.requests).toHaveLength(1);
      view.unmount();
    }
  });

  it("a person who says no is recorded by the server and nothing is alarming; one who leaves sends nothing", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.needsApproval, approval: approval() }), reply({ status: RUN_STATUS.refused, message: "Not approved. Nothing ran." })]);
    const view = render(<Host operations={operations} confirm={async () => ({ allow: false })} />);
    press("Delete ticket");
    await waitFor(() => expect(live()).toBe("Not approved. Nothing ran."));
    expect(operations.requests[1]!.approval).toMatchObject({ allow: false, digest: "d:delete-ticket" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("list-support").textContent).toBe("never");
    view.unmount();

    const left = scripted([reply({ status: RUN_STATUS.needsApproval, approval: approval() })]);
    render(<Host operations={left} confirm={async () => undefined} />);
    press("Delete ticket");
    await waitFor(() => expect(screen.getByRole("button", { name: "Delete ticket" }).getAttribute("aria-disabled")).toBeNull());
    expect(left.requests).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("PARTIAL: shows what was skipped, takes focus, and runs then only once the person has read it", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.partial, message: "Done, except 2 left alone.", result: { id: "T-1" }, affected: 3, skipped: [{ key: "T-4", reason: "Already closed." }, { key: "T-7", reason: "You may not change this one." }] })]);
    render(<Host operations={operations} />);
    const button = screen.getByRole("button", { name: "Close ticket" });
    button.focus();
    press("Close ticket");
    const receipt = await screen.findByRole("region", { name: "Close ticket" });
    expect(receipt.textContent).toContain("Done, except 2 left alone.");
    expect([...receipt.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["Already closed (1): T-4", "You may not change this one (1): T-7"]);
    // The receipt takes focus in an effect after it is drawn, so on a slow machine it can be on screen a moment before it has it.
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector(".sf-app-receipt")));
    // The views read again at once; the move waits for the person.
    expect(screen.getByTestId("list-support").textContent).not.toBe("never");
    expect(where()).toBe("/tickets/T-1");
    press("Continue");
    await waitFor(() => expect(where()).toBe("/closed/T-1"));
    expect(screen.queryByRole("region", { name: "Close ticket" })).toBeNull();
  });

  it("PARTIAL over many rows: groups them by reason with at most ten keys each, never a line per row", async () => {
    const skipped = Array.from({ length: 79 }, (_, i) => ({ key: `T-${i + 1}`, reason: "Already flagged." }));
    render(<Host operations={scripted([reply({ status: RUN_STATUS.partial, message: "Flagged 0 orders.", skipped })])} />);
    press("Close ticket");
    const receipt = await screen.findByRole("region", { name: "Close ticket" });
    expect([...receipt.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["Already flagged (79): T-1, T-2, T-3, T-4, T-5, T-6, T-7, T-8, T-9, T-10, and 69 more"]);
  });

  it("PARTIAL, then the person goes to another page: the receipt goes and then does not run", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.partial, message: "Done, except 1 left alone.", result: { id: "T-1" }, affected: 1, skipped: [{ key: "T-4", reason: "Already closed." }] })]);
    render(<Host operations={operations} />);
    press("Close ticket");
    await screen.findByRole("region", { name: "Close ticket" });
    fireEvent.click(screen.getByRole("button", { name: "Elsewhere" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Close ticket" })).toBeNull());
    expect(where()).toBe("/");
    // `then` would have gone to /closed/T-1; the person chose where to go instead.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(where()).toBe("/");
  });

  it("draws the receipt with the host's own component when it gives one", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.partial, message: "Some.", skipped: [{ key: "T-4", reason: "No." }] })]);
    render(<Host operations={operations} receipt={({ skipped, done }) => <button type="button" onClick={done}>{`Seen ${skipped.length}`}</button>} />);
    press("Close ticket");
    await screen.findByRole("button", { name: "Seen 1" });
    press("Seen 1");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Seen 1" })).toBeNull());
  });

  it("lets nothing on the page write /@run", async () => {
    render(<Host operations={scripted([])} />);
    press("Cheat");
    await act(async () => {});
    expect(screen.getByText("close: idle")).toBeTruthy();
  });

  it("with no operations the run event goes to the host, as any event does", () => {
    const onAction = vi.fn();
    render(<Host onAction={onAction} />);
    press("Delete ticket");
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ name: "run", context: { operation: "delete-ticket", args: { id: "T-1" }, fields: { id: "/@route/id" } } }), "/tickets/[id]");
    expect(document.querySelector(".sf-app-live")).toBeNull();
  });

  it("records the operation and how it ended in a trace, and never an argument's value", async () => {
    const recorder = createRecorder();
    const operations = scripted([reply({ status: RUN_STATUS.done, message: "Closed." })]);
    render(
      <TraceProvider recorder={recorder}>
        <Host operations={operations} />
      </TraceProvider>,
    );
    fireEvent.change(screen.getByLabelText("Resolution"), { target: { value: "marigold-4417" } });
    press("Close ticket");
    await waitFor(() => expect(recorder.get().events.some((event) => event.kind === "service")).toBe(true));
    const events = recorder.get().events;
    const service = events.find((event) => event.kind === "service")!;
    expect(service.detail).toMatchObject({ service: "Operations", method: "run", operation: "close-ticket", outcome: "done" });
    const sent = events.find((event) => event.kind === "event" && event.name === "run")!;
    expect(sent.detail).toMatchObject({ context: { operation: "close-ticket" } });
    // The value typed is in the surface's own data writes, as any input's is; what is recorded of the operation holds none.
    expect(JSON.stringify([service, sent])).not.toContain("marigold");
  });
});

describe("operationRunner, for a surface outside an app", () => {
  it("takes run and nothing else, reports each state, and runs then with the answer laid in", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.done, message: "Closed.", result: { id: "T-9" } })]);
    const states: (RunState | undefined)[] = [];
    const refreshed = vi.fn();
    const said = vi.fn();
    const runner = operationRunner(operations, { digest, onState: (_surface, _component, state) => states.push(state), onRefresh: refreshed, announce: said, route: () => "/desk", newKey: () => "key-1" });
    const pressed = (name: string, context: Record<string, unknown>): SurfaceAction => ({ name, surfaceId: "s", sourceComponentId: "close", timestamp: "", context });
    expect(runner(pressed("save", {}))).toBe(false);
    expect(runner(pressed("run", { operation: 7 }))).toBe(false);
    const then = vi.fn();
    expect(runner(pressed("run", { operation: "close-ticket", args: { id: "T-9" } }), { then })).toBe(true);
    await waitFor(() => expect(then).toHaveBeenCalled());
    expect(operations.requests[0]).toEqual({ operationId: "close-ticket", args: { id: "T-9" }, surfaceId: "s", route: "/desk", idempotencyKey: "key-1" });
    expect(states.map((state) => state?.status)).toEqual(["running", "done"]);
    expect(refreshed).toHaveBeenCalledWith(["support"], expect.any(String));
    expect(said).toHaveBeenCalledWith("Closed.");
    expect(then.mock.calls[0]![0]).toEqual({ "/@run/close": expect.objectContaining({ status: "done", result: { id: "T-9" } }) });
  });

  it("refuses matching it cannot turn into a query, and sends the query it is given", async () => {
    const pressed: SurfaceAction = { name: "run", surfaceId: "s", sourceComponentId: "archive", timestamp: "", context: { operation: "archive", args: {}, matching: "tickets" } };
    const states: (RunState | undefined)[] = [];
    const none = scripted([]);
    operationRunner(none, { onState: (_s, _c, state) => states.push(state) })(pressed);
    await waitFor(() => expect(states.at(-1)?.status).toBe("failed"));
    expect(states.at(-1)!.message).toBe("This page cannot tell the server which rows match, so nothing ran.");
    expect(none.requests).toHaveLength(0);

    const operations = scripted([reply({ status: RUN_STATUS.done })]);
    operationRunner(operations, { matching: (id) => ({ sourceId: "support", query: { baseSql: `SELECT * FROM ${id}` } }) })(pressed);
    await waitFor(() => expect(operations.requests).toHaveLength(1));
    expect(operations.requests[0]).toMatchObject({ matching: { baseSql: "SELECT * FROM tickets" }, matchingSourceId: "support" });
  });

  it("works as a SurfaceView's onAction: the surface runs then itself", async () => {
    const operations = scripted([reply({ status: RUN_STATUS.done, result: { next: "two" } })]);
    const runner = operationRunner(operations);
    const surface = pageSurface(
      page("p", [
        { id: "root", component: "Stack", children: ["go", "step"] },
        { id: "go", component: "Press", label: "Go", action: run({ operation: "close-ticket", then: { "@call": "setValue", args: { path: "/step", value: { "@path": "/@run/go/result/next" } } } }) },
        { id: "step", component: "Words", text: { "@call": "formatString", args: { value: "step ${/step|one}" } } },
      ]),
    );
    render(<SurfaceView surface={surface} catalog={catalog} renderers={renderers} onAction={(pressed, more) => void runner(pressed, more)} />);
    expect(screen.getByText("step one")).toBeTruthy();
    press("Go");
    expect(await screen.findByText("step two")).toBeTruthy();
  });
});
