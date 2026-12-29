import type { Validity } from "./store.ts";

/**
 * One retry, in the same conversation, when the first answer is plainly broken. The rule is fixed per side and never looks at
 * the required-element checks: a page that is complete and merely lacks something is not retried, as nothing told a developer
 * it was wrong. At most one retry is made per call; a retry that is also broken is kept as it is.
 */
export type RetryTrigger = "validation" | "script-error" | "console-error" | "blank" | "patch" | "sql-error";

export interface Retry {
  trigger: RetryTrigger;
  /** The text sent as the next user message. */
  message: string;
  /** A short why, for the report. */
  reason: string;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Surfaces: retried when the reply fails validation (as the reader in use judges it). The message is the validator's own words, once. */
export function surfacesRetry(validity: Pick<Validity, "valid" | "slips" | "parseError">): Retry | undefined {
  if (validity.valid) return undefined;
  const lines: string[] = [];
  if (validity.parseError) lines.push(validity.parseError);
  for (const s of (validity.slips ?? []).slice(0, 20)) lines.push(`${s.path && s.path !== "/" ? `${s.path}: ` : ""}${s.text}`);
  const more = (validity.slips?.length ?? 0) - 20;
  if (more > 0) lines.push(`(${more} more)`);
  if (lines.length === 0) lines.push("The reply did not make a surface.");
  return {
    trigger: "validation",
    reason: clip(lines[0]!, 140),
    message: `Your reply did not pass validation. The validator said:\n${lines.map((l) => `- ${l}`).join("\n")}\n\nYou may send only the components you change (an updateComponents message): they are applied to the page as it was drawn. Reply with the corrected messages.`,
  };
}

/** What a page did as it loaded: uncaught script errors, `console.error` lines, and the text it drew. */
export interface LoadReport {
  uncaught: string[];
  consoleErrors: string[];
  text: string;
}

/** True when the page drew no more than a loading message (or nothing). */
export function drewBlank(text: string): boolean {
  const rest = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^(loading|please wait|fetching|one moment)\b[^.]{0,40}$/i.test(l))
    .join(" ");
  return rest.length < 40;
}

/** HTML: retried when the page throws an uncaught script error, logs a console error as it loads, or draws blank. Checked in that order. */
export function htmlRetry(load: LoadReport): Retry | undefined {
  const errors = (xs: string[]) => [...new Set(xs.map((x) => clip(x.replace(/\s+/g, " ").trim(), 240)))].slice(0, 5);
  const reply = "reply with the corrected complete file";
  if (load.uncaught.length > 0) {
    const list = errors(load.uncaught);
    return { trigger: "script-error", reason: list[0]!, message: `The page threw: ${list.join("; ")}; ${reply}.` };
  }
  if (load.consoleErrors.length > 0) {
    const list = errors(load.consoleErrors);
    return { trigger: "console-error", reason: list[0]!, message: `The page logged errors to the console as it loaded: ${list.join("; ")}; ${reply}.` };
  }
  if (drewBlank(load.text)) return { trigger: "blank", reason: "drew nothing beyond a loading message", message: `The page drew nothing beyond a loading message; ${reply}.` };
  return undefined;
}

/** HTML patch edits: retried when a change could not be applied, with what an editor's replace tool would have said. Nothing of the reply was applied. */
export function patchRetry(failed: string[] | undefined): Retry | undefined {
  if (!failed?.length) return undefined;
  return { trigger: "patch", reason: clip(failed[0]!, 140), message: `Your changes were not applied:\n${failed.slice(0, 8).map((f) => `- ${f}`).join("\n")}\n\nThe file is as it was before this reply. Reply with all of the changes again, corrected.` };
}

/**
 * The live-query track: retried when the drawn page ran Teradata statements and some were refused. The message quotes the distinct
 * errors the database gave (already redacted and shortened by the harness's connection) and asks for corrected messages.
 */
export function sqlRetry(live: { statements: number; failed: number; errors: string[] }): Retry | undefined {
  if (live.failed === 0 || live.errors.length === 0) return undefined;
  const list = live.errors.map((e) => clip(e.replace(/\s+/g, " ").trim(), 300));
  return {
    trigger: "sql-error",
    reason: list[0]!,
    message: `The page ran ${live.statements} Teradata statement${live.statements === 1 ? "" : "s"} and ${live.failed} failed. Teradata said:\n${list.map((e) => `- ${e}`).join("\n")}\n\nYou may send only the components you change (an updateComponents message): they are applied to the page as it was drawn. Reply with the corrected messages.`,
  };
}
