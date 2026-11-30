// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as library from "../index.js";
import { MovingMark } from "./index.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const motion = (reduced: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));

describe("MovingMark", () => {
  it("is not in the library's main entry", () => expect(Object.keys(library)).not.toContain("MovingMark"));
  it("moves where motion is wanted, and stands still where it is not", () => {
    motion(false);
    expect(render(<MovingMark motion="spin" />).container.querySelector("[data-moving=spin]")).toBeTruthy();
    cleanup();
    motion(true);
    const { container } = render(<MovingMark motion="spin" />);
    expect(container.querySelector("[data-moving]")).toBeNull();
    expect(container.querySelector(".sf-mark")).toBeTruthy();
  });
  it("is the still mark on a server", () => expect(renderToString(<MovingMark motion="stack" />)).not.toContain("data-moving"));
});
