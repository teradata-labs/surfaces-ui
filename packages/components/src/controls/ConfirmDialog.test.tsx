// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog, useConfirm } from "./ConfirmDialog.js";

afterEach(cleanup);

describe("ConfirmDialog", () => {
  it("asks with the action's own name, and says what will happen", () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog open title="Turn off 5 accounts?" body="They are signed out now." confirmLabel="Turn off" danger onConfirm={onConfirm} onCancel={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Turn off 5 accounts?" });
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText("They are signed out now.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("starts on Cancel for something that takes away, and on the action otherwise", () => {
    const { rerender } = render(<ConfirmDialog open title="Remove?" danger onConfirm={() => {}} onCancel={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    rerender(<ConfirmDialog open={false} title="Remove?" onConfirm={() => {}} onCancel={() => {}} />);
    rerender(<ConfirmDialog open title="Send?" confirmLabel="Send" onConfirm={() => {}} onCancel={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Send" }));
  });

  it("cancels on Escape and answers only once", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmDialog open title="Go?" onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("stays open when it is first drawn open under StrictMode, where a browser tells of the undone close late", async () => {
    // A browser's dialog: `close()` tells of the close in a later task, as the real one does.
    const proto = HTMLDialogElement.prototype as { showModal?: unknown; close?: unknown };
    const before = { showModal: proto.showModal, close: proto.close };
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute("open");
      setTimeout(() => this.dispatchEvent(new Event("close")), 0);
    };
    const onCancel = vi.fn();
    render(
      <StrictMode>
        <ConfirmDialog open title="Go?" onConfirm={() => {}} onCancel={onCancel} />
      </StrictMode>,
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(onCancel).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(dialog.hasAttribute("open")).toBe(true);
    // One the browser closes by itself is still an answer of no.
    dialog.removeAttribute("open");
    fireEvent(dialog, new Event("close"));
    expect(onCancel).toHaveBeenCalledOnce();
    Object.assign(proto, before);
  });

  it("puts focus back where it was when it closes", () => {
    const { rerender } = render(
      <>
        <button type="button">Open</button>
        <ConfirmDialog open={false} title="Go?" onConfirm={() => {}} onCancel={() => {}} />
      </>,
    );
    screen.getByRole("button", { name: "Open" }).focus();
    rerender(
      <>
        <button type="button">Open</button>
        <ConfirmDialog open title="Go?" onConfirm={() => {}} onCancel={() => {}} />
      </>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Confirm" }));
    rerender(
      <>
        <button type="button">Open</button>
        <ConfirmDialog open={false} title="Go?" onConfirm={() => {}} onCancel={() => {}} />
      </>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open" }));
  });
});

describe("useConfirm", () => {
  function Asker({ onAnswer }: { onAnswer(yes: boolean): void }) {
    const { confirm, element } = useConfirm();
    return (
      <>
        <button type="button" onClick={() => void confirm({ title: "Make 3 admins?", confirmLabel: "Make admins" }).then(onAnswer)}>
          Ask
        </button>
        {element}
      </>
    );
  }

  it("resolves true on the action and false on Cancel, closing each time", async () => {
    const onAnswer = vi.fn();
    render(<Asker onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Make admins" })));
    expect(onAnswer).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
    expect(onAnswer).toHaveBeenLastCalledWith(false);
  });

  it("answers an earlier question with false when asked again", async () => {
    const onAnswer = vi.fn();
    render(<Asker onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ask", hidden: true })));
    expect(onAnswer).toHaveBeenCalledWith(false);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});

describe("ConfirmDialog with a typed word and a reason", () => {
  it("waits for the word: until it is typed the button is marked unavailable, and a press says what is missing and goes to the box", () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog open title="Purge?" confirmLabel="Purge" danger typedWord="confirm" onConfirm={onConfirm} onCancel={() => {}} />);
    const go = screen.getByRole("button", { name: "Purge" });
    expect(go.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(go);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Type “confirm” in the box first. Nothing has run.");
    const box = screen.getByRole("textbox", { name: "Type “confirm” to go ahead" });
    expect(document.activeElement).toBe(box);
    expect(box.getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(box, { target: { value: " Confirm " } });
    expect(go.getAttribute("aria-disabled")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(go);
    expect(onConfirm).toHaveBeenCalledWith({ reason: "" });
  });

  it("asks why, waits for a required reason, and hands it over; Enter in a box goes ahead", () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog open title="Delete?" confirmLabel="Delete" reason="required" onConfirm={onConfirm} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("alert").textContent).toBe("Give a reason first. Nothing has run.");
    const box = screen.getByRole("textbox", { name: "Reason (required)" });
    fireEvent.change(box, { target: { value: "Duplicate" } });
    fireEvent.submit(box.closest("form")!);
    expect(onConfirm).toHaveBeenCalledWith({ reason: "Duplicate" });
  });

  it("useConfirm's ask resolves with the reason, and confirm still resolves true or false", async () => {
    let asked: Promise<{ confirmed: boolean; reason: string }> | undefined;
    function Host() {
      const { ask, element } = useConfirm();
      return (
        <>
          <button type="button" onClick={() => (asked = ask({ title: "Delete?", confirmLabel: "Delete", reason: "optional" }))}>
            Start
          </button>
          {element}
        </>
      );
    }
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Reason (optional)" }), { target: { value: "Tidy up" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete" })));
    expect(await asked).toEqual({ confirmed: true, reason: "Tidy up" });
  });
});
