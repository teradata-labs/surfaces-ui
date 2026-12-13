import { describe, expect, it } from "vitest";
import { type JsonSchema, jsonCursor, jsonOptions, jsonSchemaProblems, keyInfo } from "./jsonSchema.js";

// A catalog in small: components are alternatives told apart by "component", and props take a value or a binding.
const binding = { type: "object", properties: { "@path": { type: "string" } }, required: ["@path"], additionalProperties: false, description: "A value read from the data model." };
const schema: JsonSchema = {
  type: "array",
  items: { $ref: "#/$defs/anyComponent" },
  components: {
    Text: {
      description: "Words on the page.",
      type: "object",
      properties: { id: { type: "string", minLength: 1, description: "Unique within the surface." }, component: { type: "string", const: "Text" }, text: { anyOf: [{ type: "string" }, binding], description: "What it says." }, variant: { type: "string", enum: ["h1", "h2", "body"] } },
      required: ["id", "component", "text"],
      additionalProperties: false,
    },
    Chart: {
      description: "A chart of a query.",
      type: "object",
      properties: { id: { type: "string", minLength: 1 }, component: { type: "string", const: "Chart" }, sql: { type: "string" }, type: { type: "string", enum: ["bar", "line"] }, stacked: { type: "boolean" }, height: { type: "number", minimum: 80 } },
      required: ["id", "component", "sql", "type"],
      additionalProperties: false,
    },
  },
  $defs: { anyComponent: { oneOf: [{ $ref: "#/components/Text" }, { $ref: "#/components/Chart" }] } },
};

const optionsAt = (text: string) => {
  const pos = text.indexOf("|");
  const cursor = jsonCursor(text.slice(0, pos) + text.slice(pos + 1), pos);
  return cursor ? jsonOptions(schema, cursor) : [];
};
const labels = (text: string) => optionsAt(text).map((o) => o.label);

describe("where the cursor is in JSON being written", () => {
  it("knows a key from a value, and the path to it, before the text parses", () => {
    expect(jsonCursor('[{"id": "a", "comp', 18)).toMatchObject({ kind: "key", path: [0], typed: "comp", quoted: true, keys: ["id"] });
    expect(jsonCursor('[{"id": "a", "variant": ', 24)).toMatchObject({ kind: "value", path: [0], key: "variant" });
    expect(jsonCursor('[{}, {"text": {"@pa', 19)).toMatchObject({ kind: "key", path: [1, "text"] });
    expect(jsonCursor('[{"id": "a"', 11)).toBeUndefined();
  });
});

describe("what a JSON editor offers", () => {
  it("offers only the keys every component has until the object says which component it is, required ones first", () => {
    expect(labels("[{|")).toEqual(["id", "component"]);
    expect(optionsAt("[{|")[0]).toMatchObject({ insert: '"id": ', required: true, info: "Unique within the surface." });
  });

  it("offers the component's names with what each is, then that component's props and not the ones written", () => {
    const names = optionsAt('[{"id": "a", "component": |');
    expect(names.map((o) => o.label)).toEqual(['"Text"', '"Chart"']);
    expect(names[1]!.info).toBe("A chart of a query.");
    expect(labels('[{"id": "a", "component": "Chart", |')).toEqual(["sql", "type", "stacked", "height"]);
    expect(optionsAt('[{"id": "a", "component": "Chart", |').find((o) => o.label === "stacked")).toMatchObject({ detail: "boolean" });
  });

  it("offers a prop's choices, and true and false for a boolean", () => {
    expect(labels('[{"component": "Chart", "type": |')).toEqual(['"bar"', '"line"']);
    expect(labels('[{"component": "Chart", "stacked": |')).toEqual(["true", "false"]);
    expect(labels('[{"component": "Text", "variant": "h|')).toEqual(['"h1"', '"h2"', '"body"']);
  });

  it("says a prop's type in words, a binding by name", () => {
    expect(optionsAt('[{"component": "Text", |').find((o) => o.label === "text")).toMatchObject({ detail: "string or a binding", required: true, info: "What it says." });
  });

  it("describes the key under the pointer", () => {
    const text = '[{"id": "a", "component": "Text", "text": "Hi"}]';
    expect(keyInfo(schema, text, text.indexOf('"text"') + 2)).toMatchObject({ name: "text", type: "string or a binding", description: "What it says." });
    expect(keyInfo(schema, text, text.indexOf('"Hi"') + 1)).toBeUndefined();
  });
});

describe("what a JSON editor marks", () => {
  const problems = (text: string) => jsonSchemaProblems(schema, text).map((p) => ({ at: text.slice(p.from, p.to), message: p.message }));

  it("finds nothing in a text that fits, bindings included, and leaves a text that does not parse to the JSON check", () => {
    expect(problems('[{"id": "a", "component": "Text", "text": {"@path": "/name"}}]')).toEqual([]);
    expect(problems('[{"id": "a",')).toEqual([]);
  });

  it("names a component that is not in the catalog, with the one probably meant", () => {
    expect(problems('[{"id": "a", "component": "Chrat"}]')).toEqual([{ at: '"Chrat"', message: 'Did you mean "Chart"? This is not one of the 2 values allowed here.' }]);
  });

  it("checks a component as the one it says it is: unknown props, missing ones, choices, types and limits", () => {
    expect(problems('[{"id": "c", "component": "Chart", "sql": "select 1", "type": "pie", "colour": "red", "height": 20}]')).toEqual([
      { at: '"pie"', message: 'Expected one of "bar", "line".' },
      { at: '"colour"', message: '"colour" is not a property here.' },
      { at: "20", message: "At least 80." },
    ]);
    expect(problems('[{"id": "t", "component": "Text", "txt": "Hi"}]')).toEqual([
      { at: "{", message: 'Missing "text".' },
      { at: '"txt"', message: '"txt" is not a property here. Did you mean "text"?' },
    ]);
    expect(problems('[{"id": "", "component": "Chart", "sql": 5, "type": "bar"}]')).toEqual([
      { at: '""', message: "It cannot be empty." },
      { at: "5", message: "Expected string, not number." },
    ]);
  });

  it("says what a prop may be when a value fits none of its forms", () => {
    expect(problems('[{"id": "t", "component": "Text", "text": 3}]')).toEqual([{ at: "3", message: "Expected string or a binding." }]);
    expect(problems('[{"id": "t", "component": "Text", "text": {"@pth": "/x"}}]')).toEqual([
      { at: "{", message: 'Missing "@path".' },
      { at: '"@pth"', message: '"@pth" is not a property here. Did you mean "@path"?' },
    ]);
  });
});
