import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { type AppDocument, type AppOperation, type PageDocument, type ResolveContext, appAgentPrompt, operationExample, parseApp, validateApp } from "./index.js";
import { A2UI_VERSION, action, childList, dataBinding, defineCatalog, dynamicString, resolve, standardFunctions } from "./index.js";

// A team's own catalog: a button, a text box and a list that reads rows with SQL.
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

const run = (args: Record<string, unknown>) => ({ functionCall: { "@call": "run", args } });
const page = (id: string, components: PageDocument["components"], more: Partial<PageDocument> = {}): PageDocument => ({ id, title: id, catalogId: catalog.id, a2ui: A2UI_VERSION, components, ...more });
/** An app with one button, whose action is given. */
const appWith = (pressed: unknown, more: Partial<AppDocument> = {}, pageMore: Partial<PageDocument> = {}): AppDocument => ({
  id: "desk",
  title: "Desk",
  catalogId: catalog.id,
  operations: ["close-ticket"],
  pages: [
    {
      route: "/",
      page: page(
        "home",
        [
          { id: "root", component: "Stack", children: ["note", "tickets", "close"] },
          { id: "note", component: "Entry", label: "Resolution", value: { "@path": "/draft/resolution" } },
          { id: "tickets", component: "List", sourceId: "support", sql: "SELECT * FROM tickets" },
          { id: "close", component: "Press", label: "Close", action: pressed },
        ],
        pageMore,
      ),
    },
    { route: "/done", page: page("done", [{ id: "root", component: "Words", text: "Done" }]) },
  ],
  ...more,
});
const good = run({ operation: "close-ticket", args: { id: "T-1", resolution: { "@path": "/draft/resolution" } }, then: { "@call": "navigate", args: { to: "/done" } } });
const messages = (app: AppDocument, options?: Parameters<typeof validateApp>[2]) => validateApp(app, catalog, options).map((issue) => issue.message);

describe("the run function", () => {
  const functions = Object.fromEntries(Object.entries(standardFunctions).map(([name, fn]) => [name, fn.implementation]));
  const context = (act?: { write: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn> }): ResolveContext => ({ data: { draft: { resolution: "Fixed" }, row: { id: "T-9" } }, scope: "/row", functions, ...(act ? { act: act as unknown as NonNullable<ResolveContext["act"]> } : {}) });

  it("is an action, and sends one event with its arguments resolved and where each was read from", () => {
    expect(standardFunctions.run!.action).toBe(true);
    const act = { write: vi.fn(), send: vi.fn() };
    const then = { "@call": "navigate", args: { to: "/done" } };
    resolve(run({ operation: "close-ticket", args: { id: { "@path": "id" }, resolution: { "@path": "/draft/resolution" }, urgent: true }, matching: "tickets", then }).functionCall, context(act));
    expect(act.send).toHaveBeenCalledTimes(1);
    expect(act.send).toHaveBeenCalledWith("run", { operation: "close-ticket", args: { id: "T-9", resolution: "Fixed", urgent: true }, matching: "tickets", fields: { id: "/row/id", resolution: "/draft/resolution" } }, then);
    // Nothing else happened: no write, and what follows was handed over unrun.
    expect(act.write).not.toHaveBeenCalled();
  });

  it("leaves out an argument bound to a value that is not there, so the request is still JSON and the server can say it is required", () => {
    const act = { write: vi.fn(), send: vi.fn() };
    resolve(run({ operation: "close-ticket", args: { id: { "@path": "/app/orderId" }, resolution: { "@path": "/draft/resolution" }, tags: [{ "@path": "/nothing" }] } }).functionCall, context(act));
    const sent = act.send.mock.calls[0]![1] as { args: Record<string, unknown>; fields: Record<string, string> };
    expect(Object.keys(sent.args)).toEqual(["resolution", "tags"]);
    expect(sent.args.tags).toEqual([null]);
    // Where it would have been read from is still kept, so the server's "required" lands at that input.
    expect(sent.fields.id).toBe("/app/orderId");
    expect(() => JSON.parse(JSON.stringify(sent.args))).not.toThrow();
  });

  it("does nothing where a page is drawn: with nothing an action may do, no event is sent", () => {
    expect(() => resolve(good.functionCall, context())).not.toThrow();
  });

  it("lets no call inside its arguments act, and passes on only a navigate or setValue to follow", () => {
    const act = { write: vi.fn(), send: vi.fn() };
    resolve(run({ operation: "close-ticket", args: { id: { "@call": "setValue", args: { path: "/x", value: 1 } } }, then: { "@call": "openUrl", args: { url: "https://example.com" } } }).functionCall, context(act));
    expect(act.write).not.toHaveBeenCalled();
    expect(act.send).toHaveBeenCalledWith("run", { operation: "close-ticket", args: { id: undefined } }, undefined);
    act.send.mockClear();
    resolve(run({ operation: { "@path": "/draft/resolution" } }).functionCall, context(act));
    resolve(run({ operation: "" }).functionCall, context(act));
    expect(act.send).toHaveBeenCalledTimes(1); // A bound id resolves to text here; validateApp is what refuses it.
  });
});

