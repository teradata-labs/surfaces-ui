import { describe, expect, it } from "vitest";
import { type AgentEvent, UNREAD_SURFACE, agentEvent, extractSurfaces } from "./index.js";

async function run(text: string | string[]) {
  const deltas = Array.isArray(text) ? text : [text];
  async function* from() {
    for (const delta of deltas) yield agentEvent.text(delta);
    yield agentEvent.done("s", "m");
  }
  const out: AgentEvent[] = [];
  for await (const next of extractSurfaces(from())) out.push(next);
  return out;
}
const kinds = (events: AgentEvent[]) => {
  const out: string[] = [];
  for (const { event } of events) {
    if (event.case === "text") out.push(`text:${event.value.delta}`);
    else if (event.case === "surface") out.push(`surface:${Object.keys(event.value).find((k) => k !== "version")}`);
    else if (event.case === "repair") out.push(`repair:${event.value.kind}:${event.value.notes.map((n) => n.code).join("+")}`);
    else out.push(event.case ?? "?");
  }
  return out.reduce<string[]>((all, one) => {
    if (one.startsWith("text:") && all.at(-1)?.startsWith("text:")) all[all.length - 1] += one.slice(5);
    else all.push(one);
    return all;
  }, []);
};
const surfaces = (events: AgentEvent[]) => events.flatMap((e) => (e.event.case === "surface" ? [e.event.value] : []));

