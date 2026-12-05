// @vitest-environment jsdom
import { A2UI_VERSION, type AppDocument, type SurfaceAction, action, childList, dataBinding, defineCatalog, dynamicString } from "@surfaces-ui/document";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppView, type AppViewProps, type ComponentRenderer, OperationScope, type ReadRecord, type RenderProps, type RunOperations, type RunResponse, SurfaceView, useOperationDefinition, useRecordSlot, useRunState, useUnsavedChanges } from "./index.js";

afterEach(cleanup);

// A team's own catalog and plain HTML renderers: nothing here is from @surfaces-ui/components or @surfaces-ui/data.
const catalog = defineCatalog({
  id: "urn:test:records:v1",
  title: "Own",
  description: "A made-up catalog.",
  components: {
    Stack: { description: "A column.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["a"] } },
    Words: { description: "Text.", props: { text: dynamicString }, example: { id: "a", component: "Words", text: "Hello" } },
    Entry: { description: "A text box.", props: { label: z.string(), value: dataBinding }, example: { id: "e", component: "Entry", label: "Name", value: { "@path": "/name" } } },
    Press: { description: "A button.", props: { label: z.string(), action }, events: { press: { description: "When pressed." } }, example: { id: "p", component: "Press", label: "Go", action: { event: { name: "go" } } } },
    Editor: { description: "Edits one record's subject.", props: { store: z.looseObject({ operation: z.string() }) }, runs: ["store"], example: { id: "e", component: "Editor", store: { operation: "save" } } },
  },
});

/** A team's own record editor, in plain HTML: it reads its fields from the operation, keeps a draft and saves through `run`. */
function Editor({ component, dispatch, setData, getData }: RenderProps) {
  const store = component.store as { operation: string; then?: unknown };
  const { definition, status } = useOperationDefinition<{ title: string; refreshes: readonly string[]; args: { name: string; label: string }[] }>(store.operation);
  const { state } = useRunState(component.id);
  const draftAt = `/draft/${component.id}`;
  const draft = (getData(draftAt) ?? {}) as Record<string, string>;
  const [row] = useState({ subject: "ROW-SECRET" });
  useRecordSlot(component.id, row);
  useUnsavedChanges(component.id, Object.keys(draft).length > 0, "Ticket");
  if (!definition) return <p>{`definition: ${status}`}</p>;
  return (
    <form onSubmit={(event) => (event.preventDefault(), dispatch({ functionCall: { "@call": "run", args: { operation: store.operation, args: { ...row, ...draft }, ...(store.then ? { then: store.then } : {}) } } }))}>
      {definition.args.map((field) => (
        <label key={field.name}>
          {field.label}
          <input value={draft[field.name] ?? row.subject} onChange={(event) => setData(draftAt, event.target.value === row.subject ? {} : { [field.name]: event.target.value })} />
        </label>
      ))}
      <button type="submit">{state?.status === "running" ? "Saving" : "Save"}</button>
      <output>{state?.status ?? ""}</output>
    </form>
  );
}

const renderers: Record<string, ComponentRenderer> = {
  Stack: ({ component, children }) => <div>{children(component.children)}</div>,
  Words: ({ props }) => <p data-testid="words">{String(props.text ?? "")}</p>,
  Entry: ({ props, component, setData }) => (
    <label>
      {String(props.label)}
      <input value={String(props.value ?? "")} onChange={(event) => setData(component.value, event.target.value)} />
    </label>
  ),
  Press: ({ props, component, dispatch }) => (
    <button type="button" onClick={() => dispatch(component.action)}>
      {String(props.label)}
    </button>
  ),
  Editor: (args) => <Editor {...args} />,
};

const definitions = [{ id: "save", title: "Save", refreshes: ["desk"], args: [{ name: "subject", label: "Subject" }] }];
const done = (more: Partial<RunResponse> = {}): RunResponse => ({ status: 1, errors: [], message: "Saved.", affected: 1, skipped: [], runId: "r", ...more });
const backend = (reply: () => RunResponse = done) => {
  const run = vi.fn(async () => reply());
  const operations: RunOperations = { run, getOperation: async ({ id }) => ({ operation: definitions.find((definition) => definition.id === id) }) };
  return { operations, run };
};

const app: AppDocument = {
  id: "desk",
  title: "Desk",
  catalogId: catalog.id,
  a2ui: A2UI_VERSION,
  operations: ["save"],
  nav: [{ label: "Home", to: "/" }],
  pages: [
    { route: "/", page: { id: "home", title: "Home", catalogId: catalog.id, components: [{ id: "root", component: "Words", text: "Home" }] } },
    {
      route: "/tickets/[id]",
      page: {
        id: "ticket",
        title: "Ticket",
        catalogId: catalog.id,
        record: { sourceId: "desk", sql: "SELECT * FROM tickets", key: { column: "id", value: { "@path": "/@route/id" } } },
        components: [
          { id: "root", component: "Stack", children: ["subject", "note", "tell", "editor"] },
          { id: "subject", component: "Words", text: { "@call": "formatString", args: { value: "${/@record/page/subject} / ${/@record/editor/subject}" } } },
          { id: "note", component: "Entry", label: "Note", value: { "@path": "/note" } },
          { id: "tell", component: "Press", label: "Tell", action: { event: { name: "tell", context: { note: { "@path": "/note" }, leak: { "@path": "/@record/page/subject" } } } } },
          { id: "editor", component: "Editor", store: { operation: "save", then: { "@call": "navigate", args: { to: "/" } } } },
        ],
      },
    },
  ],
};

function Host(props: Partial<AppViewProps> & { start?: string }) {
  const [location, setLocation] = useState(props.start ?? "/tickets/T-1");
  return (
    <>
      <output data-testid="location">{location}</output>
      <AppView app={app} catalog={catalog} renderers={renderers} location={location} onNavigate={setLocation} storage={null} {...props} />
    </>
  );
}
const where = () => screen.getByTestId("location").textContent;
const reader = (rows: Record<string, unknown>[] | Error): ReadRecord & { mock: { calls: unknown[][] } } => vi.fn(async () => (rows instanceof Error ? Promise.reject(rows) : rows)) as never;

describe("a page's record, read by the host's reader", () => {
  it("is asked for once with the key as a value, and laid at /@record/page for every component", async () => {
    const read = reader([{ id: "T-1", subject: "PAGE-SECRET" }]);
    const { operations } = backend();
    render(<Host readRecord={read} operations={operations} />);
    expect(document.querySelector(".sf-app-loading")!.textContent).toBe("Reading the record…");
    await waitFor(() => expect(screen.getByTestId("words").textContent).toBe("PAGE-SECRET / ROW-SECRET"));
    expect(read.mock.calls).toHaveLength(1);
    expect(read.mock.calls[0]![0]).toMatchObject({ sourceId: "desk", sql: "SELECT * FROM tickets", key: { column: "id", value: "T-1" } });
    expect((read.mock.calls[0]![0] as { notBefore?: string }).notBefore).toBeUndefined();
    fireEvent.change(await screen.findByLabelText("Subject"), { target: { value: "Changed" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save" })));
    // `then` moved on with no question: the draft was this editor's, and it was just saved.
    await waitFor(() => expect(where()).toBe("/"));
    expect(read.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("says so in place of the page when there is no such record, more than one, no reader, or the read fails", async () => {
    const cases: [ReadRecord | undefined, string, string][] = [
      [reader([]), "There is no record at /tickets/T-1.", "missing"],
      [reader([{ id: 1 }, { id: 1 }]), "More than one record has this key, so none is shown.", "many"],
      [undefined, "This page shows a record, and this app has no way to read one.", "unread"],
      [reader(new Error("password=hunter2")), "The record could not be read.", "failed"],
    ];
    for (const [read, words, status] of cases) {
      const view = render(<Host readRecord={read} />);
      const alert = await screen.findByRole("alert");
      await waitFor(() => expect(alert.textContent).toContain(words));
      expect(alert.getAttribute("data-record")).toBe(status);
      expect(document.body.textContent).not.toContain("hunter2");
      expect(screen.queryByTestId("words")).toBeNull();
      view.unmount();
    }
  });
});

describe("a record never leaves the view", () => {
  it("is drawn from records and from a component's slot, and is in no data that is reported or sent", async () => {
    const onDataChange = vi.fn();
    const onAction = vi.fn<(action: SurfaceAction) => void>();
    const page = app.pages[1] as { page: { components: { id: string }[] } };
    const surface = { surfaceId: "s", catalogId: catalog.id, sendDataModel: true, data: {}, components: Object.fromEntries(page.page.components.map((component) => [component.id, component])) };
    render(
      <OperationScope refreshed={{}} definitions={definitions}>
        <SurfaceView surface={surface as never} catalog={catalog} renderers={renderers} records={{ page: { subject: "PAGE-SECRET" } }} onDataChange={onDataChange} onAction={onAction} />
      </OperationScope>,
    );
    await waitFor(() => expect(screen.getByTestId("words").textContent).toBe("PAGE-SECRET / ROW-SECRET"));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "typed" } });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "drafted" } });
    fireEvent.click(screen.getByRole("button", { name: "Tell" }));
    const reported = JSON.stringify(onDataChange.mock.calls);
    expect(reported).toContain("typed");
    expect(reported).toContain("drafted");
    expect(reported).not.toContain("SECRET");
    expect(reported).not.toContain("@record");
    // The whole data model goes with the event, and the record is not in it. A value the page itself bound into an
    // event's context is the page's to send: that is the one way a record's value leaves, and it is written in the document.
    const sent = onAction.mock.calls[0]![0];
    expect(sent.dataModel).toEqual({ note: "typed", draft: { editor: { subject: "drafted" } } });
    expect(JSON.stringify(sent.dataModel)).not.toContain("SECRET");
    expect(sent.context).toEqual({ note: "typed", leak: "PAGE-SECRET" });
  });

  it("drops a write to /@record", async () => {
    const onDataChange = vi.fn();
    const surface = { surfaceId: "s", catalogId: catalog.id, data: {}, components: { root: { id: "root", component: "Entry", label: "Subject", value: { "@path": "/@record/page/subject" } } } };
    render(<SurfaceView surface={surface as never} catalog={catalog} renderers={renderers} records={{ page: { subject: "As read" } }} onDataChange={onDataChange} />);
    const box = screen.getByLabelText("Subject") as HTMLInputElement;
    expect(box.value).toBe("As read");
    fireEvent.change(box, { target: { value: "Overwritten" } });
    expect(box.value).toBe("As read");
    expect(onDataChange).not.toHaveBeenCalled();
  });
});

describe("leaving with changes that are not saved", () => {
  it("asks the host's own question first, and the browser's with none", async () => {
    const leave = vi.fn(async () => false);
    const { operations } = backend();
    render(<Host readRecord={reader([{ subject: "x" }])} operations={operations} leave={leave} />);
    fireEvent.change(await screen.findByLabelText("Subject"), { target: { value: "Half typed" } });
    fireEvent.click(screen.getByRole("link", { name: "Home" }));
    await waitFor(() => expect(leave).toHaveBeenCalledWith({ to: "/", changes: [{ surfaceId: "ticket:/tickets/T-1", componentId: "editor", label: "Ticket" }] }));
    expect(where()).toBe("/tickets/T-1");
    leave.mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("link", { name: "Home" }));
    await waitFor(() => expect(where()).toBe("/"));
    cleanup();

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<Host readRecord={reader([{ subject: "x" }])} operations={backend().operations} />);
    fireEvent.change(await screen.findByLabelText("Subject"), { target: { value: "Half typed" } });
    fireEvent.click(screen.getByRole("link", { name: "Home" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith("You have changes that are not saved. Leave without saving them?"));
    expect(where()).toBe("/tickets/T-1");
    confirm.mockRestore();
  });
});

describe("an operation's definition, for a renderer that draws from it", () => {
  it("is in a server render when the host hands the definitions over, asked for otherwise, and says when there is none", async () => {
    const html = renderToString(<Host readRecord={undefined} start="/" operations={backend().operations} operationDefinitions={definitions} />);
    expect(html).toContain("Home");
    const page = { surfaceId: "s", catalogId: catalog.id, data: {}, components: { root: { id: "root", component: "Editor", store: { operation: "save" } } } };
    const scoped = (props: object) => renderToString(<OperationScope refreshed={{}} {...props}><SurfaceView surface={page as never} catalog={catalog} renderers={renderers} /></OperationScope>);
    expect(scoped({ definitions })).toMatch(/<label>Subject/);
    expect(scoped({})).toContain("definition: none");
    const view = render(
      <OperationScope refreshed={{}} definition={async (id) => definitions.find((definition) => definition.id === id)}>
        <SurfaceView surface={page as never} catalog={catalog} renderers={renderers} />
      </OperationScope>,
    );
    expect(view.container.textContent).toContain("definition: loading");
    expect(await screen.findByLabelText("Subject")).toBeTruthy();
    view.unmount();
    render(
      <OperationScope refreshed={{}} definition={async () => undefined}>
        <SurfaceView surface={page as never} catalog={catalog} renderers={renderers} />
      </OperationScope>,
    );
    await waitFor(() => expect(document.body.textContent).toContain("definition: missing"));
  });
});
