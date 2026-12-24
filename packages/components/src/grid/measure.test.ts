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

  it("reads each heading's own text, and how much of its width text keeps one size down", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const width = this.classList.contains("sf-grid-name") ? 40 : 100;
      return { width, height: 10, top: 0, left: 0, right: width, bottom: 10, x: 0, y: 0, toJSON: () => ({}) };
    });
    const host = document.createElement("div");
    document.body.append(host);
    const result = measureColumns(host, [{ name: "lines", head: "Lines due this year", values: ["12"], badge: false, marked: false }]);
    expect(result!.name.lines).toBe(40);
    expect(result!.head.lines).toBe(100);
    expect(result!.small).toBeGreaterThan(0);
    expect(result!.small).toBeLessThanOrEqual(1);
  });

  it("leaves room for a row's open arrow at the end of the cells of the last column", () => {
    const ends: string[] = [];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-probe") && this.classList.contains("sf-grid-cell")) ends.push(this.style.paddingInlineEnd);
      return { width: 10, height: 10, top: 0, left: 0, right: 10, bottom: 10, x: 0, y: 0, toJSON: () => ({}) };
    });
    const host = document.createElement("div");
    document.body.append(host);
    measureColumns(host, [
      { name: "part", head: "Part", values: ["LEAP-001"], badge: false, marked: false },
      { name: "value", head: "Value", values: ["$1,211,791"], badge: false, marked: false, arrow: true },
    ]);
    expect(ends).toContain("var(--sf-space-6)");
    expect(ends.filter((end) => end === "var(--sf-space-6)").length).toBe(1);
  });
});
