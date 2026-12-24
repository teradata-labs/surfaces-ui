import { useEffect, useRef, useState } from "react";

const STEPS = 100;

/** True where a key is the words' own: a field, or words being typed over in place. */
const inWords = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/**
 * Undo and redo for a document an editor is given and tells its host about: every change made through `change` can
 * be taken back and put back, a hundred deep. A new change after an undo lets go of what was undone. The keys
 * people expect work while the editor (`within`, a CSS selector) or nothing at all has the keyboard: Cmd or Ctrl+Z,
 * and Shift+Cmd+Z or Ctrl+Y. In a field the keys are the field's own.
 */
export function useHistory<T>(now: T, tell: (next: T) => void, within: string) {
  const [past, setPast] = useState<T[]>([]);
  const [future, setFuture] = useState<T[]>([]);
  const change = (next: T) => {
    setPast((steps) => [...steps.slice(-(STEPS - 1)), now]);
    setFuture([]);
    tell(next);
  };
  const undo = () => {
    if (past.length === 0) return;
    setFuture((steps) => [...steps, now]);
    setPast((steps) => steps.slice(0, -1));
    tell(past.at(-1)!);
  };
  const redo = () => {
    if (future.length === 0) return;
    setPast((steps) => [...steps, now]);
    setFuture((steps) => steps.slice(0, -1));
    tell(future.at(-1)!);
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
  return { change, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0 };
}
