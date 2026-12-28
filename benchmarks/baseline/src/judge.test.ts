import { describe, expect, it } from "vitest";
import { EVALS } from "./evals.ts";
import { syntheticFixtures } from "./fixtures.ts";
import { CRITERIA, JUDGE_MODEL, RUBRIC, dataForJudge, judgeMessages, parseJudge } from "./judge.ts";
import { DEFAULT_MODELS } from "./runner.ts";

const good = { task_fit: { score: 4, why: "a" }, data_fidelity: { score: 3, why: "b" }, visual_design: { score: 5, why: "c" }, usability: { score: 2, why: "d" }, polish: { score: 4, why: "e" }, overall: 4, summary: "fine" };

describe("judge", () => {
  it("is from a different vendor than every model under test", () => {
    expect(JUDGE_MODEL).toBe("gemini-2.5-pro");
    for (const m of [...DEFAULT_MODELS, "gpt-5.4"]) expect(m).not.toMatch(/gemini/i);
  });
  it("reads the scores, with or without a code fence", () => {
    expect(parseJudge(JSON.stringify(good))).toMatchObject({ overall: 4, scores: { task_fit: 4, usability: 2 } });
    expect(parseJudge(`\`\`\`json\n${JSON.stringify(good)}\n\`\`\``).overall).toBe(4);
    expect(parseJudge(`Sure!\n${JSON.stringify(good)}`).summary).toBe("fine");
  });
  it("refuses scores that are not whole numbers from 1 to 5, and replies with no JSON", () => {
    expect(() => parseJudge(JSON.stringify({ ...good, overall: 7 }))).toThrow(/overall/);
    expect(() => parseJudge(JSON.stringify({ ...good, task_fit: { score: 2.5 } }))).toThrow(/task_fit/);
    expect(() => parseJudge(JSON.stringify({ ...good, polish: undefined }))).toThrow(/polish/);
    expect(() => parseJudge("I cannot")).toThrow(/no JSON/);
  });
  it("sends one fixed rubric, the brief, a slice of the data, the source and the screenshot", () => {
    const fixtures = syntheticFixtures();
    const def = EVALS[5]!;
    const m = judgeMessages({ def, turn: "build", request: "", source: "SOURCE", fixtures });
    const text = (m[0]!.content as { type: string; text?: string }[])[0]!.text!;
    expect(text.startsWith(RUBRIC)).toBe(true);
    expect(text).toContain(def.build);
    expect(text).toContain("SOURCE");
    expect(text).toContain("first 25 of 1800 shown");
    for (const c of CRITERIA) expect(RUBRIC).toContain(c);
    expect(RUBRIC).toMatch(/pie chart/i);
    expect(dataForJudge(def, fixtures).length).toBeLessThan(20_000);
  });
});