describe("validateApp and run, from the document alone", () => {
  it("passes an app whose run names a listed operation and is followed by a navigate", () => {
    expect(messages(appWith(good))).toEqual([]);
    expect("app" in parseApp(JSON.parse(JSON.stringify(appWith(good))))).toBe(true);
  });

  it("refuses an operation that is not written out", () => {
    expect(messages(appWith(run({ operation: { "@path": "/app/op" } }), { operations: [] }))).toContain("`operation` is the operation's id written out, never a binding, so it can be checked before the page is drawn.");
  });

  it("refuses an operation the app does not list", () => {
    expect(messages(appWith(run({ operation: "delete-ticket" })))).toContain('"delete-ticket" is not in the app\'s `operations` (close-ticket). Use one that is listed; never invent an operation.');
  });

  it("reports a listed operation that no page runs", () => {
    expect(validateApp(appWith(good, { operations: ["close-ticket", "reopen-ticket"] }), catalog)).toEqual([{ path: "/operations/1", message: 'No page runs "reopen-ticket". Remove it from `operations`.' }]);
  });

  it("refuses a then that is not a navigate or a setValue", () => {
    const text = "`then` is one `navigate` or `setValue` call, run once the operation is done.";
    expect(messages(appWith(run({ operation: "close-ticket", then: { "@call": "openUrl", args: { url: "https://example.com" } } })))).toContain(text);
    expect(messages(appWith(run({ operation: "close-ticket", then: "/done" })))).toContain(text);
    expect(messages(appWith(run({ operation: "close-ticket", then: { "@call": "run", args: { operation: "close-ticket" } } })))).toContain(text);
  });

  it("refuses a then that navigates where validateApp would refuse a navigate anywhere", () => {
    expect(messages(appWith(run({ operation: "close-ticket", then: { "@call": "navigate", args: { to: "/gone" } } })))).toContain('"/gone" is not a route of this app. Routes: /, /done.');
  });

  it("refuses matching that names no data component of the page", () => {
    const text = "`matching` is the id of a data component on this page (one with `sql`): the operation applies to the rows its query matches.";
    expect(messages(appWith(run({ operation: "close-ticket", matching: "nothing" })))).toContain(text);
    expect(messages(appWith(run({ operation: "close-ticket", matching: "note" })))).toContain(text);
    expect(messages(appWith(run({ operation: "close-ticket", matching: "tickets" })))).toEqual([]);
  });

  it("refuses a setValue to /@run, alone or after a run, and a page whose data holds @run", () => {
    const text = "`/@run` is read-only: it says how an operation went, and only running one changes it.";
    expect(messages(appWith({ functionCall: { "@call": "setValue", args: { path: "/@run/close", value: { status: "done" } } } }, { operations: [] }))).toContain(text);
    expect(messages(appWith(run({ operation: "close-ticket", then: { "@call": "setValue", args: { path: "/@run/close/status", value: "done" } } })))).toContain(text);
    expect(messages(appWith(good, {}, { data: { "@run": { close: { status: "done" } } } }))).toContain("A page's data cannot hold `@run`: the shell fills it in with how each operation went.");
  });

  it("refuses an operations list that is not ids", () => {
    expect("problems" in parseApp({ ...appWith(good), operations: ["DROP TABLE tickets"] })).toBe(true);
  });
});

const served: AppOperation[] = [
  { id: "close-ticket", title: "Close ticket", description: "Closes a ticket with what fixed it", args: [{ name: "id", label: "Ticket", required: true }, { name: "resolution", label: "Resolution", required: true }, { name: "urgent" }] },
  { id: "archive-tickets", title: "Archive tickets", args: [], takesMatching: true },
];

