import type { AgentBackend } from "@surfaces-ui/agent";
import type { AssistAnswer, AssistChange, EditorAssist, EditorAssistContext } from "@surfaces-ui/components";

export interface AgentEditorAssistOptions {
  /** Which agent answers, when the backend has several. */
  agentId?: string;
  /** Which model answers, from the backend's own list. A small fast one suits suggestions. */
  model?: string;
  /** Leave out what this assist should not do: `{ complete: false }` keeps the editor quiet as you type. */
  complete?: boolean;
  fix?: boolean;
  explain?: boolean;
  write?: boolean;
}

/** One turn on a new session: the text the agent wrote and who wrote it. An error event is thrown in its own words. */
async function ask(backend: AgentBackend, text: string, signal: AbortSignal, options: AgentEditorAssistOptions): Promise<AssistAnswer> {
  let out = "";
  let by: string | undefined;
  for await (const event of backend.send({ input: { case: "text", value: text }, ...(options.agentId ? { agentId: options.agentId } : {}), ...(options.model ? { model: options.model } : {}) }, { signal })) {
    const e = event.event;
    if (e.case === "text") out += e.value.delta;
    else if (e.case === "done") by = e.value.generatedBy || undefined;
    else if (e.case === "error") throw new Error(e.value.message || "The agent could not answer.");
    if (signal.aborted) break;
  }
  return { text: out, ...(by ? { by } : {}) };
}

/** What the code is, said once at the top of each question. */
function about(context: EditorAssistContext): string {
  const lines = [`Language: ${context.language}${context.dialect ? ` (${context.dialect} dialect)` : ""}.`];
  const tables = Object.entries(context.tables ?? {}).slice(0, 60);
  if (tables.length) lines.push("Tables and their columns:", ...tables.map(([table, columns]) => `- ${table}(${columns.slice(0, 80).join(", ")})`));
  return lines.join("\n");
}

/** The first fenced block's contents, or the whole text when there is none. */
export function fenced(text: string): { code: string; rest: string } | undefined {
  const match = /```[^\n`]*\n([\s\S]*?)\n?```/.exec(text);
  if (!match) return undefined;
  return { code: match[1]!, rest: (text.slice(0, match.index) + text.slice(match.index + match[0].length)).trim() };
}

/** A suggestion as a model writes it, made into text to insert: no fence, no repeat of what is before the cursor. */
export function suggestionText(answer: string, before: string): string {
  let text = fenced(answer)?.code ?? answer;
  // A model that echoes the line it was given adds only what comes after it.
  const line = before.split("\n").pop() ?? "";
  if (line.trim() && text.startsWith(line)) text = text.slice(line.length);
  // Short and sure: a few lines at most, and nothing after a blank line.
  return text.split(/\n\s*\n/)[0]!.split("\n").slice(0, 6).join("\n").replace(/\s+$/, "");
}

/** An answer as a change to `before`: its fenced code, or its words alone when it wrote none (it cannot be written from these tables). */
function change(answer: AssistAnswer, before: string): AssistChange {
  const by = answer.by ? { by: answer.by } : {};
  const found = fenced(answer.text);
  if (!found) {
    const text = answer.text.trim();
    if (!text) throw new Error("The agent's answer was empty, so nothing was changed.");
    return { text, ...by };
  }
  // The code as it was written ends as it did: a fence drops the last line break.
  const code = before.endsWith("\n") && !found.code.endsWith("\n") ? `${found.code}\n` : found.code;
  return { code, text: found.rest, ...by };
}

const CURSOR = "<CURSOR/>";

/**
 * Help for `CodeEditor` and `SqlEditor` from any `AgentBackend`: each question is one turn on a new session, and each
 * answer says who gave it (`done.generatedBy`). Nothing is run; the editor shows what came back and a person takes it.
 *
 * Each question carries all it needs (what to do, the tables, the code), so give it a backend of its own with a short
 * system prompt and no tools. An agent made for something else, such as one that builds pages, sends its whole prompt
 * and every tool's description with each question, which can be a hundred times the question itself.
 *
 * Suggestions ask a turn after each pause in typing, so they cost a call each: give a small, fast `model`, or
 * `complete: false` to keep only Write, Fix and Explain.
 */
export function agentEditorAssist(backend: AgentBackend, options: AgentEditorAssistOptions = {}): EditorAssist {
  const assist: EditorAssist = {};
  if (options.complete !== false)
    assist.complete = async (request, signal) => {
      const answer = await ask(
        backend,
        [
          "Continue the code at the cursor. Reply with only the text to insert there: no explanation, no code fence, nothing already written before or after the cursor. Reply with nothing when nothing fits.",
          about(request),
          `${request.before}${CURSOR}${request.after}`,
        ].join("\n\n"),
        signal,
        options,
      );
      return { ...answer, text: suggestionText(answer.text, request.before) };
    };
  if (options.fix !== false)
    assist.fix = async (request, signal) => {
      const where = request.problem.line ? ` at line ${request.problem.line}${request.problem.column ? `, column ${request.problem.column}` : ""}` : "";
      const answer = await ask(
        backend,
        [
          `Fix this problem${where}: ${request.problem.message}`,
          "Change as little as you can. Reply with the whole corrected code in one fenced block, then one plain sentence saying what you changed.",
          about(request),
          "```\n" + request.code + "\n```",
        ].join("\n\n"),
        signal,
        options,
      );
      return change(answer, request.code);
    };
  if (options.write !== false)
    assist.write = async (request, signal) => {
      const empty = !request.code.trim();
      const answer = await ask(
        backend,
        [
          empty ? `Write this: ${request.instruction}` : `Change the code below as asked: ${request.instruction}`,
          `Reply with the whole ${empty ? "" : "changed "}code in one fenced block, then one plain sentence saying what you ${empty ? "wrote" : "changed"}. Use only the tables and columns listed; if what is asked cannot be written from them, say so and write no code.`,
          about(request),
          ...(empty ? [] : ["```\n" + request.code + "\n```"]),
        ].join("\n\n"),
        signal,
        options,
      );
      return change(answer, request.code);
    };
  if (options.explain !== false)
    assist.explain = (request, signal) =>
      ask(
        backend,
        [
          request.selected ? "Explain what the selected part of this code does, in a few plain sentences." : "Explain what this code does, in a few plain sentences.",
          "Say what it reads, what it works out and what it gives back. No headings, no code.",
          about(request),
          "```\n" + request.code + "\n```",
          ...(request.selected ? ["The selected part:", "```\n" + request.selected + "\n```"] : []),
        ].join("\n\n"),
        signal,
        options,
      );
  return assist;
}
