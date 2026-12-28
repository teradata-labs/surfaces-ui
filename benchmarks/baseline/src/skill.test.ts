import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildArgs, splitMessages } from "./claudecode.ts";
import { estimate } from "./estimate.ts";
import { EVALS } from "./evals.ts";
import { syntheticFixtures } from "./fixtures.ts";
import { buildMessages, editMessages, shippedPrompt } from "./prompts.ts";
import { Ledger } from "./cost.ts";
import { defaultReader } from "./reader.ts";
import { FakeModel } from "./fake.ts";
import { Bench, type Options, plan } from "./runner.ts";
import { Store, type Validity } from "./store.ts";
import { ONE_SHOT_NOTE, SKILL_PLACEMENT, loadSkill, optionsRecord, skillBody, skillRecord, skillSides, systemWithSkill } from "./skill.ts";

const fixtures = syntheticFixtures();
const def = EVALS[0]!;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const FILE = "---\nname: demo\ndescription: a demo: with a colon\n---\n\n# Demo\n\nBe bold.\n\n";
function skillFile(text = FILE) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "skill-")), "SKILL.md");
  writeFileSync(file, text);
  return file;
}
const system = (m: ReturnType<typeof buildMessages>) => (m[0]!.role === "system" ? (m[0]!.content as string) : undefined);

describe("the skill block", () => {
  it("drops the front matter, trims, and appends the one-shot note after a blank line", () => {
    const s = loadSkill(skillFile());
    expect(s.body).toBe("# Demo\n\nBe bold.");
    expect(s.block).toBe(`# Demo\n\nBe bold.\n\n${ONE_SHOT_NOTE}`);
    expect(ONE_SHOT_NOTE.startsWith("This is a single request with no follow-up")).toBe(true);
    expect(ONE_SHOT_NOTE.endsWith("reply only in the format the request asks for.")).toBe(true);
  });
  it("keeps a file with no front matter, and a --- rule that is not at the very start", () => {
    expect(skillBody("Plain.\n\n---\nnot front matter\n---\n")).toBe("Plain.\n\n---\nnot front matter\n---");
    expect(skillBody("---\r\nname: x\r\n---\r\nBody")).toBe("Body");
  });
  it("refuses a file with nothing after its front matter", () => {
    expect(() => loadSkill(skillFile("---\nname: x\n---\n"))).toThrow(/no text/);
  });
  it("takes sides surfaces, html or both, and nothing else", () => {
    expect(skillSides(undefined)).toEqual(["surfaces", "html"]);
    expect(skillSides("html")).toEqual(["html"]);
    expect(() => skillSides("live")).toThrow();
  });
});

