import { readFileSync } from "node:fs";
import type { EvalDef } from "./evals.ts";
import { type Fixtures, tableForPrompt } from "./fixtures.ts";
import type { Message } from "./gateway.ts";
import { tableSpec } from "./tables.ts";

export const JUDGE_MODEL = "gemini-2.5-pro";
export const CRITERIA = ["task_fit", "data_fidelity", "visual_design", "usability", "polish"] as const;

/** The fixed rubric. The same text goes to the judge for every page, whichever side or model made it. */
export const RUBRIC = `You are grading a web page that an AI model made from a short brief. You are given the brief, the page as a screenshot at 1440 pixels wide, the source the model wrote, and the data the page was meant to show. You do not know which tool or model made it. Grade only what you can see and read.

Score each criterion from 1 to 5 (whole numbers):
- task_fit: does the page do what the brief asked, with every element it named present and working as far as you can tell from the source? 1 = most of the brief is missing, 3 = about half, 5 = all of it.
- data_fidelity: are the numbers, names and labels on the page consistent with the data given, with nothing invented, and is the data shown in a way that is not misleading? 1 = mostly invented or wrong, 3 = some made-up or unchecked figures, 5 = faithful.
- visual_design: hierarchy, spacing, alignment, readable type, restrained colour, charts that suit their data. 1 = cluttered or broken, 3 = plain but fine, 5 = clean and professional. A pie chart or a chart with two value scales loses a point.
- usability: would a person find their way around and get the task done: clear labels, sensible controls, feedback, states. 1 = confusing, 5 = effortless.
- polish: no broken or empty regions, no overlapping or clipped text, no horizontal scrolling at this width, no raw errors or placeholder text.

Then give overall, a whole number from 1 to 5 for the page as a whole (not an average).

Reply with JSON only, no other text, in exactly this shape:
{"task_fit":{"score":0,"why":""},"data_fidelity":{"score":0,"why":""},"visual_design":{"score":0,"why":""},"usability":{"score":0,"why":""},"polish":{"score":0,"why":""},"overall":0,"summary":""}
Keep each "why" and the summary to one sentence.`;

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, Math.floor(max * 0.7))}\n... [${text.length - max} characters left out] ...\n${text.slice(-Math.floor(max * 0.3))}`);

/** A few rows of each table, with its size: enough to check the page's figures without sending a whole data set to the judge. */
export function dataForJudge(def: EvalDef, fixtures: Fixtures, rows = 25): string {
  return def.tables
    .map((name) => {
      const all = fixtures[name]!.rows;
      return `${tableForPrompt(tableSpec(name), all.slice(0, rows)).replace(/ rows:\n/, ` rows (first ${Math.min(rows, all.length)} of ${all.length} shown):\n`)}`;
    })
    .join("\n");
}

export interface JudgeInput {
  def: EvalDef;
  turn: "build" | "edit";
  request: string;
  source: string;
  screenshotFile?: string;
  fixtures: Fixtures;
}

export function judgeMessages(input: JudgeInput): Message[] {
  const text = `${RUBRIC}\n\n--- Brief${input.turn === "edit" ? " (the page was then changed by the follow-up request or requests below)" : ""} ---\n${input.def.build}${input.turn === "edit" ? `\n\nFollow-up request(s):\n${input.request}` : ""}\n\n--- Data the page was meant to show ---\n${dataForJudge(input.def, input.fixtures)}\n\n--- The page's source ---\n${clip(input.source, 24_000)}\n\n--- The screenshot follows ---`;
  const parts: Message["content"] = [{ type: "text", text }];
  if (input.screenshotFile) parts.push({ type: "image", mediaType: "image/jpeg", base64: readFileSync(input.screenshotFile).toString("base64") });
  else parts.push({ type: "text", text: "(The page did not draw, so there is no screenshot. Score it from the source alone and give polish 1.)" });
  return [{ role: "user", content: parts }];
}

export interface Judged {
  scores: Record<string, number>;
  overall: number;
  summary: string;
}

/** Reads the judge's JSON: tolerant of a code fence around it, strict about the scores (whole numbers 1 to 5). */
export function parseJudge(text: string): Judged {
  const body = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("The judge's reply holds no JSON.");
  const json = JSON.parse(body.slice(start, end + 1)) as Record<string, unknown>;
  const whole = (v: unknown, name: string) => {
    const n = typeof v === "object" && v !== null ? (v as { score?: unknown }).score : v;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 5) throw new Error(`The judge gave ${name} no score from 1 to 5.`);
    return n;
  };
  const scores = Object.fromEntries(CRITERIA.map((k) => [k, whole(json[k], k)]));
  return { scores, overall: whole(json.overall, "overall"), summary: typeof json.summary === "string" ? json.summary.slice(0, 300) : "" };
}
