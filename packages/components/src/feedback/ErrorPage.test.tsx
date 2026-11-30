// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorPage } from "../index.js";

afterEach(cleanup);

describe("ErrorPage", () => {
  it("says what happened as an alert, under a heading of the level asked for", () => {
    render(<ErrorPage code="404" title="Not here" message="Try Home." level={2} picture={<b>mark</b>} />);
    expect(screen.getByRole("alert").textContent).toBe("404Not hereTry Home.");
    expect(screen.getByRole("heading", { level: 2, name: "Not here" })).toBeTruthy();
    expect(screen.queryByRole("main")).toBeNull();
  });
  it("offers the ways on, the first as the one to take", () => {
    const onAction = vi.fn();
    render(<ErrorPage title="Failed" message="Sorry." actions={[{ id: "again", label: "Try again" }, { id: "home", label: "Home" }]} onAction={onAction} />);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("data-variant"))).toEqual(["primary", null]);
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(onAction).toHaveBeenCalledWith("home");
  });
});
