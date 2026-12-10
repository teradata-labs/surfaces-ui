import { type Story, type StoryProblem, parseStory } from "./schema.js";

/**
 * One change to a story at a JSON pointer: set a value, insert into a list, or remove. The agent's `edit_story` tool
 * and every control in the panels make changes this way, so each change is one step to undo.
 */
export type StoryEdit =
  | { op: "set"; path: string; value: unknown }
  | { op: "insert"; path: string; value: unknown }
  | { op: "remove"; path: string };

function segments(path: string): string[] {
  if (path === "" || path === "/") return [];
  if (!path.startsWith("/")) throw new Error(`"${path}" is not a JSON pointer: start it with /`);
  return path.slice(1).split("/").map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function applyOne(root: unknown, edit: StoryEdit): unknown {
  const keys = segments(edit.path);
  if (keys.length === 0) {
    if (edit.op === "set") return structuredClone(edit.value);
    throw new Error("Only set may change the whole story");
  }
  const copy = structuredClone(root) as Record<string, unknown>;
  let node: unknown = copy;
  for (const key of keys.slice(0, -1)) {
    const next = Array.isArray(node) ? node[Number(key)] : (node as Record<string, unknown> | undefined)?.[key];
    if (next === undefined || next === null || typeof next !== "object") throw new Error(`Nothing at ${edit.path}`);
    node = next;
  }
  const last = keys.at(-1)!;
  if (Array.isArray(node)) {
    const index = last === "-" ? node.length : Number(last);
    if (!Number.isInteger(index) || index < 0 || index > node.length) throw new Error(`No item ${last} at ${edit.path}`);
    if (edit.op === "insert") node.splice(index, 0, structuredClone(edit.value));
    else if (edit.op === "remove") {
      if (index >= node.length) throw new Error(`No item ${last} at ${edit.path}`);
      node.splice(index, 1);
    } else {
      if (index >= node.length) throw new Error(`No item ${last} at ${edit.path}`);
      node[index] = structuredClone(edit.value);
    }
  } else {
    const object = node as Record<string, unknown>;
    if (edit.op === "remove") delete object[last];
    else object[last] = structuredClone(edit.value);
  }
  return copy;
}

/** Applies edits in order and checks the result; nothing changes unless every edit applies and the story is valid. */
export function applyEdits(story: Story, edits: StoryEdit[]): { story: Story } | { problems: StoryProblem[] } {
  let next: unknown = story;
  for (const [i, edit] of edits.entries()) {
    try {
      next = applyOne(next, edit);
    } catch (error) {
      return { problems: [{ path: edit.path, message: `edit ${i + 1}: ${(error as Error).message}` }] };
    }
  }
  return parseStory(next);
}

/** Reads the value at a JSON pointer, or undefined. */
export function valueAt(story: Story, path: string): unknown {
  let node: unknown = story;
  for (const key of segments(path)) {
    if (node === null || typeof node !== "object") return undefined;
    node = Array.isArray(node) ? node[Number(key)] : (node as Record<string, unknown>)[key];
  }
  return node;
}
