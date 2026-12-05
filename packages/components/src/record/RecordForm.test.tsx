// @vitest-environment jsdom
import { type OperationSpec, memoryDataSource, memoryOperations } from "@surfaces-ui/data";
import { FieldType, type OperationDefinition } from "@surfaces-ui/proto";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecordForm, type RecordSaveState } from "./RecordForm.js";
import { draftWith, fieldSpec, recordPlan, recordReader, recordSave, sameValue } from "./record.js";

afterEach(cleanup);

const tickets = [
  { id: "T-1", subject: "Printer offline", status: "open", assignee: "Ana", resolution: "", version: 3 },
  { id: "T-2", subject: "VPN drops", status: "open", assignee: "Ben", resolution: "", version: 1 },
];
const dataSource = memoryDataSource({ tables: { tickets, twins: [{ id: "A" }, { id: "A" }] } });
const SQL = "SELECT * FROM tickets";

const update: OperationSpec = {
  id: "update-ticket",
  title: "Update ticket",
  effect: "update",
  args: [
    { name: "id", label: "Ticket", type: "text", required: true },
    { name: "subject", label: "Subject", type: "text", required: true, maxLength: 60 },
    { name: "status", label: "Status", type: "choice", options: ["open", "waiting", "closed"], required: true },
    { name: "assignee", label: "Assignee", type: "text" },
    { name: "resolution", label: "Resolution", type: "text", maxLength: 400, required: true, visibleWhen: { field: "status", equals: "closed" } },
    { name: "version", label: "Version", type: "integer", required: true },
  ],
  run: () => ({ affected: 1 }),
};
const create: OperationSpec = { id: "add-ticket", effect: "create", args: [{ name: "subject", label: "Subject", type: "text", required: true }, { name: "urgent", label: "Urgent", type: "boolean" }], run: () => ({ affected: 1 }) };
const operations = memoryOperations({ operations: [update, create] });
const definitionOf = async (id: string): Promise<OperationDefinition> => (await operations.getOperation({ id })).operation!;

const key = { column: "id", value: "T-1" };

describe("record logic", () => {
  it("draws its fields from the operation, and shows what the operation does not take to read", async () => {
    const definition = await definitionOf("update-ticket");
    const plan = recordPlan(definition, { fields: ["id", "subject", "created", "resolution", "nothing"], key: "id", version: "version", record: { id: "T-1", subject: "x", created: "2026-01-01" } });
    expect(plan.shown.map((entry) => (entry.kind === "field" ? `field ${entry.field.name}` : `column ${entry.name} (${entry.label})`))).toEqual(["column id (Ticket)", "field subject", "column created (Created)", "field resolution"]);
    expect(recordPlan(definition, { key: "id", version: "version" }).shown).toHaveLength(4);
    expect(fieldSpec(definition.args[4]!)).toMatchObject({ name: "resolution", type: "longtext", required: true, maxLength: 400 });
    expect(fieldSpec(definition.args[2]!)).toMatchObject({ type: "choice", options: ["open", "waiting", "closed"] });
  });

  it("keeps a draft of only what differs from the record", async () => {
    const [, subject, , , , version] = (await definitionOf("update-ticket")).args;
    const record = { subject: "Printer offline", version: 3 };
    const changed = draftWith({}, record, subject!, "Printer on fire");
    expect(changed).toEqual({ subject: "Printer on fire" });
    expect(draftWith(changed, record, subject!, "Printer offline")).toEqual({});
    expect(draftWith({}, record, version!, "3")).toEqual({});
    expect(draftWith({}, { subject: null }, subject!, "")).toEqual({});
  });

  it("compares a date, a time, a number and a tick as values, not as text", () => {
    expect(sameValue("2026-12-01", "2026-12-01T00:00:00.000Z", FieldType.DATE)).toBe(true);
    expect(sameValue("2026-12-01T09:30:00.000Z", "2026-12-01T09:30:00Z", FieldType.DATETIME)).toBe(true);
    expect(sameValue("2026-12-01T09:31:00.000Z", "2026-12-01T09:30:00Z", FieldType.DATETIME)).toBe(false);
    expect(sameValue(3, "3.0", FieldType.NUMBER)).toBe(true);
    expect(sameValue(false, null, FieldType.BOOLEAN)).toBe(true);
    expect(sameValue(true, null, FieldType.BOOLEAN)).toBe(false);
    expect(sameValue("", null, FieldType.TEXT)).toBe(true);
    expect(sameValue("0", null, FieldType.NUMBER)).toBe(false);
  });

  it("sends the record whole with the key and the version, and nothing while a value is wrong", async () => {
    const definition = await definitionOf("update-ticket");
    const record = { ...tickets[0]!, resolution: null };
    const saved = recordSave(definition, { record, draft: { assignee: "Cy" }, key, version: "version" });
    expect(saved).toEqual({ args: { id: "T-1", subject: "Printer offline", status: "open", assignee: "Cy", resolution: null, version: 3 }, errors: {}, changed: ["assignee"] });
    const closing = recordSave(definition, { record, draft: { status: "closed" }, key, version: "version" });
    expect(closing.args).toBeUndefined();
    expect(closing.errors).toEqual({ resolution: "Resolution is required." });
    // A column the query did not read would be emptied by the save: refused here.
    const { assignee: _unread, ...partial } = record;
    expect(recordSave(definition, { record: partial, draft: { subject: "x" }, key, version: "version" }).errors.assignee).toMatch(/does not read this/);
    expect(recordSave(definition, { record, draft: { subject: "x" }, key: { column: "ticket_id", value: 1 }, version: "version" }).errors.ticket_id).toMatch(/takes no such argument/);
  });

  it("reads one record by its key as a bound filter, two rows at most", async () => {
    const read = recordReader(dataSource);
    expect(await read({ sourceId: "memory", sql: SQL, key })).toEqual([tickets[0]]);
    expect(await read({ sourceId: "memory", sql: SQL, key: { column: "id", value: "T-9' OR '1'='1" } })).toEqual([]);
    expect(await read({ sourceId: "memory", sql: "SELECT * FROM twins", key: { column: "id", value: "A" } })).toHaveLength(2);
  });
});

