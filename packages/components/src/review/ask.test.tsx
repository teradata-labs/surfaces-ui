// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AskCard, type AskCardProps, AskPointer } from "./AskCard.js";

afterEach(cleanup);

const base = { asker: { name: "Data agent" }, question: "Which database?" };
const setup = (props: Partial<AskCardProps> & Pick<AskCardProps, "kind">) => {
  const onAnswer = vi.fn();
  const onContext = vi.fn();
  render(<AskCard {...base} onAnswer={onAnswer} onContext={onContext} {...props} />);
  return { onAnswer, onContext };
};

describe("AskCard header", () => {
  it("names no one when no asker is given, for any agent or harness", () => {
    render(<AskCard kind="file" question="Attach the PDF." types={["PDF"]} onAnswer={() => {}} />);
    expect(screen.getByText("An answer is needed")).toBeTruthy();
    expect(screen.getByText("Asked for a PDF")).toBeTruthy();
  });
  it("shows a title naming who asks, with no avatar or status tag, and a source line only in a run", () => {
    const { container } = render(<AskCard {...base} kind="answer" step="Step 1 of 2" run="PDF to Teradata tables" asker={{ name: "pdf-tables-loader" }} onAnswer={() => {}} />);
    expect(container.querySelector(".sf-askcard-head img, .sf-askcard-avatar")).toBeNull();
    expect(container.querySelector(".sf-askcard-head")?.children).toHaveLength(1);
    expect(screen.getByText("pdf-tables-loader needs an answer")).toBeTruthy();
    expect(screen.getByText("Step 1 of 2 · PDF to Teradata tables")).toBeTruthy();
    expect(screen.queryByText(/Needs you|Needs approval/)).toBeNull();
  });
  it("has no source line in a chat", () => {
    const { container } = render(<AskCard {...base} kind="answer" onAnswer={() => {}} />);
    expect(container.querySelector(".sf-askcard-source")).toBeNull();
  });
});

describe("answer", () => {
  it("sends words, and asks for them first", () => {
    const { onAnswer } = setup({ kind: "answer" });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Write an answer first.");
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "sales" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", action: "send", value: "sales" });
    expect(screen.getByRole("status").textContent).toBe("Answered: sales");
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });
  it("skips with I don't know", () => {
    const { onAnswer } = setup({ kind: "answer" });
    const skip = screen.getByRole("button", { name: "I don’t know" });
    expect(skip.getAttribute("aria-describedby")).toBeTruthy();
    fireEvent.click(skip);
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", action: "skip" });
    expect(screen.getByRole("status").textContent).toBe("Skipped");
  });
});

describe("choice", () => {
  const options = [{ id: "ds", label: "data_scientist" }, { id: "an", label: "analyst" }];
  it("starts with nothing picked, names the choice, and sends its id and label", () => {
    const { onAnswer, onContext } = setup({ kind: "choice", options });
    expect(screen.getAllByRole("radio").every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Choose an option" }));
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "data_scientist" }));
    expect(onContext).toHaveBeenCalledWith(expect.objectContaining({ kind: "option.picked" }));
    fireEvent.click(screen.getByRole("button", { name: "Use data_scientist" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "choice", action: "choose", choice: "ds", value: "data_scientist" });
    expect(screen.getByRole("status").textContent).toBe("Answered: data_scientist");
  });
  it("opens a box for Something else", () => {
    const { onAnswer } = setup({ kind: "choice", options, allowOther: true });
    fireEvent.click(screen.getByRole("radio", { name: "Something else…" }));
    fireEvent.click(screen.getByRole("button", { name: "Use my answer" }));
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "ops" } });
    fireEvent.click(screen.getByRole("button", { name: "Use my answer" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "choice", action: "choose", choice: "other", value: "ops" });
  });
});

