import { describe, expect, it } from "vitest";
import { validateReply } from "./validate.ts";

const create = { version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:surfaces:catalog:analytics:v1" } };
const components = (list: unknown[]) => ({ version: "1.0", updateComponents: { surfaceId: "main", components: list } });
const good = [create, components([{ id: "root", component: "Column", children: ["t"] }, { id: "t", component: "Text", text: "Hello" }])];

describe("validateReply (the package's own validator and reducer)", () => {
  it("accepts a good reply", () => {
    const r = validateReply("analytics", good);
    expect(r).toMatchObject({ valid: true, hasRoot: true, applied: 2 });
    expect(Object.keys(r.surfaces)).toEqual(["main"]);
  });

  it("records an unknown component as a slip and still draws the rest", () => {
    const r = validateReply("analytics", [create, components([{ id: "root", component: "Column", children: ["x"] }, { id: "x", component: "Nope" }])]);
    expect(r.valid).toBe(false);
    expect(r.slips.some((s) => s.scope === "component" && /Unknown component/.test(s.text))).toBe(true);
    expect(r.hasRoot).toBe(true);
  });

  it("refuses a malformed message and does not apply it", () => {
    const r = validateReply("analytics", [create, { version: "1.0", updateComponents: { surfaceId: "main" } }]);
    expect(r.valid).toBe(false);
    expect(r.applied).toBe(1);
  });

  it("calls a second createSurface a slip (the surface exists)", () => {
    const r = validateReply("analytics", [...good, create]);
    expect(r.slips.some((s) => s.scope === "apply" && /already exists/.test(s.text))).toBe(true);
  });

  it("needs a root", () => {
    const r = validateReply("analytics", [create, components([{ id: "t", component: "Text", text: "x" }])]);
    expect(r.hasRoot).toBe(false);
    expect(r.valid).toBe(false);
  });

  it("applies an edit on top of the surface it was made for", () => {
    const first = validateReply("analytics", good);
    const edit = validateReply("analytics", [components([{ id: "t2", component: "Text", text: "More" }, { id: "root", component: "Column", children: ["t", "t2"] }])], first.surfaces);
    expect(edit.valid).toBe(true);
    expect(Object.keys(edit.surfaces.main!.components).sort()).toEqual(["root", "t", "t2"]);
  });

  it("checks the site catalog for the landing page, which has no data components", () => {
    const site = { version: "1.0", createSurface: { surfaceId: "p", catalogId: "urn:surfaces:catalog:site:v1" } };
    const bad = validateReply("site", [site, { version: "1.0", updateComponents: { surfaceId: "p", components: [{ id: "root", component: "Chart", sourceId: "a", sql: "SELECT 1", type: "bar", x: "a", y: [] }] } }]);
    expect(bad.valid).toBe(false);
    expect(validateReply("analytics", [create]).slips).toHaveLength(1); // no root yet
  });
});
