// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FailureReasons, QueryFailure } from "./QueryFailure.js";

afterEach(cleanup);

describe("QueryFailure", () => {
  it("says the page's words, keeps the engine's text closed one press away, and tells the host once", () => {
    const onError = vi.fn();
    const { rerender } = render(<QueryFailure error="Table not found: deliveries" message="Deliveries are not ready." onError={onError} />);
    const alert = screen.getByRole("alert");
    expect(alert.querySelector(".sf-failure-line")?.textContent).toBe("Deliveries are not ready.");
    expect(alert.getAttribute("data-error")).toBe("Table not found: deliveries");
    expect(alert.querySelector("details")?.open).toBe(false);
    expect(alert.querySelector("details code")?.textContent).toBe("Table not found: deliveries");
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<QueryFailure error="Table not found: deliveries" message="Deliveries are not ready." onError={onError} />);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("says so itself with the engine's text open when the page wrote nothing", () => {
    render(<QueryFailure error="Table not found: deliveries" />);
    const alert = screen.getByRole("alert");
    expect(alert.querySelector(".sf-failure-line")?.textContent).toBe("This could not be loaded.");
    expect(alert.querySelector("details")?.open).toBe(true);
  });

  it("leaves out the reason when the engine gave none, or only the sentence already shown", () => {
    const { rerender } = render(<QueryFailure error="" message="Deliveries are not ready." />);
    expect(screen.getByRole("alert").querySelector("details")).toBeNull();
    rerender(<QueryFailure error="Deliveries are not ready." message="Deliveries are not ready." />);
    expect(screen.getByRole("alert").querySelector("details")).toBeNull();
  });

  it("keeps the engine's text from the reader when a host hides reasons, and still tells the host", () => {
    const onError = vi.fn();
    const { container } = render(
      <FailureReasons>
        <QueryFailure error="Table not found: payroll.salaries" onError={onError} />
      </FailureReasons>,
    );
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("details")).toBeNull();
    expect(alert.hasAttribute("data-error")).toBe(false);
    expect(container.innerHTML).not.toContain("payroll");
    expect(alert.textContent).toContain("This could not be loaded.");
    expect(onError).toHaveBeenCalledWith("Table not found: payroll.salaries");
  });

  it("asks again when there is a way to", () => {
    const onRetry = vi.fn();
    render(<QueryFailure error="Timed out" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
