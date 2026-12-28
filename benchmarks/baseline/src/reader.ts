import * as agentLibrary from "@surfaces-ui/agent";
// The forgiving reader is in the library from the polish branch on. On a checkout without it this module still loads, so the
// sides that never read A2UI (html, elements) run; the Surfaces side then needs `--retry-reader strict`.
interface ReplyProblem { code: string; surfaceId: string; path: string; message: string }
const missing = (name: string) => (): never => { throw new Error(`@surfaces-ui/agent in this checkout has no ${name}: run the Surfaces side with --retry-reader strict.`); };
const lib = agentLibrary as unknown as Record<string, (...a: any[]) => any>;
const readMessages = lib.readMessages ?? missing("readMessages");
const repairRequest = lib.repairRequest ?? missing("repairRequest");
const replyProblems = lib.replyProblems ?? missing("replyProblems");
const turnText = lib.turnText ?? missing("turnText");
const withInstead = lib.withInstead ?? missing("withInstead");
import { type Surfaces, type SurfaceMessage, applyMessage } from "@surfaces-ui/spec";
import type { EvalDef } from "./evals.ts";
import type { Slip } from "./validate.ts";
import { catalogFor } from "./validate.ts";
import type { Validity } from "./store.ts";

/**
 * Which reader a Surfaces reply goes through before it is judged and drawn.
 * `library` is what a developer's app has by default: the shipped forgiving reader (`readMessages` from `@surfaces-ui/agent`: stray
 * closers and commas, comments, a byte order mark, a broken block followed by a complete one), then the catalog's own check, with a
 * component the catalog gives a replacement for drawn as that. `strict` is this harness's first reader (`replay`): the reply as written.
 */
export type ReaderKind = "library" | "strict";

export interface LibraryRead {
  surfaces: Surfaces;
  validity: Validity;
  /** What the shipped loop would tell the model: the problems that remain after reading. */
  problems: ReplyProblem[];
  /** What the reader repaired, as the sentences it gives. */
  repairs: string[];
}

const COMPONENT_PATH = /^\/(updateComponents|createSurface)\/components\//;

/** One reply, read by the library's reader and checked and applied on top of `start`. */
export function readReplyLibrary(kind: EvalDef["catalog"], reply: string, start: Surfaces = {}): LibraryRead {
  const catalog = catalogFor(kind);
  const read = readMessages(reply, { check: (m) => catalog.validateMessage(m) });
  const unread = read.problems.map((p) => p.message);
  const problems = replyProblems(read.messages, unread, catalog);
  const slips: Slip[] = [];
  let surfaces = start;
  read.messages.forEach((message, index) => {
    const issues = catalog.validateMessage(message);
    const real = issues.filter((i) => !i.instead && !i.dropped);
    for (const issue of real) slips.push({ message: index, path: issue.path, text: issue.message.slice(0, 240), scope: COMPONENT_PATH.test(issue.path) ? "component" : "message" });
    if (real.some((i) => !COMPONENT_PATH.test(i.path))) return;
    try {
      surfaces = applyMessage(surfaces, (real.length === 0 ? (withInstead(message, issues) ?? message) : message) as SurfaceMessage);
    } catch (error) {
      slips.push({ message: index, path: "/", text: (error instanceof Error ? error.message : String(error)).slice(0, 240), scope: "apply" });
      problems.push({ code: "INVALID_MESSAGE", surfaceId: "", path: "/", message: error instanceof Error ? error.message : String(error) });
    }
  });
  for (const text of unread) slips.push({ message: -1, path: "/", text: text.slice(0, 240), scope: "message" });
  const hasRoot = Object.values(surfaces).some((s) => Object.hasOwn(s.components, "root"));
  if (!hasRoot) {
    slips.push({ message: -1, path: "/", text: "No component has the id root.", scope: "apply" });
    if (problems.length === 0) problems.push({ code: "INVALID_MESSAGE", surfaceId: "", path: "/", message: "No component has the id root." });
  }
  const repairs = read.recoveries.map((r) => r.message);
  const validity: Validity = { valid: slips.length === 0, slips, proseOutside: read.prose.trim().length > 0, unfenced: read.blocks === 0, reader: "library", ...(repairs.length ? { repairs } : {}) };
  return { surfaces, validity, problems, repairs };
}

/** Each reply of a conversation in turn, each applied on top of what the ones before built. */
export function replayLibrary(def: EvalDef, replies: string[]): { surfaces: Surfaces; validity: Validity[]; reads: LibraryRead[] } {
  let surfaces: Surfaces = {};
  const reads: LibraryRead[] = [];
  for (const reply of replies) {
    const read = readReplyLibrary(def.catalog, reply, surfaces);
    surfaces = read.surfaces;
    reads.push(read);
  }
  return { surfaces, validity: reads.map((r) => r.validity), reads };
}

/**
 * What the shipped repair loop sends back: its own request text, the notes of what was repaired, and the problems that remain,
 * written by the library's `turnText` from the request `withRepair` builds (`repairRequest`), so the wording is the library's.
 */
export function libraryRetryMessage(read: Pick<LibraryRead, "problems" | "repairs">): string {
  return turnText(repairRequest({ surfaces: [] } as never, "", read.problems, read.repairs.map((message) => ({ code: "repair", message, where: "" }) as never)));
}
