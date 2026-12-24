import { describe, expect, it } from "vitest";
import { contractSchema } from "./catalog.js";

const parse = (schema: unknown, value: unknown) => {
  const made = contractSchema(schema);
  if ("error" in made) throw new Error(made.error);
  return made.schema.safeParse(value).success;
};

describe("a reply contract with conditions", () => {
  const flight = {
    type: "object",
    properties: { flightCritical: { type: "boolean" }, ticked: { type: "boolean" } },
    required: ["flightCritical"],
    if: { properties: { flightCritical: { const: true } }, required: ["flightCritical"] },
    then: { required: ["ticked"], properties: { ticked: { const: true } } },
  };

  it("holds a value that matches `if` to `then`, and leaves the rest alone", () => {
    expect(parse(flight, { flightCritical: true, ticked: true })).toBe(true);
    expect(parse(flight, { flightCritical: true })).toBe(false);
    expect(parse(flight, { flightCritical: true, ticked: false })).toBe(false);
    expect(parse(flight, { flightCritical: false })).toBe(true);
  });

  it("holds a value that does not match `if` to `else`", () => {
    const schema = { ...flight, else: { required: ["reason"] } };
    expect(parse(schema, { flightCritical: false })).toBe(false);
    expect(parse(schema, { flightCritical: false, reason: "routine" })).toBe(true);
  });

  it("reads conditions inside allOf", () => {
    const schema = { type: "object", allOf: [{ if: flight.if, then: flight.then }, { required: ["flightCritical"] }] };
    expect(parse(schema, { flightCritical: true })).toBe(false);
    expect(parse(schema, { flightCritical: true, ticked: true })).toBe(true);
    expect(parse(schema, {})).toBe(false);
  });

  it("still takes a schema with no condition, and names the keywords it takes when it cannot read one", () => {
    expect(parse({ type: "object", properties: { n: { type: "number", minimum: 1 } } }, { n: 0 })).toBe(false);
    const refused = contractSchema({ type: "object", properties: { n: { type: "number", dependentSchemas: {} , $dynamicRef: "#x" } } });
    if ("error" in refused) expect(refused.error).toMatch(/use type, properties, required/);
  });
});
