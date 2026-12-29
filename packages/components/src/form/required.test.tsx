// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Select, TextField } from "../controls/Fields.js";
import { statesRequired } from "./required.js";

afterEach(cleanup);

describe("a required mark", () => {
  it("is known from a label that already says it", () => {
    expect(statesRequired("Supplier (required)")).toBe(true);
    expect(statesRequired("Plant - required")).toBe(true);
    expect(statesRequired("Supplier *")).toBe(true);
    expect(statesRequired("Supplier")).toBe(false);
    expect(statesRequired("Required documents")).toBe(false);
  });

  it("is drawn once on a text box and a select whose label says it, and added where it does not", () => {
    render(
      <>
        <TextField label="Purchase order number (required)" value="" onChange={() => {}} required />
        <TextField label="Part" value="" onChange={() => {}} required />
        <Select label="Supplier (required)" value="" onChange={() => {}} options={[{ value: "a", label: "A" }]} required />
      </>,
    );
    expect(screen.getByText("Purchase order number (required)").querySelector(".sf-fieldbox-required")).toBeNull();
    expect(screen.getByText("Supplier (required)").querySelector(".sf-fieldbox-required")).toBeNull();
    expect(screen.getByText("Part").querySelector(".sf-fieldbox-required")).not.toBeNull();
  });
});
