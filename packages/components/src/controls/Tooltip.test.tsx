// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tooltip } from "./Tooltip.js";

afterEach(cleanup);

describe("Tooltip", () => {
  it("keeps the ref its control already has, and logs nothing about refs while it does", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const own = createRef<HTMLButtonElement>();
    render(
      <Tooltip text="As of 8:24 AM">
        <button type="button" ref={own}>
          Refresh
        </button>
      </Tooltip>,
    );
    expect(own.current).toBe(screen.getByRole("button", { name: "Refresh" }));
    fireEvent.focus(own.current!);
    expect(screen.getByRole("tooltip").textContent).toBe("As of 8:24 AM");
    expect(error.mock.calls.flat().join(" ")).not.toMatch(/element\.ref/);
    error.mockRestore();
  });
});
