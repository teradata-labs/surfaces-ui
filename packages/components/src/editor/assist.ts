import type { CodeLanguage } from "./languageNames.js";
import type { EditorProblem } from "./setup.js";

/** What an editor tells the one helping it about the code: its language, and for SQL the dialect and tables. */
export interface EditorAssistContext {
  language: CodeLanguage;
  /** SQL's dialect ("teradata", "duckdb"…). */
  dialect?: string;
  /** For SQL: the schema's tables and their column names, as the editor completes them. Names only, never values. */
  tables?: Record<string, string[]>;
}

/** An answer, with who gave it: shown beside it, as every agent's answer is. */
export interface AssistAnswer {
  text: string;
  /** Who answered ("Claude Sonnet 5.5", "Demo rules, not a model"). */
  by?: string;
}

/** The text an answer puts in the editor, and what was done. With no `code` nothing is changed, and `text` says why. */
export interface AssistChange extends AssistAnswer {
  code?: string;
}

/**
 * Help an editor asks for: text to carry on with, a fix for a problem, an explanation. Each is optional, each is a
 * plain function, and the editor never knows what answers it. `agentEditorAssist(backend)` in `@surfaces-ui/chat` makes
 * one from any `AgentBackend`; a host can write its own over any model or service.
 *
 * Nothing it answers is run, and nothing is put in the text until a person says so: a suggestion is shown greyed until
 * Tab takes it, and a fix or a rewrite is made only when the person presses Fix or Write, as one change that one undo
 * takes back.
 */
export interface EditorAssist {
  /**
   * What to type next at the cursor, given the text before and after it. Asked after a pause in typing; the signal is
   * aborted when the person types again. An empty `text` offers nothing.
   */
  complete?(request: EditorAssistContext & { before: string; after: string }, signal: AbortSignal): Promise<AssistAnswer>;
  /** The whole text with `problem` fixed, and in `text` what was changed, in a sentence. No `code` when it cannot be fixed. */
  fix?(request: EditorAssistContext & { code: string; problem: EditorProblem }, signal: AbortSignal): Promise<AssistChange>;
  /**
   * The whole text written, or rewritten, to what a person asked for in words ("orders by channel last month",
   * "add a filter on status"), and in `text` what was done, in a sentence. `code` is what is there now, empty at first.
   * An answer with no `code` says in `text` why it cannot be written: shown as an answer, with nothing changed.
   */
  write?(request: EditorAssistContext & { code: string; instruction: string }, signal: AbortSignal): Promise<AssistChange>;
  /** What the code (or the part of it selected) does, in a few plain sentences. */
  explain?(request: EditorAssistContext & { code: string; selected?: string }, signal: AbortSignal): Promise<AssistAnswer>;
}

/** How far a suggestion may reach: this much text before the cursor and after it is sent. */
export const ASSIST_BEFORE = 6000;
export const ASSIST_AFTER = 2000;
/** How long typing must pause before a suggestion is asked for, in ms. */
export const ASSIST_PAUSE = 700;
