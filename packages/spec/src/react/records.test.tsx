// @vitest-environment jsdom
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { type AppDocument, type AppDocumentPage, type SurfaceAction, appAgentPrompt, catalogJson, catalogPrompt, extendCatalog, validateApp, validateAppData, validatePage } from "@surfaces-ui/document";
import type { OperationDefinition } from "@surfaces-ui/proto";
import { OperationScope } from "@surfaces-ui/runtime";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog, commonAnalyticsComponents } from "../analytics.js";
import { basicsCatalog } from "../basics.js";
import { appOperationChecks } from "../operations.js";
import { RECORD_COMPONENT_NAMES, appCatalog, recordComponents } from "../records.js";
import { siteCatalog, siteComponents } from "../site.js";
import { AppView, SurfaceView, analyticsRenderers, appRenderers } from "./index.js";
import { RECORD_SQL, recordDesk, recordsApp } from "./records.fixture.js";

afterEach(cleanup);

const app = recordsApp(appCatalog.id);
const ticketPage = (given: AppDocument) => (given.pages[1] as AppDocumentPage).page;

function Host({ desk, start = "/", onAction, catalog = appCatalog, definitions }: { desk: ReturnType<typeof recordDesk>; start?: string; onAction?: (action: SurfaceAction) => void; catalog?: typeof appCatalog; definitions?: OperationDefinition[] }) {
  const [location, setLocation] = useState(start);
  return (
    <ThemeProvider storage={null}>
      <DataSourceProvider dataSource={desk.dataSource}>
        <output data-testid="location">{location}</output>
        <AppView app={catalog === appCatalog ? app : recordsApp(catalog.id)} catalog={catalog} renderers={catalog === appCatalog ? appRenderers : analyticsRenderers} location={location} onNavigate={setLocation} storage={null} operations={desk.operations} operationDefinitions={definitions} onAction={onAction} />
      </DataSourceProvider>
    </ThemeProvider>
  );
}
const where = () => screen.getByTestId("location").textContent;
const subject = () => screen.findByLabelText(/Subject/) as Promise<HTMLInputElement>;
const save = (name = "Save") => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const heading = () => screen.getByRole("heading", { level: 2 }).textContent;
const formStatus = () => document.querySelector(".sf-record .sf-form-actions")!.textContent;

describe("the record components as a set", () => {
  it("appCatalog is the basics and the record components, and nothing from analytics", () => {
    expect(appCatalog.names).toEqual([...basicsCatalog.names, ...RECORD_COMPONENT_NAMES]);
    expect(appCatalog.validateComponent(recordComponents.RecordForm.example)).toEqual([]);
    expect(appCatalog.validateComponent({ id: "m", component: "Metric", sourceId: "s", sql: "SELECT 1", label: "Rows" })[0]!.message).toMatch(/Unknown component "Metric"/);
    for (const name of appCatalog.names) expect(typeof appRenderers[name], name).toBe("function");
  });

  it("a record component means the same under appCatalog and analyticsCatalog: the same props and example", () => {
    const inApp = catalogJson(appCatalog).components as Record<string, unknown>;
    const inAnalytics = catalogJson(analyticsCatalog).components as Record<string, unknown>;
    const strip = (schema: unknown) => JSON.parse(JSON.stringify(schema).replaceAll(appCatalog.id, "ID").replaceAll(analyticsCatalog.id, "ID"));
    for (const name of RECORD_COMPONENT_NAMES) {
      expect(strip(inApp[name]), name).toEqual(strip(inAnalytics[name]));
      expect(analyticsCatalog.components[name]!.events, name).toEqual(appCatalog.components[name]!.events);
      expect(analyticsCatalog.components[name]!.query, name).toEqual(appCatalog.components[name]!.query);
      expect(analyticsCatalog.components[name]!.runs, name).toEqual(appCatalog.components[name]!.runs);
      expect(analyticsCatalog.validateComponent(recordComponents[name].example), name).toEqual([]);
      expect(typeof analyticsRenderers[name], name).toBe("function");
    }
    // The basics still mean the same under the app catalog.
    const inBasics = catalogJson(basicsCatalog).components as Record<string, unknown>;
    for (const name of basicsCatalog.names) expect(JSON.parse(JSON.stringify(inApp[name]).replaceAll(appCatalog.id, basicsCatalog.id)), name).toEqual(inBasics[name]);
  });

  it("is not in the site catalog, which takes it in one line", () => {
    expect(siteCatalog.names).not.toContain("RecordForm");
    const both = extendCatalog(appCatalog, { id: "urn:test:site-with-records", title: "Site", description: "A site with record forms.", components: siteComponents });
    expect(both.names).toContain("RecordForm");
    expect(both.names).toContain("Hero");
  });

  it("the trimmed analytics prompt lists it by one line, and the app prompt writes it out", () => {
    expect(commonAnalyticsComponents as readonly string[]).not.toContain("RecordForm");
    const trimmed = catalogPrompt(analyticsCatalog, { components: commonAnalyticsComponents });
    expect(trimmed.split("\n").filter((line) => line.includes("RecordForm")).length).toBe(1);
    expect(catalogPrompt(appCatalog)).toContain("save.operation");
    expect(appAgentPrompt(appCatalog)).toContain("/@record/page");
    expect(appAgentPrompt(siteCatalog)).not.toContain("/@record");
  });
});

