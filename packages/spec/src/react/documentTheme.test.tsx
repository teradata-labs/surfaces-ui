// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentTheme } from "./documentTheme.js";

afterEach(cleanup);

describe("DocumentTheme", () => {
  it("sets a theme, an accent and a typeface, keeping the parts it does not show", () => {
    const onChange = vi.fn();
    render(<DocumentTheme theme={{ preset: "Berry", chartTone: "muted" }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Accent colour"), { target: { value: "E4572E" } });
    expect(onChange).toHaveBeenLastCalledWith({ preset: "Berry", chartTone: "muted", accent: "#E4572E" });
    fireEvent.change(screen.getByLabelText("Typeface"), { target: { value: "serif" } });
    expect(onChange).toHaveBeenLastCalledWith({ preset: "Berry", chartTone: "muted", font: "serif" });
    fireEvent.change(screen.getByLabelText("Theme"), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith({ chartTone: "muted" });
  });

  it("says why a colour is not used, and does not apply it or half a colour", () => {
    const onChange = vi.fn();
    render(<DocumentTheme theme={undefined} onChange={onChange} />);
    const box = screen.getByLabelText("Accent colour");
    fireEvent.change(box, { target: { value: "#E45" } });
    expect(box.getAttribute("aria-invalid")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "orange!" } });
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/six digits/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    // With no theme there is nothing to go back from.
    expect(screen.queryByRole("button", { name: "Back to the page's look" })).toBeNull();
  });

  it("applies an accent too faint for a background and says which colour is used in its place", () => {
    const onChange = vi.fn();
    const view = render(<DocumentTheme theme={undefined} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Accent colour"), { target: { value: "#FFFFFF" } });
    expect(onChange).toHaveBeenLastCalledWith({ accent: "#FFFFFF" });
    view.rerender(<DocumentTheme theme={{ accent: "#FFFFFF" }} onChange={onChange} />);
    const box = screen.getByLabelText("Accent colour");
    // Not a mistake of the person's: the box is not marked wrong, and what was done is read with it.
    expect(box.getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByText("That accent is too faint against the light background, so #8F8F8F is used in its place there.")).toBeTruthy();
    view.rerender(<DocumentTheme theme={{ accent: "#E4572E" }} onChange={onChange} />);
    expect(screen.queryByText(/too faint/)).toBeNull();
  });

  it("goes back to the page's look", () => {
    const onChange = vi.fn();
    render(<DocumentTheme theme={{ preset: "Moss" }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Back to the page's look" }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
});
