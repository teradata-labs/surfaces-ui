import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Usage, CostSource } from "./cost.ts";
import type { DocsUse } from "./docs.ts";
import type { Slip } from "./validate.ts";

import type { Turn } from "./turns.ts";
export type { Turn } from "./turns.ts";
export type RecordSide = "surfaces" | "html" | "elements" | "live";

export interface Validity {
  /** Surfaces: parsed, every message passed the package's validator, and a root exists. HTML: a complete document that parses. */
  valid: boolean;
  /** Surfaces: problems the validator or reducer reported. */
  slips?: Slip[];
  parseError?: string;
  /** Surfaces: which reader judged this reply (`library`, the shipped forgiving one, or `strict`), what it repaired, and whether the strict reader would have accepted the same reply. */
  reader?: "library" | "strict";
  repairs?: string[];
  strictValid?: boolean;
  proseOutside?: boolean;
  unfenced?: boolean;
  /** HTML: whole-document facts. */
  html?: { complete: boolean; hasDoctype: boolean; htmlClosed: boolean; scriptsBalanced: boolean; jsSyntaxErrors: number; externalHosts: string[]; bytes: number };
}

export interface RenderResult {
  rendered: boolean;
  screenshot?: string;
  consoleErrors: number;
  failedRequests: number;
  notices: string[];
  alerts: string[];
  /** axe WCAG 2.2 A and AA violations: rules and nodes. */
  axeRules: number;
  axeNodes: number;
  axeSerious: number;
  checks: { id: string; label: string; pass: boolean }[];
  /** Checks that passed at an earlier step of a chain and fail now, as `turn.id`. */
  regressions?: { count: number; ids: string[] };
  overflowX: boolean;
  height: number;
  probe: unknown;
  /** The name of every component on the surface that was drawn, one entry per component placed (Surfaces sides only): what the choice set's checks read. */
  components?: string[];
}

export interface JudgeResult {
  model: string;
  scores: Record<string, number>;
  overall: number;
  summary: string;
  usd?: number;
  error?: string;
}

export interface LiveResult {
  statements: number;
  failed: number;
  errors: string[];
  sqlMs: number;
  /** Statements that were the engine's own catalog lookups, left out of the counts above. */
  catalog: number;
  /** Which tables the page queried: the shaped views or the base tables (the mode of the run; never the database name). */
  tables?: "shaped" | "base";
}

export interface CallRecord {
  id: string;
  side: RecordSide;
  model: string;
  eval: string;
  turn: Turn;
  run: number;
  maxTokens: number;
  status: "ok" | "error";
  error?: string;
  usage?: Usage;
  usd?: number;
  costSource?: CostSource;
  seconds?: number;
  answeredBy?: string;
  finish?: string | null;
  attempts?: number;
  /** The reply, relative to the work folder. */
  rawFile?: string;
  validity?: Validity;
  render?: RenderResult;
  judge?: JudgeResult;
  live?: LiveResult;
  /** Use by a model other than the one asked for (headless Claude Code can make a title or summary call): harness overhead, not the eval. */
  /** The reply reached the output limit and Claude Code continued it this many times; the text is the pieces joined. */
  continued?: number;
  overhead?: { model: string; usd: number; tokens: number }[];
  /** Docs mode (Surfaces side): the calls of the component-docs tool and what their results added; absent when the mode is off. */
  docs?: DocsUse;
  /**
   * Set when one retry was considered. A record with a retry is the answer AFTER it: `usage`, `usd` and `seconds` are the first
   * call and the retry added together, `rawFile` is the retry's reply (the conversation goes on from it). The first answer is
   * kept as its own record, `<id>~first` (`firstOf` names this one), so it is drawn and checked like any page.
   */
  retry?: {
    happened: boolean;
    trigger?: "validation" | "script-error" | "console-error" | "blank" | "patch" | "sql-error";
    reason?: string;
    /** The message sent. */
    message?: string;
    /** The retry call failed at the gateway: the first answer stands. */
    error?: string;
    /** What the retry alone cost. */
    usd?: number;
    seconds?: number;
    usage?: Usage;
  };
  /** On a first-answer record: the id of the record that holds the answer after the retry. */
  firstOf?: string;
  at: string;
}

export const firstId = (id: string) => `${id}~first`;
/** The calls to compare: the answers after any retry, without the first-answer records kept beside them. */
export const finals = (calls: CallRecord[]) => calls.filter((c) => !c.firstOf);
/** The first answer to each of these calls: its own record when it was retried, else the call itself. */
export const firstAnswers = (all: CallRecord[], of: CallRecord[] = finals(all)) => of.map((c) => (c.retry?.happened ? all.find((x) => x.id === firstId(c.id)) ?? c : c));

export const callId = (side: RecordSide, model: string, evalId: string, turn: Turn, run: number) => `${side}-${model}-${evalId}-${turn}-r${run}`;

/** The calls of one label, in one JSON file written whole each time (a killed run never leaves half a file). */
export class Store {
  calls: CallRecord[] = [];
  readonly file: string;
  /** Applied to the text of the file on every write: the run's secrets (and the account's database name) never reach results. */
  private readonly scrub: (text: string) => string;
  constructor(file: string, scrub: (text: string) => string = (t) => t) {
    this.file = file;
    this.scrub = scrub;
    if (existsSync(file)) this.calls = JSON.parse(readFileSync(file, "utf8")) as CallRecord[];
  }
  get(id: string): CallRecord | undefined {
    return this.calls.find((c) => c.id === id);
  }
  put(record: CallRecord) {
    const at = this.calls.findIndex((c) => c.id === record.id);
    if (at >= 0) this.calls[at] = record;
    else this.calls.push(record);
    this.save();
  }
  save() {
    mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    writeFileSync(temp, this.scrub(`${JSON.stringify(this.calls, null, 1)}\n`));
    renameSync(temp, this.file);
  }
}