const create = { version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:test:catalog", components: [{ id: "root", component: "Text", text: "Orders" }] } };
const data = { version: "1.0", updateDataModel: { surfaceId: "main", path: "/plans", value: { starter: { label: "Starter" } } } };
const line = (v: unknown) => JSON.stringify(v);
const clean = [create, data];

describe("extractSurfaces reads what a model writes", () => {
  it("a json fence, a bare fence and a jsonl fence, when they hold A2UI messages", async () => {
    for (const lang of ["json", "", "jsonl", "ndjson", "jsonc"]) {
      const events = await run(`Here you go.\n\n\`\`\`${lang}\n${clean.map(line).join("\n")}\n\`\`\`\nDone.`);
      expect(kinds(events)).toEqual(["text:Here you go.\n\n", "surface:createSurface", "surface:updateDataModel", "text:Done.", "done"]);
      expect(surfaces(events)).toEqual(clean);
    }
  });

  it("leaves a json block that is not A2UI in the text, as it was written", async () => {
    const text = 'The shape is:\n```json\n{"label": "Starter"}\n```\nThat is all.';
    expect(kinds(await run(text))).toEqual([`text:${text}`, "done"]);
    expect(kinds(await run("Use:\n```\nplain words\n```\nbye"))).toEqual(["text:Use:\n```\nplain words\n```\nbye", "done"]);
    // A sql block holding a closing fence is not mistaken for an opening one.
    const sql = "```sql\nselect 1\n```\n```a2ui\n" + line(create) + "\n```\n";
    expect(kinds(await run(sql))).toEqual(["text:```sql\nselect 1\n```\n", "surface:createSurface", "done"]);
  });

  it("gives the same events however the text is cut up", async () => {
    const reply = `Intro.\n\`\`\`json\n${clean.map(line).join("\n")}\n\`\`\`\nOutro.\n\`\`\`sql\nselect 1\n\`\`\`\n`;
    const whole = kinds(await run(reply));
    for (const size of [1, 2, 5, 13, 64]) {
      const deltas = Array.from({ length: Math.ceil(reply.length / size) }, (_, i) => reply.slice(i * size, (i + 1) * size));
      expect(kinds(await run(deltas)), `size ${size}`).toEqual(whole);
    }
  });

  it("repairs a stray closing brace, and says so in one repair event before the surfaces are used", async () => {
    // The shape of a real reply: the last message of the block closed twice.
    const events = await run(`\`\`\`a2ui\n${line(create)}\n${line(data)}}\n\`\`\`\n`);
    expect(surfaces(events)).toEqual(clean);
    expect(kinds(events)).toEqual(["surface:createSurface", "surface:updateDataModel", "repair:read:stray_closer", "done"]);
    const repair = events.find((e) => e.event.case === "repair")!.event.value as { notes: { message: string; where: string }[] };
    expect(repair.notes[0]).toMatchObject({ where: "block 1, line 2" });
    expect(repair.notes[0]!.message).toMatch(/closing }/);
  });

  it("reads the same as the clean reply for each repair", async () => {
    const reference = surfaces(await run(`\`\`\`a2ui\n${clean.map(line).join("\n")}\n\`\`\`\n`));
    for (const broken of [
      `${line(create)}\n${line(data)}}`,
      `${line(create)}}\n${line(data)}`,
      `${line(create).replace(/}$/, ",}")}\n${line(data)}`,
      `${line(create)} // the page\n${line(data)}`,
      `${line(create)}\n}\n${line(data)}`,
    ]) {
      const events = await run(`\`\`\`a2ui\n${broken}\n\`\`\`\n`);
      expect(surfaces(events)).toEqual(reference);
      expect(events.some((e) => e.event.case === "repair")).toBe(true);
      expect(events.some((e) => e.event.case === "error")).toBe(false);
    }
  });

  it("never repairs a missing bracket: the message is dropped and the block ends in one error that says what was wrong", async () => {
    const events = await run(`\`\`\`a2ui\n${line(create)}\n${line(data).slice(0, -1)}\n\`\`\`\nOk.`);
    expect(kinds(events)).toEqual(["surface:createSurface", "text:Ok.", "error", "done"]);
    const error = events.find((e) => e.event.case === "error")!.event.value as { code: string; message: string };
    expect(error.code).toBe(UNREAD_SURFACE);
    expect(error.message).toMatch(/could not be read/);
    expect(error.message).toMatch(/never closed/);
  });

  it("a block that could not be read, followed by one that starts the same surface, is replaced by it", async () => {
    // A placeholder where a component should be, then the whole thing again.
    const bad = line(create).replace('"component":"Text"', '"component":Text_PLACEHOLDER');
    const events = await run(`\`\`\`json\n${bad}\n\`\`\`\n\nHere is the complete, valid output.\n\n\`\`\`json\n${clean.map(line).join("\n")}\n\`\`\`\n`);
    expect(surfaces(events)).toEqual(clean);
    expect(events.some((e) => e.event.case === "error")).toBe(false);
    expect(kinds(events).some((k) => k.startsWith("repair:read:earlier_attempt_dropped"))).toBe(true);
  });

  it("removes what an earlier block that was partly read had drawn when a later block starts the surface again", async () => {
    const half = `${line(create)}\n${line(data).slice(0, -1)}`;
    const events = await run(`\`\`\`a2ui\n${half}\n\`\`\`\n\`\`\`a2ui\n${clean.map(line).join("\n")}\n\`\`\`\n`);
    expect(surfaces(events)).toEqual([create, { version: "1.0", deleteSurface: { surfaceId: "main" } }, ...clean]);
    expect(events.some((e) => e.event.case === "error")).toBe(false);
  });

  it("does not replace anything for a block about another surface: both are parts of one reply, and the error stands", async () => {
    const other = { ...data, updateDataModel: { ...data.updateDataModel, surfaceId: "side" } };
    const events = await run(`\`\`\`a2ui\n${line(other).slice(0, -1)}\n\`\`\`\n\`\`\`a2ui\n${clean.map(line).join("\n")}\n\`\`\`\n`);
    expect(surfaces(events)).toEqual(clean);
    expect(events.filter((e) => e.event.case === "error")).toHaveLength(1);
  });

  it("two blocks that are both fine are both read, in order", async () => {
    const events = await run(`\`\`\`a2ui\n${line(create)}\n\`\`\`\nThen:\n\`\`\`a2ui\n${line(data)}\n\`\`\`\n`);
    expect(surfaces(events)).toEqual(clean);
    expect(events.some((e) => e.event.case === "repair" || e.event.case === "error")).toBe(false);
  });

  it("a reply cut off inside a message keeps the complete ones and says it was cut off", async () => {
    const events = await run(`\`\`\`a2ui\n${line(create)}\n${line(data).slice(0, 50)}`);
    expect(surfaces(events)).toEqual([create]);
    const error = events.find((e) => e.event.case === "error")!.event.value as { message: string };
    expect(error.message).toMatch(/cut off inside a message that starts at/);
  });
});