describe("messages with a skill", () => {
  const skill = loadSkill(skillFile());
  it("without a skill, both sides are as they were", () => {
    const surfaces = buildMessages("surfaces", def, fixtures);
    expect(surfaces).toHaveLength(2);
    expect(system(surfaces)).toBe(shippedPrompt(def.catalog));
    const html = buildMessages("html", def, fixtures);
    expect(html).toHaveLength(1);
    expect(html[0]!.role).toBe("user");
    expect(buildMessages("surfaces", def, fixtures, undefined, undefined)).toEqual(surfaces);
    expect(buildMessages("html", def, fixtures, undefined, undefined)).toEqual(html);
  });
  it("puts the block after the unchanged shipped prompt on the Surfaces side", () => {
    const shipped = shippedPrompt(def.catalog);
    const m = buildMessages("surfaces", def, fixtures, undefined, skill);
    expect(m).toHaveLength(2);
    const sys = system(m)!;
    expect(sys.startsWith(shipped)).toBe(true);
    expect(sys).toBe(`${shipped}\n\n${skill.block}`);
    expect(sys.endsWith(skill.block)).toBe(true);
    expect(m[1]).toEqual(buildMessages("surfaces", def, fixtures)[1]);
  });
  it("gives the HTML side a system message that is exactly the block", () => {
    const m = buildMessages("html", def, fixtures, undefined, skill);
    expect(m).toHaveLength(2);
    expect(m[0]).toEqual({ role: "system", content: skill.block });
    expect(m[1]).toEqual(buildMessages("html", def, fixtures)[0]);
  });
  it("is the same block, byte for byte, on both sides", () => {
    const shipped = shippedPrompt(def.catalog);
    const surfaces = system(buildMessages("surfaces", def, fixtures, undefined, skill))!.slice(shipped.length + 2);
    const html = system(buildMessages("html", def, fixtures, undefined, skill))!;
    expect(surfaces).toBe(html);
    expect(Buffer.from(surfaces).equals(Buffer.from(html))).toBe(true);
  });
  it("leaves the other side alone with --skill-sides", () => {
    const onlySurfaces = loadSkill(skillFile(), ["surfaces"]);
    expect(buildMessages("html", def, fixtures, undefined, onlySurfaces)).toEqual(buildMessages("html", def, fixtures));
    expect(system(buildMessages("surfaces", def, fixtures, undefined, onlySurfaces))).toContain(onlySurfaces.block);
    const onlyHtml = loadSkill(skillFile(), ["html"]);
    expect(buildMessages("surfaces", def, fixtures, undefined, onlyHtml)).toEqual(buildMessages("surfaces", def, fixtures));
    expect(system(buildMessages("html", def, fixtures, undefined, onlyHtml))).toBe(onlyHtml.block);
  });
  it("is carried by edit messages and by a retry built on them", () => {
    for (const side of ["surfaces", "html"] as const) {
      const edit = editMessages(side, def, fixtures, ["the first reply"], "edit", undefined, skill);
      expect(system(edit)!.endsWith(skill.block)).toBe(true);
      expect(edit.filter((m) => m.role === "system")).toHaveLength(1);
      expect(edit.slice(system(edit) ? 1 : 0).map((m) => m.role)).toEqual(["user", "assistant", "user"]);
      // The runner's retry appends to the same list, so the system message goes with it.
      const retry = [...edit, { role: "assistant" as const, content: "x" }, { role: "user" as const, content: "fix it" }];
      expect(retry[0]).toEqual(edit[0]);
      expect(editMessages(side, def, fixtures, ["the first reply"], "edit")).toEqual(side === "html" ? edit.slice(1) : [{ role: "system", content: shippedPrompt(def.catalog) }, ...edit.slice(1)]);
    }
  });
  it("systemWithSkill says the same thing as the messages", () => {
    const shipped = shippedPrompt(def.catalog);
    expect(systemWithSkill("surfaces", shipped, skill)).toBe(system(buildMessages("surfaces", def, fixtures, undefined, skill)));
    expect(systemWithSkill("html", undefined, skill)).toBe(skill.block);
    expect(systemWithSkill("html", undefined, undefined)).toBeUndefined();
  });
});

describe("what the CLI is given", () => {
  const skill = loadSkill(skillFile());
  it("hands the block to --system-prompt for the HTML side, where it used to be empty", () => {
    const html = splitMessages(buildMessages("html", def, fixtures, undefined, skill));
    expect(html.system).toBe(skill.block);
    const args = buildArgs({ model: "claude-sonnet-5-5", systemPrompt: html.system ?? "" });
    expect(args[args.indexOf("--system-prompt") + 1]).toBe(skill.block);
    expect(splitMessages(buildMessages("html", def, fixtures)).system).toBeUndefined();
  });
  it("hands the shipped prompt and then the block for the Surfaces side", () => {
    const surfaces = splitMessages(buildMessages("surfaces", def, fixtures, undefined, skill));
    expect(surfaces.system).toBe(`${shippedPrompt(def.catalog)}\n\n${skill.block}`);
    const args = buildArgs({ model: "claude-haiku-5-5", systemPrompt: surfaces.system! });
    expect(args[args.indexOf("--system-prompt") + 1]).toBe(surfaces.system);
  });
});

