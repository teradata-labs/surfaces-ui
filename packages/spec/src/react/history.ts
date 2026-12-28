import { useEffect, useRef, useState } from "react";

const STEPS = 100;

/** True where a key is the words' own: a field, or words being typed over in place. */
const inWords = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/**
 * Undo and redo for a document an editor is given and tells its host about: every change made through `change` can
 * be taken back and put back, a hundred deep. A new change after an undo lets go of what was undone. The keys
 * people expect work while the editor (`within`, a CSS selector) or nothing at all has the keyboard: Cmd or Ctrl+Z,
 * and Shift+Cmd+Z or Ctrl+Y. In a field the keys are the field's own.
 *
 * `also` is a second thing the editor changes that the host keeps apart from the document (the rows a document
 * keeps): a change to it made through `changeAlso` is one step in the same history, so Undo takes back a table
 * that was added, a step that was set or rows that were read again, in the order things were done.
 */
export function useHistory<T, D = never>(now: T, tell: (next: T) => void, within: string, also?: { now: D | undefined; tell?: ((next: D) => void) | undefined }) {
  type Step = { doc: T; also: D | undefined };
  const [past, setPast] = useState<Step[]>([]);
  const [future, setFuture] = useState<Step[]>([]);
  const here: Step = { doc: now, also: also?.now };
  const keep = () => {
    setPast((steps) => [...steps.slice(-(STEPS - 1)), here]);
    setFuture([]);
  };
  const change = (next: T) => {
    keep();
    tell(next);
  };
  const changeAlso = (next: D) => {
    keep();
    also?.tell?.(next);
  };
  // Only what differs is told, so a host is not handed a document it already has.
  const back = (to: Step) => {
    if (to.doc !== now) tell(to.doc);
    if (to.also !== undefined && to.also !== also?.now) also?.tell?.(to.also);
  };
  const undo = () => {
    if (past.length === 0) return;
    setFuture((steps) => [...steps, here]);
    setPast((steps) => steps.slice(0, -1));
    back(past.at(-1)!);
  };
  const redo = () => {
    if (future.length === 0) return;
    setPast((steps) => [...steps, here]);
    setFuture((steps) => steps.slice(0, -1));
    back(future.at(-1)!);
  };
  const latest = useRef({ undo, redo });
  latest.current = { undo, redo };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || inWords(event.target)) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      const target = event.target as Element | null;
      if (target && target !== document.body && !target.closest?.(within)) return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) latest.current.redo();
      else latest.current.undo();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [within]);
  return { change, changeAlso, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0 };
}