describe("file", () => {
  const pdf = (name = "tables.pdf", size = 10) => new File([new Uint8Array(size)], name, { type: "application/pdf" });
  it("says what was asked for, and hands files to the host with names only in the answer", () => {
    const onFiles = vi.fn();
    const { onAnswer } = setup({ kind: "file", types: ["PDF"], maxSizeMb: 32, onFiles, workspaceFiles: true });
    expect(screen.getByText("Data agent asked for a PDF · up to 32 MB")).toBeTruthy();
    expect(screen.getByRole("button", { name: "From workspace files" })).toBeTruthy();
    const input = document.querySelector("input[type=file]") as HTMLInputElement;
    expect(input.accept).toBe(".pdf");
    const file = pdf();
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFiles).toHaveBeenCalledWith([file]);
    expect(onAnswer).toHaveBeenCalledWith({ kind: "file", action: "attach", files: ["tables.pdf"] });
  });
  it("opens the file picker from a click anywhere in the drop area, but not while sending", () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    setup({ kind: "file", types: ["PDF"], maxSizeMb: 32 });
    fireEvent.click(screen.getByText("Data agent asked for a PDF · up to 32 MB"));
    expect(click).toHaveBeenCalledTimes(1);
    cleanup();
    click.mockClear();
    setup({ kind: "file", types: ["PDF"], busy: true });
    fireEvent.click(document.querySelector(".sf-askcard-drop") as HTMLElement);
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });
  it("refuses the wrong type and too big a file", () => {
    const { onAnswer } = setup({ kind: "file", types: ["PDF"], maxSizeMb: 1 });
    const input = document.querySelector("input[type=file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [pdf("a.csv")] } });
    expect(screen.getByRole("alert").textContent).toBe("a.csv is not a PDF.");
    fireEvent.change(input, { target: { files: [pdf("big.pdf", 2 * 1024 * 1024)] } });
    expect(screen.getByRole("alert").textContent).toBe("big.pdf is over 1 MB.");
    expect(onAnswer).not.toHaveBeenCalled();
  });
  it("with no types names what chat takes, and workspace files answer attach", () => {
    const { onAnswer } = setup({ kind: "file", workspaceFiles: true });
    expect(screen.getByText("Data agent asked for any file the chat takes")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "From workspace files" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "file", action: "attach", value: "workspace" });
  });
});