describe("what validatePage and validateApp say about records", () => {
  const check = (change: (app: AppDocument) => void, definitions?: OperationDefinition[]) => {
    const changed = structuredClone(app);
    change(changed);
    return validateApp(changed, appCatalog, definitions ? appOperationChecks(definitions) : {}).map((issue) => `${issue.path} ${issue.message}`);
  };

  it("passes the sample desk under both catalogs, with and without the server's definitions", async () => {
    const { operations } = await recordDesk().operations.listOperations({});
    expect(check(() => {})).toEqual([]);
    expect(check(() => {}, operations)).toEqual([]);
    expect(validateApp(recordsApp(analyticsCatalog.id), analyticsCatalog, appOperationChecks(operations))).toEqual([]);
  });

  it("holds a form's save to what a run is: listed, written out, followed by navigate or setValue", () => {
    expect(check((given) => void (ticketPage(given).components[3]!.save = { operation: "merge-tickets" }))[0]).toMatch(/^\/pages\/1\/page\/ticket\/save\/operation "merge-tickets" is not in the app's `operations`/);
    expect(check((given) => void (given.operations = ["add-ticket"])).some((line) => line.includes('"update-ticket" is not in the app\'s `operations` (add-ticket)'))).toBe(true);
    expect(validatePage({ ...ticketPage(app), components: [{ ...ticketPage(app).components[3]!, id: "root", save: { operation: "update-ticket", then: { "@call": "openUrl", args: { url: "https://example.com" } } } }] }, appCatalog)[0]!.message).toMatch(/`then` is one `navigate` or `setValue` call/);
    // An operation only a form runs counts as run: nothing says to remove it.
    expect(check(() => {}).filter((line) => line.includes("No page runs"))).toEqual([]);
  });

  it("refuses a record that is not a source, a read-only query and a key", () => {
    const page = ticketPage(app);
    const issues = (record: unknown) => validatePage({ ...page, record: record as never }, appCatalog).map((issue) => `${issue.path} ${issue.message}`);
    expect(issues({ sourceId: "memory", sql: RECORD_SQL, key: { column: "id", value: { "@path": "/@route/id" } } })).toEqual([]);
    expect(issues({ sourceId: "memory", sql: "DELETE FROM tickets", key: { column: "id", value: 1 } })[0]).toMatch(/^\/record\/sql `sql` is one read-only SELECT/);
    expect(issues({ sourceId: "memory", sql: { "@path": "/sql" }, key: { column: "id" }, table: "tickets" })).toEqual([
      "/record/table A record takes no `table`: it is `sourceId`, `sql` and `key`.",
      "/record/sql `sql` is one read-only SELECT, written out. The record's key goes in `key`, never in the SQL.",
      '/record/key/value `value` is the key to read: text, a number, or a binding (`{ "@path": "/@route/id" }`).',
    ]);
    expect(issues("tickets")[0]).toMatch(/^\/record `record` is/);
  });

  it("refuses a binding to a record nothing reads, a write to /@record, and data that holds it", () => {
    const page = ticketPage(app);
    const { record: _none, ...bare } = page;
    // A template reads the record too.
    expect(validatePage(bare, appCatalog).map((issue) => issue.path)).toEqual(["/heading/text", "/who/text", "/who/text"]);
    const bound = { ...bare, components: [...bare.components.filter((c) => c.id !== "heading" && c.id !== "who"), { id: "heading", component: "Text", text: { "@path": "/@record/page/subject" } }, { id: "who", component: "Text", text: { "@path": "/@record/nobody/subject" } }] };
    expect(validatePage(bound, appCatalog).map((issue) => `${issue.path} ${issue.message}`)).toEqual([
      "/heading/text This page reads no record: give the page `record: { sourceId, sql, key }` to have one at `/@record/page`.",
      "/who/text `/@record/nobody` is no record of this page. A page's own is `/@record/page`; a component that reads one lays it at `/@record/<its id>`.",
    ]);
    const writes = { ...page, data: { "@record": { page: {} } }, components: [...page.components, { id: "b", component: "Button", child: "heading", action: { functionCall: { "@call": "setValue", args: { path: "/@record/page/subject", value: "x" } } } }] };
    expect(validatePage(writes, appCatalog).map((issue) => issue.message)).toEqual([
      "A page's data cannot hold `@record`: the shell lays the record there when it has read it, and it is never kept.",
      "`/@record` is read-only: it is the record as it was read. What a person changes is a draft, and saving runs an operation.",
    ]);
    // The key's binding is a route value like any other.
    expect(check((given) => void (ticketPage(given).record = { ...ticketPage(given).record!, key: { column: "id", value: { "@path": "/@route/ticket" } } }))).toEqual(['/pages/1/page/record/key/value "/tickets/[id]" takes no value "ticket"; it takes id.']);
  });

  it("checks a record's columns against the data: the key, the fields, the version and what the page binds to", async () => {
    const desk = recordDesk();
    expect((await validateAppData(app, appCatalog, desk.dataSource)).problems).toEqual([]);
    const wrong = structuredClone(app);
    const page = ticketPage(wrong);
    page.record = { ...page.record!, key: { column: "ticket_id", value: { "@path": "/@route/id" } } };
    page.components[1]!.text = { "@path": "/@record/page/title" };
    Object.assign(page.components[3]!, { fields: ["subject", "owner"], version: "revision" });
    const report = await validateAppData(wrong, appCatalog, desk.dataSource);
    expect(report.problems.map((problem) => `${problem.path} ${problem.message.split(".")[0]}`)).toEqual([
      '/pages/1/page/record/key/column "ticket_id" is not a column of this component\'s query',
      '/pages/1/page/heading/text "title" is not a column of this component\'s query',
      '/pages/1/page/ticket/fields/1 "owner" is not a column of this component\'s query',
      '/pages/1/page/ticket/version "revision" is not a column of this component\'s query',
    ]);
  });
});

describe("a record page, run against a memory backend with no server", () => {
  it("reads the record once for the page, shows it, and saves a change through the operation", async () => {
    const desk = recordDesk();
    render(<Host desk={desk} start="/tickets/T-1" />);
    const box = await subject();
    await waitFor(() => expect(heading()).toBe("T-1: Printer offline"));
    expect(box.value).toBe("Printer offline");
    expect(screen.getByText("Assigned to Ana, version 3.")).toBeTruthy();
    // The key and a column the operation does not take are shown to read.
    expect(screen.getByText("2026-12-01")).toBeTruthy();
    fireEvent.change(box, { target: { value: "Printer on fire" } });
    await save();
    await waitFor(() => expect(desk.tickets()[0]).toMatchObject({ subject: "Printer on fire", version: 4, assignee: "Ana", status: "open" }));
    // The page's record and the form's both read again: the heading and the version are the saved ones.
    await waitFor(() => expect(heading()).toBe("T-1: Printer on fire"));
    await waitFor(() => expect(screen.getByText("Assigned to Ana, version 4.")).toBeTruthy());
    expect(formStatus()).toContain("Saved T-1.");
    expect(document.querySelector(".sf-app-live")!.textContent!.trim()).toBe("Saved T-1.");
    // The shell says it, so the form's own live region stays quiet: it is said once.
    expect(document.querySelector(".sf-record [role='status']")!.textContent).toBe("");
    // A second save goes with the new version, so it is not stale.
    fireEvent.change(await subject(), { target: { value: "Printer fixed" } });
    await save();
    await waitFor(() => expect(desk.tickets()[0]).toMatchObject({ subject: "Printer fixed", version: 5 }));
    expect((await desk.operations.listRuns({})).runs).toHaveLength(2);
  });

  it("creates a new record and moves to its page", async () => {
    const desk = recordDesk();
    render(<Host desk={desk} start="/new" />);
    fireEvent.change(await subject(), { target: { value: "Coffee machine" } });
    await save("Add ticket");
    await waitFor(() => expect(where()).toBe("/tickets/T-4"));
    await waitFor(() => expect(heading()).toBe("T-4: Coffee machine"));
    expect(desk.tickets()[3]).toMatchObject({ id: "T-4", subject: "Coffee machine", status: "open" });
    // Leaving after the save asked nothing: the draft was what was saved.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("refuses a stale save, keeps the draft, and saves once the record is read again", async () => {
    const desk = recordDesk();
    render(<Host desk={desk} start="/tickets/T-1" />);
    const box = await subject();
    fireEvent.change(box, { target: { value: "Mine" } });
    desk.touch("T-1", "Cy");
    await save();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Someone else changed this ticket since you read it/);
    expect(desk.tickets()[0]).toMatchObject({ subject: "Printer offline", assignee: "Cy", version: 4 });
    expect(box.value).toBe("Mine");
    await act(async () => void fireEvent.click(within(alert).getByRole("button", { name: "Read it again" })));
    // The other person's change is shown, the draft is kept, and the changed field says what is saved now.
    await waitFor(() => expect((screen.getByLabelText(/Assignee/) as HTMLInputElement).value).toBe("Cy"));
    expect((screen.getByLabelText(/Subject/) as HTMLInputElement).value).toBe("Mine");
    expect(screen.getByText(/Saved now: Printer offline\./)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    await save();
    await waitFor(() => expect(desk.tickets()[0]).toMatchObject({ subject: "Mine", assignee: "Cy", version: 5 }));
  });

  it("says what the server refused beside the field, and what the shared check refuses before anything is sent", async () => {
    const desk = recordDesk();
    render(<Host desk={desk} start="/tickets/T-1" />);
    const box = await subject();
    fireEvent.change(box, { target: { value: "vpn drops at noon" } });
    await save();
    const said = await screen.findByText("Another ticket already has this subject.");
    expect(said.getAttribute("role")).toBe("alert");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(box.getAttribute("aria-describedby")).toContain(said.id);
    expect(document.activeElement).toBe(box);
    expect(desk.tickets()[0]!.subject).toBe("Printer offline");
    // Several at once: the list above the fields takes focus, and nothing is sent.
    const before = (await desk.operations.listRuns({})).runs.length;
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.click(screen.getByRole("radio", { name: "closed" }));
    await save();
    const summary = screen.getByRole("group", { name: "There are 2 problems" });
    expect(document.activeElement).toBe(summary);
    expect(within(summary).getAllByRole("link").map((link) => link.textContent)).toEqual(["Subject: Subject is required.", "Resolution: Resolution is required."]);
    expect((await desk.operations.listRuns({})).runs.length).toBe(before);
    expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBeNull();
  });

  it("marks Save unavailable and says it is saving while the operation is out, and a second press sends nothing", async () => {
    const desk = recordDesk();
    // The backend holds its answer until the test lets it go, so "while it is out" does not depend on a clock.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    const run = desk.operations.run;
    desk.operations.run = async (request, call) => (await held, run(request, call));
    render(<Host desk={desk} start="/tickets/T-1" />);
    fireEvent.change(await subject(), { target: { value: "Slow" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const button = await screen.findByRole("button", { name: "Saving…" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect((button as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button);
    await act(async () => answer());
    await waitFor(() => expect(desk.tickets()[0]!.subject).toBe("Slow"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeTruthy());
    expect((await desk.operations.listRuns({})).runs).toHaveLength(1);
  });

  it("opens to read, with the record laid where the heading reads it", async () => {
    render(<Host desk={recordDesk()} start="/tickets/T-1/view" />);
    await screen.findByRole("button", { name: "Edit" });
    await waitFor(() => expect(heading()).toBe("T-1: Printer offline"));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("group", { name: "Ticket" }).textContent).toContain("StatusopenAssigneeAna");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(await subject(), { target: { value: "Read then edited" } });
    await save();
    await screen.findByRole("button", { name: "Edit" });
    await waitFor(() => expect(heading()).toBe("T-1: Read then edited"));
  });

  it("says a record is not found, in place of the page and in place of a form, with a way back", async () => {
    const view = render(<Host desk={recordDesk()} start="/tickets/T-404" />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("There is no record at /tickets/T-404.");
    fireEvent.click(within(alert).getByRole("link", { name: "Go to the start" }));
    expect(where()).toBe("/");
    view.unmount();
    render(<Host desk={recordDesk()} start="/tickets/T-404/view" />);
    const inPlace = await screen.findByRole("alert");
    expect(inPlace.textContent).toContain("This Ticket was not found.");
    fireEvent.click(within(inPlace).getByRole("link", { name: "Go back" }));
    expect(where()).toBe("/");
  });

  it("asks before leaving with unsaved changes: Stay keeps the page and the draft, Leave goes", async () => {
    render(<Host desk={recordDesk()} start="/tickets/T-1" />);
    const box = await subject();
    // With nothing changed, a link just goes.
    fireEvent.change(box, { target: { value: "Half typed" } });
    fireEvent.click(screen.getByRole("link", { name: "All tickets" }));
    const dialog = await screen.findByRole("alertdialog").catch(() => screen.findByRole("dialog"));
    expect(dialog.textContent).toContain("Leave without saving?");
    expect(dialog.textContent).toContain("Your changes to Ticket have not been saved.");
    expect(where()).toBe("/tickets/T-1");
    await act(async () => void fireEvent.click(within(dialog).getByRole("button", { name: "Stay" })));
    expect(where()).toBe("/tickets/T-1");
    expect((screen.getByLabelText(/Subject/) as HTMLInputElement).value).toBe("Half typed");
    // The navigation asks too.
    fireEvent.click(screen.getByRole("link", { name: "All tickets" }));
    const again = await screen.findByRole("alertdialog").catch(() => screen.findByRole("dialog"));
    await act(async () => void fireEvent.click(within(again).getByRole("button", { name: "Leave" })));
    await waitFor(() => expect(where()).toBe("/"));
    // Set back to what the record holds, there is nothing to lose and nothing is asked.
    fireEvent.click(screen.getByRole("link", { name: "T-2 VPN drops at noon" }));
    const second = await subject();
    fireEvent.change(second, { target: { value: "x" } });
    fireEvent.change(second, { target: { value: "VPN drops at noon" } });
    fireEvent.click(screen.getByRole("link", { name: "All tickets" }));
    await waitFor(() => expect(where()).toBe("/"));
    expect(screen.queryByText("Leave without saving?")).toBeNull();
  });

  it("asks the browser to ask before the tab closes, only while there are unsaved changes", async () => {
    render(<Host desk={recordDesk()} start="/tickets/T-1" />);
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const box = await subject();
    expect(unload()).toBe(false);
    fireEvent.change(box, { target: { value: "Half typed" } });
    await waitFor(() => expect(unload()).toBe(true));
    fireEvent.change(box, { target: { value: "Printer offline" } });
    await waitFor(() => expect(unload()).toBe(false));
  });

  it("means the same under the analytics catalog", async () => {
    const desk = recordDesk();
    render(<Host desk={desk} start="/tickets/T-2" catalog={analyticsCatalog as unknown as typeof appCatalog} />);
    fireEvent.change(await subject(), { target: { value: "VPN fixed" } });
    await save();
    await waitFor(() => expect(desk.tickets()[1]).toMatchObject({ subject: "VPN fixed", version: 2 }));
  });

  it("has the form's fields in a server render when the host hands over the definitions", async () => {
    const desk = recordDesk();
    const { operations } = await desk.operations.listOperations({});
    const html = renderToString(<Host desk={desk} start="/new" definitions={operations} />);
    expect(html).toMatch(/<form[^>]*aria-label="New ticket"/);
    expect(html).toMatch(/<label[^>]*>Subject/);
    expect(html).toMatch(/<label[^>]*>Assignee/);
    expect(html).toContain("Add ticket");
  });
});

describe("the loaded record never leaves the view", () => {
  it("is drawn, and is not in onDataChange, in an action's data model, or in a draft that was not changed", async () => {
    const desk = recordDesk({ tickets: [{ id: "T-1", subject: "SECRET-SUBJECT", status: "open", assignee: "SECRET-ASSIGNEE", resolution: "", opened: "2026-12-01", version: 3 }] });
    const { operations } = await desk.operations.listOperations({});
    const onDataChange = vi.fn();
    const onAction = vi.fn();
    const surface = {
      surfaceId: "ticket",
      catalogId: appCatalog.id,
      // An agent that asked for the whole data model with every event still gets no record.
      sendDataModel: true,
      data: { note: "" },
      components: Object.fromEntries(
        [
          { id: "root", component: "Column", children: ["heading", "ticket", "note", "tell", "tell-label"] },
          { id: "heading", component: "Text", variant: "h1", text: { "@path": "/@record/ticket/subject" } },
          { id: "ticket", component: "RecordForm", label: "Ticket", sourceId: "memory", sql: RECORD_SQL, recordKey: { column: "id", value: "T-1" }, save: { operation: "update-ticket" }, version: "version" },
          { id: "note", component: "TextField", label: "Note", value: { "@path": "/note" } },
          { id: "tell", component: "Button", child: "tell-label", action: { event: { name: "tell", context: { note: { "@path": "/note" } } } } },
          { id: "tell-label", component: "Text", text: "Tell the agent" },
        ].map((component) => [component.id, component]),
      ),
    };
    render(
      <DataSourceProvider dataSource={desk.dataSource}>
        <OperationScope refreshed={{}} definitions={operations}>
          <SurfaceView surface={surface} catalog={appCatalog} renderers={appRenderers} records={{ page: { secret: "SECRET-PAGE" } }} onDataChange={onDataChange} onAction={onAction} />
        </OperationScope>
      </DataSourceProvider>,
    );
    // The record is on screen, in the form and in the heading bound to it.
    await waitFor(() => expect(heading()).toBe("SECRET-SUBJECT"));
    expect((screen.getByLabelText(/Assignee/) as HTMLInputElement).value).toBe("SECRET-ASSIGNEE");
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "hello" } });
    fireEvent.change(screen.getByLabelText(/Assignee/), { target: { value: "Dee" } });
    fireEvent.click(screen.getByRole("button", { name: "Tell the agent" }));
    await waitFor(() => expect(onAction).toHaveBeenCalled());
    const reported = JSON.stringify(onDataChange.mock.calls);
    const sent = JSON.stringify(onAction.mock.calls);
    // What was typed is state, and is there; what was read is nowhere.
    expect(reported).toContain("hello");
    expect(reported).toContain('"draft":{"ticket":{"assignee":"Dee"}}');
    expect(sent).toContain('"dataModel"');
    for (const text of [reported, sent]) {
      expect(text).not.toContain("SECRET");
      expect(text).not.toContain("@record");
    }
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "tell", context: { note: "hello" }, dataModel: { note: "hello", draft: { ticket: { assignee: "Dee" } } } });
  });
});