describe("the record", () => {
  it("is null with no skill and otherwise matches the text", () => {
    expect(skillRecord(undefined)).toBeNull();
    const s = loadSkill(skillFile(), ["surfaces", "html"]);
    const r = skillRecord(s) as Record<string, unknown>;
    expect(r).toEqual({ file: s.file, sides: ["surfaces", "html"], bodyChars: s.body.length, bodySha256: sha(s.body), note: ONE_SHOT_NOTE, blockChars: s.block.length, blockSha256: sha(s.block), placement: SKILL_PLACEMENT });
    expect(path.isAbsolute(r.file as string)).toBe(true);
    // The hash is of what is sent: the HTML side's whole system message.
    expect(sha(system(buildMessages("html", def, fixtures, undefined, s))!)).toBe(r.blockSha256);
  });
  it("lists the options the run was started with", () => {
    expect(optionsRecord({ models: ["m"], sides: ["html"], evals: ["e1"], runs: [1], maxTokens: 9, turns: "build", retry: true, reader: "strict" }, "claude-code", "holdout2")).toEqual({ route: "claude-code", set: "holdout2", retry: true, reader: "strict", turns: "build", models: ["m"], sides: ["html"], evals: ["e1"], runs: [1], maxTokens: 9 });
    expect(optionsRecord({ models: [], sides: [], evals: [], runs: [], maxTokens: 1 }, "gateway", "main")).toMatchObject({ retry: false, reader: defaultReader(), turns: "both" });
  });
});

describe("estimate", () => {
  const skill = loadSkill(skillFile("# Big\n\n" + "word ".repeat(4000)));
  const base = { chains: plan({ models: ["claude-sonnet-5-5"], sides: ["html", "surfaces"], evals: ["e1"], runs: [1] }), fixtures, turns: "build" as const, maxTokens: 40000 };
  it("prices the skill on the sides that get it", () => {
    const off = estimate(base);
    const on = estimate({ ...base, skill });
    expect(on.rows["claude-sonnet-5-5 / html"]!.expected).toBeGreaterThan(off.rows["claude-sonnet-5-5 / html"]!.expected);
    expect(on.rows["claude-sonnet-5-5 / surfaces"]!.ceiling).toBeGreaterThan(off.rows["claude-sonnet-5-5 / surfaces"]!.ceiling);
    const htmlOnly = estimate({ ...base, skill: { ...skill, sides: ["html"] } });
    expect(htmlOnly.rows["claude-sonnet-5-5 / surfaces"]).toEqual(off.rows["claude-sonnet-5-5 / surfaces"]);
    expect(htmlOnly.rows["claude-sonnet-5-5 / html"]).toEqual(on.rows["claude-sonnet-5-5 / html"]);
  });
});

describe("a run with a skill (fake model)", () => {
  const skill = loadSkill(skillFile());
  const slip: Validity = { valid: false, slips: [{ message: 0, path: "/x", text: "broken", scope: "component" }] };
  it("sends the skill on every call of both sides: build, edit and the retry", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "bench-skill-"));
    const ledger = new Ledger(path.join(dir, "ledger.jsonl"), 100);
    const model = new FakeModel(ledger);
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ["e1"], runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, secrets: {} as never, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "j", turns: "both", retry: true, skill,
      surfacesReader: (_d, _e, reply) => (reply.includes('"Nope"') ? slip : { valid: true, slips: [] }), htmlLoad: async (html) => (html.includes("fake first answer broke") ? { uncaught: ["fake first answer broke"], consoleErrors: [], text: "Loading…" } : { uncaught: [], consoleErrors: [], text: "Monthly report\nRevenue is up 12% on last month, led by the north region.\nTop items: coffee, tea." }) };
    model.failFirst = "both";
    await new Bench(options, model, ledger, new Store(path.join(dir, "calls.json")), () => undefined).generate();
    expect(model.requests.filter((r) => r.id.endsWith("~retry")).length).toBeGreaterThan(0);
    expect(model.requests.filter((r) => r.id.includes("-edit-")).length).toBeGreaterThan(0);
    const shipped = shippedPrompt(def.catalog);
    for (const r of model.requests) {
      const sys = r.messages.filter((m) => m.role === "system");
      expect(sys).toHaveLength(1);
      expect(r.messages[0]!.role).toBe("system");
      const text = sys[0]!.content as string;
      expect(text.endsWith(skill.block)).toBe(true);
      expect(text).toBe(r.id.startsWith("html") ? skill.block : `${shipped}\n\n${skill.block}`);
    }
  });
});
