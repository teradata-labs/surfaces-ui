// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeBlock } from "./Markdown.js";

const clipboard = (value: unknown) => Object.defineProperty(navigator, "clipboard", { value, configurable: true });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  clipboard(undefined);
  window.getSelection()?.removeAllRanges();
});
const press = () => act(async () => void fireEvent.click(screen.getByRole("button")));
const CODE = 'const a = 1;\nconst b = "two";';

describe("CodeBlock's Copy", () => {
  it.each([
    ["rejects", { writeText: () => Promise.reject(new DOMException("no", "NotAllowedError")) }],
    ["throws", { writeText: () => { throw new Error("refused"); } }],
    ["is missing", undefined],
    ["has no writeText", {}],
  ])("says so, and leaves the code selected, when the clipboard %s", async (_, value) => {
    clipboard(value);
    render(<CodeBlock code={CODE} language="ts" />);
    expect(screen.queryByRole("alert")).toBeNull();
    await press();
    expect(screen.getByRole("alert").textContent).toContain("Could not copy");
    expect(screen.getByRole("button").textContent).toBe("Copy");
    expect(window.getSelection()!.toString()).toBe(CODE);
  });

  it("says Copied, and takes the refusal away, once the clipboard is allowed", async () => {
    vi.useFakeTimers();
    clipboard(undefined);
    render(<CodeBlock code={CODE} />);
    await press();
    const writeText = vi.fn(() => Promise.resolve());
    clipboard({ writeText });
    await press();
    expect(writeText).toHaveBeenCalledWith(CODE);
    expect(screen.queryByRole("alert")).toBeNull();
    const button = screen.getByRole("button");
    expect([button.textContent, button.getAttribute("aria-live")]).toEqual(["Copied", "polite"]);
    act(() => void vi.advanceTimersByTime(1500));
    expect(button.textContent).toBe("Copy");
  });

  it("forgets a refusal when the code changes", async () => {
    clipboard(undefined);
    const { rerender } = render(<CodeBlock code={CODE} />);
    await press();
    rerender(<CodeBlock code="other" />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