describe("validateApp and run, with the server's operations", () => {
  it("passes what the server can run", () => {
    expect(messages(appWith(good), { operations: served })).toEqual([]);
    expect(messages(appWith(run({ operation: "archive-tickets", matching: "tickets" }), { operations: ["archive-tickets"] }), { operations: served })).toEqual([]);
  });

  it("refuses an operation the server does not have, and lists the ones it has", () => {
    expect(validateApp(appWith(run({ operation: "reopen-ticket" }), { operations: ["reopen-ticket"] }), catalog, { operations: served })).toContainEqual({ path: "/operations/0", message: 'The server has no operation "reopen-ticket". It has: close-ticket, archive-tickets.' });
  });

  it("refuses a required argument left out", () => {
    expect(messages(appWith(run({ operation: "close-ticket", args: { id: "T-1" } })), { operations: served })).toEqual(['"close-ticket" needs `resolution` (Resolution).']);
  });

  it("refuses an argument the operation does not take", () => {
    expect(messages(appWith(run({ operation: "close-ticket", args: { id: "T-1", resolution: "Fixed", table: "tickets" } })), { operations: served })).toEqual(['"close-ticket" takes no `table`; it takes id, resolution, urgent.']);
  });

  it("checks what is written out against its field, and leaves a binding for the server", () => {
    const checkArgs = vi.fn((_operation: AppOperation, literals: Record<string, unknown>) => (literals.urgent !== undefined && typeof literals.urgent !== "boolean" ? [{ field: "urgent", message: "Urgent must be yes or no." }, { field: "resolution", message: "Resolution is required." }] : []));
    const app = appWith(run({ operation: "close-ticket", args: { id: "T-1", resolution: { "@path": "/draft/resolution" }, urgent: "very" } }));
    expect(validateApp(app, catalog, { operations: served, checkArgs })).toEqual([{ path: "/pages/0/page/close/action/functionCall/args/args/urgent", message: "Urgent must be yes or no." }]);
    // Only what is written out is handed over: the binding is checked when it runs.
    expect(checkArgs).toHaveBeenCalledWith(served[0], { id: "T-1", urgent: "very" });
  });

  it("refuses matching on an operation that does not take it", () => {
    expect(messages(appWith(run({ operation: "close-ticket", args: { id: "T-1", resolution: "Fixed" }, matching: "tickets" })), { operations: served })).toEqual(['"close-ticket" does not take matching rows: give it the record\'s key as an argument.']);
  });
});

describe("appAgentPrompt and operations", () => {
  it("says an app only reads when it is given no operations, as before", () => {
    const prompt = appAgentPrompt(catalog);
    expect(prompt).toContain("- An app only reads data.");
    expect(prompt).not.toContain("## Changing data");
  });

  it("lists each operation with its arguments under one rule: use only these", () => {
    const prompt = appAgentPrompt(catalog, { operations: served });
    expect(prompt).not.toContain("An app only reads data.");
    expect(prompt).toContain("## Changing data");
    expect(prompt).toContain("- Use only the operations below. Never invent an operation, and never write SQL that changes data: every `sql` stays a read-only SELECT.");
    expect(prompt).toContain("  - `close-ticket` (Close ticket): Closes a ticket with what fixed it. Arguments: `id` (Ticket, required), `resolution` (Resolution, required), `urgent`.");
    expect(prompt).toContain("  - `archive-tickets` (Archive tickets): No arguments. Takes `matching`.");
    // The worked example is for catalogs that have its components; this one has other names.
    expect(prompt).not.toContain("### An app that runs an operation");
    expect(appAgentPrompt(catalog, { operations: [] })).toContain("This server defines no operations, so this app can change nothing");
  });

  it("says what each argument takes, whether the server sent FieldType's number or its JSON name", () => {
    const update: AppOperation = {
      id: "update-order",
      args: [
        { name: "order_id", label: "Order", type: 3, required: true, min: 1 },
        { name: "status", label: "Status", type: "FIELD_TYPE_CHOICE", required: true, options: ["completed", "returned", "cancelled"] },
        { name: "note", type: "text", maxLength: 500 },
        { name: "score", type: 2, min: 0, max: 10 },
        { name: "due", type: "FIELD_TYPE_DATE" },
        { name: "plain", type: "FIELD_TYPE_UNSPECIFIED" },
      ],
    };
    const prompt = appAgentPrompt(catalog, { operations: [update] });
    expect(prompt).toContain(
      "  - `update-order`: Arguments: `order_id` (Order, required, a whole number, at least 1), `status` (Status, required, one of `completed`, `returned`, `cancelled`), `note` (at most 500 characters), `score` (a number, from 0 to 10), `due` (a date, YYYY-MM-DD), `plain`.",
    );
    expect(prompt).toContain("let the person pick from exactly them");
    expect(prompt).toContain("Text put around a field");
    expect(prompt).toContain("declare state they type into as a `string`");
  });

  it("builds an example that runs the operation with each required argument bound to a field", () => {
    const example = operationExample("urn:any", served[0]!);
    expect(example.operations).toEqual(["close-ticket"]);
    const button = (example.pages[0] as { page: PageDocument }).page.components.find((component) => component.id === "go")!;
    expect(button.requires).toEqual(["field-id", "field-resolution"]);
    expect((button.action as { functionCall: { args: { args: unknown } } }).functionCall.args.args).toEqual({ id: { "@path": "/draft/id" }, resolution: { "@path": "/draft/resolution" } });
  });
});