describe("connector", () => {
  it("connects, then continues once connected, or skips the step", () => {
    const { onAnswer } = setup({ kind: "connector", connector: { name: "Teradata" } });
    expect(screen.getByText("· not connected", { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Connect Teradata" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "connector", action: "connect" });
    // Connecting does not settle the card.
    expect(screen.getByRole("button", { name: "Connect Teradata" })).toBeTruthy();
    cleanup();
    const second = setup({ kind: "connector", connector: { name: "Teradata", connected: true } });
    expect(screen.getByText("· connected", { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(second.onAnswer).toHaveBeenCalledWith({ kind: "connector", action: "continue" });
    cleanup();
    const third = setup({ kind: "connector", connector: { name: "Teradata" } });
    fireEvent.click(screen.getByRole("button", { name: "Skip this step" }));
    expect(third.onAnswer).toHaveBeenCalledWith({ kind: "connector", action: "skip" });
  });
});

describe("approval", () => {
  const sql = "CREATE TABLE a (x INT);";
  it("shows the SQL, the count and engine, why it is held, and sends approve or a rejection note", () => {
    const { onAnswer } = setup({ kind: "approval", sql, statements: 3, engine: "Teradata", held: "Held by Safe defaults: writes need a review" });
    expect(screen.getByText("3 statements · Teradata")).toBeTruthy();
    expect(screen.getByText("Held by Safe defaults: writes need a review")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reject with a note" }));
    fireEvent.click(screen.getByRole("button", { name: "Send rejection" }));
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Why are you rejecting it?"), { target: { value: "Wrong schema" } });
    fireEvent.click(screen.getByRole("button", { name: "Send rejection" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "approval", action: "reject", note: "Wrong schema" });
    expect(screen.getByRole("status").textContent).toBe("Rejected: Wrong schema");
  });
  it("approves", () => {
    const { onAnswer } = setup({ kind: "approval", sql });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "approval", action: "approve" });
    expect(screen.getByRole("status").textContent).toBe("Approved");
  });
  it("opens SQL that is too long in full, where it is approved or rejected, never forcing a reject", () => {
    const long = Array.from({ length: 40 }, (_, i) => `INSERT INTO t VALUES (${i});`).join("\n");
    const { onAnswer, onContext } = setup({ kind: "approval", sql: long });
    expect(screen.getByText(/Shortened here/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reject with a note" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review the full SQL" }));
    expect(onContext).toHaveBeenCalledWith(expect.objectContaining({ kind: "sql.opened" }));
    const dialog = screen.getByRole("dialog", { hidden: true });
    expect(dialog.textContent).toContain("VALUES (39)");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "approval", action: "approve" });
  });
  it("says when the agent cut the SQL short", () => {
    setup({ kind: "approval", sql, truncated: true });
    expect(screen.getByText(/Shortened by the agent/)).toBeTruthy();
  });
});

describe("review", () => {
  it("lists a summary, approves, or requests changes with a note", () => {
    const { onAnswer } = setup({ kind: "review", summary: ["orders: 4 columns", "items: 6 columns"] });
    expect(screen.getByText("orders: 4 columns")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Reject/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Request changes" }));
    fireEvent.change(screen.getByLabelText("What should change?"), { target: { value: "Date as DATE" } });
    fireEvent.click(screen.getByRole("button", { name: "Send changes" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "review", action: "request_changes", note: "Date as DATE" });
    cleanup();
    const second = setup({ kind: "review" });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(second.onAnswer).toHaveBeenCalledWith({ kind: "review", action: "approve" });
  });
});

describe("states", () => {
  it("is busy without being disabled, and sends nothing while busy", () => {
    const { onAnswer } = setup({ kind: "review", busy: true });
    const approve = screen.getByRole("button", { name: "Approve" });
    expect(approve.getAttribute("aria-busy")).toBe("true");
    expect(approve.getAttribute("aria-disabled")).toBe("true");
    expect((approve as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(approve);
    expect(onAnswer).not.toHaveBeenCalled();
  });
  it("while sending, shows progress only on the button pressed and disables the others, then settles", () => {
    const onAnswer = vi.fn();
    const props = { ...base, kind: "answer" as const, onAnswer };
    const { rerender } = render(<AskCard {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "I don’t know" }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", action: "skip" });
    rerender(<AskCard {...props} busy />);
    const skip = screen.getByRole("button", { name: "I don’t know" });
    const send = screen.getByRole("button", { name: "Send" });
    expect(skip.getAttribute("aria-busy")).toBe("true");
    expect(send.getAttribute("aria-busy")).toBeNull();
    expect(send.getAttribute("aria-disabled")).toBe("true");
    expect((send as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(send);
    expect(onAnswer).toHaveBeenCalledTimes(1);
    rerender(<AskCard {...props} busy={false} />);
    expect(screen.getByRole("status").textContent).toBe("Skipped");
  });
  it("with busy from the host and no press here, the primary action shows progress", () => {
    setup({ kind: "connector", connector: { name: "Teradata" }, busy: true });
    expect(screen.getByRole("button", { name: "Connect Teradata" }).getAttribute("aria-busy")).toBe("true");
    const skip = screen.getByRole("button", { name: "Skip this step" });
    expect(skip.getAttribute("aria-busy")).toBeNull();
    expect(skip.getAttribute("aria-disabled")).toBe("true");
  });
  it("shows a settled card read-only", () => {
    setup({ kind: "choice", options: [{ id: "a", label: "Last 12 months" }, { id: "b", label: "All time" }], settled: { action: "choose", choice: "a", value: "Last 12 months" } });
    expect(screen.getByRole("status").textContent).toBe("Answered: Last 12 months");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("shows an error and stays answerable", () => {
    setup({ kind: "answer", error: "Could not send." });
    expect(screen.getByRole("alert").textContent).toBe("Could not send.");
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
  });
});

describe("AskPointer", () => {
  it("is a link that scrolls to the card and focuses it", () => {
    render(
      <>
        <AskPointer question="Which database?" target="card-1" />
        <AskCard {...base} kind="answer" id="card-1" onAnswer={() => {}} />
      </>,
    );
    const card = document.getElementById("card-1") as HTMLElement;
    card.scrollIntoView = vi.fn();
    const link = screen.getByRole("link", { name: /Go to the question/ });
    expect(link.tagName).toBe("A");
    expect(screen.getByText(/Waiting on you: Which database\?/)).toBeTruthy();
    fireEvent.click(link);
    expect(card.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toBe(card);
  });
});