function Held(props: Partial<Parameters<typeof RecordForm>[0]> & { answer?: (args: Record<string, unknown>) => RecordSaveState }) {
  return <RecordForm label="Ticket" operationId="update-ticket" operations={operations} dataSource={dataSource} sourceId="memory" sql={SQL} recordKey={key} version="version" onSave={() => {}} {...props} />;
}
const subjectBox = () => screen.findByLabelText(/Subject/) as Promise<HTMLInputElement>;

describe("RecordForm", () => {
  it("shows the record in its fields, and saves the change with the key and the version", async () => {
    const onSave = vi.fn();
    const onDraft = vi.fn();
    render(<Held onSave={onSave} onDraftChange={onDraft} fields={["id", "subject", "status", "assignee", "resolution"]} />);
    const subject = await subjectBox();
    expect(subject.value).toBe("Printer offline");
    expect(screen.getByText("T-1")).toBeTruthy();
    expect(screen.queryByLabelText(/Resolution/)).toBeNull();
    fireEvent.change(subject, { target: { value: "Printer on fire" } });
    expect(onDraft).toHaveBeenLastCalledWith({ subject: "Printer on fire" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ id: "T-1", subject: "Printer on fire", status: "open", assignee: "Ana", resolution: null, version: 3 });
    // Set back, it is no longer a change, and there is nothing to save.
    fireEvent.change(subject, { target: { value: "Printer offline" } });
    expect(onDraft).toHaveBeenLastCalledWith({});
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toMatch(/Nothing has changed/);
  });

  it("says what is wrong beside one field and moves there; lists several above with links", async () => {
    const onSave = vi.fn();
    render(<Held onSave={onSave} />);
    const subject = await subjectBox();
    fireEvent.change(subject, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(subject.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(subject.getAttribute("aria-describedby")!.split(" ").pop()!)!.textContent).toBe("Subject is required.");
    expect(document.activeElement).toBe(subject);
    expect(screen.queryByRole("group", { name: /problem/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Not saved: one field needs attention.");

    fireEvent.click(screen.getByRole("radio", { name: "closed" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const summary = screen.getByRole("group", { name: "There are 2 problems" });
    expect(document.activeElement).toBe(summary);
    expect(screen.getByRole("status").textContent).toBe("Not saved: 2 fields need attention.");
    fireEvent.click(screen.getByRole("link", { name: "Resolution: Resolution is required." }));
    expect(document.activeElement).toBe(screen.getByLabelText(/Resolution/));
  });

  it("shows what the server refused beside its field, keeps the draft when stale, and clears it when saved", async () => {
    const onDraft = vi.fn();
    const onReread = vi.fn();
    const view = render(<Held onDraftChange={onDraft} onReread={onReread} />);
    fireEvent.change(await subjectBox(), { target: { value: "Changed" } });
    const button = () => screen.getByRole("button", { name: /Sav/ });
    view.rerender(<Held onDraftChange={onDraft} onReread={onReread} save={{ status: "running", at: "1" }} />);
    expect(button().textContent).toBe("Saving…");
    expect(button().getAttribute("aria-disabled")).toBe("true");
    expect((button() as HTMLButtonElement).disabled).toBe(false);

    view.rerender(<Held onDraftChange={onDraft} onReread={onReread} save={{ status: "invalid", at: "2", errors: { subject: "That subject is taken." } }} />);
    const subject = await subjectBox();
    expect(subject.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("That subject is taken.").getAttribute("role")).toBe("alert");
    expect(document.activeElement).toBe(subject);

    view.rerender(<Held onDraftChange={onDraft} onReread={onReread} save={{ status: "stale", at: "3", message: "This changed since you read it." }} />);
    expect(screen.getByRole("alert").textContent).toMatch(/This changed since you read it/);
    expect(subject.value).toBe("Changed");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Read it again" })));
    expect(onReread).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText("Saved now: Printer offline.")).toBeTruthy());

    onDraft.mockClear();
    view.rerender(<Held onDraftChange={onDraft} onReread={onReread} save={{ status: "done", at: "4", message: "Saved T-1." }} />);
    expect(onDraft).toHaveBeenLastCalledWith({});
    expect(screen.getByRole("status").textContent).toBe("Saved T-1.");
    await waitFor(() => expect(screen.queryByText(/Saved now/)).toBeNull());
  });

  it("opens to read, edits on a press, and goes back when cancelled", async () => {
    render(<Held mode="read" />);
    const edit = await screen.findByRole("button", { name: "Edit" });
    expect(screen.getByRole("group", { name: "Ticket" }).querySelector("dl")!.textContent).toContain("SubjectPrinter offline");
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(edit);
    const subject = await subjectBox();
    expect(document.activeElement).toBe(subject);
    fireEvent.change(subject, { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Printer offline")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit" }));
  });

  it("says not found with a way back, and refuses a key that picks two rows", async () => {
    const view = render(<Held recordKey={{ column: "id", value: "T-404" }} back={{ href: "/tickets", label: "All tickets" }} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/This Ticket was not found/);
    expect(screen.getByRole("link", { name: "All tickets" }).getAttribute("href")).toBe("/tickets");
    view.rerender(<Held sql="SELECT * FROM twins" recordKey={{ column: "id", value: "A" }} />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/More than one record/));
    view.rerender(<Held sql="SELECT * FROM nowhere" errorMessage="Tickets are not available." />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Tickets are not available."));
    expect(screen.getByRole("alert").getAttribute("data-error")).toBeTruthy();
  });

  it("starts a new record empty and sends what was entered", async () => {
    const onSave = vi.fn();
    render(<RecordForm label="Ticket" operationId="add-ticket" operations={operations} onSave={onSave} saveLabel="Add ticket" />);
    fireEvent.change(await subjectBox(), { target: { value: "New one" } });
    fireEvent.click(screen.getByLabelText("Urgent"));
    fireEvent.click(screen.getByRole("button", { name: "Add ticket" }));
    expect(onSave).toHaveBeenCalledWith({ subject: "New one", urgent: true });
  });

  it("has its fields and values in a server render when it is handed the definition and the record", async () => {
    const definition = await definitionOf("update-ticket");
    const html = renderToString(<RecordForm label="Ticket" definition={definition} record={tickets[0]} sourceId="memory" sql={SQL} recordKey={key} version="version" onSave={() => {}} />);
    expect(html).toContain('value="Printer offline"');
    expect(html).toMatch(/<label[^>]*>Subject/);
    expect(html).toContain('aria-label="Ticket"');
    expect(html).not.toContain("Reading the record");
  });

  it("tells the agent's context which fields a save changed, never a value", async () => {
    const onContext = vi.fn();
    const view = render(<Held onContext={onContext} />);
    fireEvent.change(await subjectBox(), { target: { value: "Secret subject" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    view.rerender(<Held onContext={onContext} save={{ status: "done", at: "9" }} />);
    expect(onContext).toHaveBeenCalledWith({ kind: "record.saved", summary: "Saved changes to Ticket: Subject.", subject: { record: "Ticket", fields: ["subject"] } });
    expect(JSON.stringify(onContext.mock.calls)).not.toContain("Secret");
  });
});
