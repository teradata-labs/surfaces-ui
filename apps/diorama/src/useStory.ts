import { useMemo, useRef, useState } from "react";
import type { StoryStore } from "./agent/storyAgent.js";
import { type StoryEdit, applyEdits } from "./story/edit.js";
import { type Story, parseStory } from "./story/schema.js";

const KEY = "diorama.story.v1";
const LIMIT = 80;

interface History {
  past: { story: Story; note: string }[];
  present: Story;
  note: string;
  future: { story: Story; note: string }[];
}

/** Reads the story kept in this browser, if it still fits the schema. */
function saved(): Story | undefined {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) return undefined;
    const parsed = parseStory(JSON.parse(text));
    return "story" in parsed ? parsed.story : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The one story, with undo and redo. People (through the panels) and the agent (through `store`) change it the same
 * way, so either can be undone. Changes from one control in quick succession (a slider being dragged) merge into one
 * step. Kept in the browser.
 */
export function useStory(first: () => Story) {
  const [history, setHistory] = useState<History>(() => ({ past: [], present: saved() ?? first(), note: "Start", future: [] }));
  const ref = useRef(history);
  ref.current = history;
  const lastMerge = useRef<{ key: string; at: number } | undefined>(undefined);

  const commit = (story: Story, note: string, mergeKey?: string) => {
    const now = Date.now();
    const merge = mergeKey && lastMerge.current?.key === mergeKey && now - lastMerge.current.at < 1200;
    lastMerge.current = mergeKey ? { key: mergeKey, at: now } : undefined;
    const prev = ref.current;
    const next: History = merge
      ? { ...prev, present: story, future: [] }
      : { past: [...prev.past, { story: prev.present, note: prev.note }].slice(-LIMIT), present: story, note, future: [] };
    ref.current = next;
    setHistory(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(story));
    } catch {
      // A full or blocked storage only means the story is not kept across visits.
    }
  };

  const api = useMemo(() => {
    const store: StoryStore = { get: () => ref.current.present, set: (story, note) => commit(story, note) };
    return {
      store,
      /** Applies edits from a control; returns the problem text when the result would not be a valid story. */
      edit(edits: StoryEdit[], note: string, mergeKey?: string): string | undefined {
        const done = applyEdits(ref.current.present, edits);
        if ("problems" in done) return done.problems.map((p) => p.message).join("; ");
        commit(done.story, note, mergeKey);
        return undefined;
      },
      replace(story: Story, note: string) {
        commit(story, note);
      },
      undo() {
        const prev = ref.current;
        const last = prev.past.at(-1);
        if (!last) return;
        const next = { past: prev.past.slice(0, -1), present: last.story, note: last.note, future: [{ story: prev.present, note: prev.note }, ...prev.future] };
        ref.current = next;
        lastMerge.current = undefined;
        setHistory(next);
      },
      redo() {
        const prev = ref.current;
        const [first, ...rest] = prev.future;
        if (!first) return;
        const next = { past: [...prev.past, { story: prev.present, note: prev.note }], present: first.story, note: first.note, future: rest };
        ref.current = next;
        lastMerge.current = undefined;
        setHistory(next);
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    story: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undoNote: history.note,
    redoNote: history.future[0]?.note,
    ...api,
  };
}
