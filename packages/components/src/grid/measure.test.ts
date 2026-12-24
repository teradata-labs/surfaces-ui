// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { measureColumns } from "./measure.js";

afterEach(() => vi.restoreAllMocks());

describe("measuring a table's text", () => {
  it("sets the values of a strong column in the medium weight, as the table will, and the others in the regular", () => {
    const weights: string[] = [];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-probe") && this.classList.contains("sf-grid-cell")) weights.push(this.style.fontWeight);
      return { width: 10, height: 10, top: 0, left: 0, right: 10, bottom: 10, x: 0, y: 0, toJSON: () => ({}) };
    });
    const host = document.createElement("div");
    document.body.append(host);
    const result = measureColumns(host, [
      { name: "part", head: "Part", values: ["LEAP-001"], badge: false, marked: false, strong: true },
      { name: "note", head: "Note", values: ["Short"], badge: false, marked: false },
    ]);
    expect(result).not.toBeNull();
    expect(weights).toEqual(["var(--sf-font-weight-medium)", ""]);
  });
});
