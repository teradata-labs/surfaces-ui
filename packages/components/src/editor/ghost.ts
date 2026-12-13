import { completionStatus } from "@codemirror/autocomplete";
import { type EditorState, Prec, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType, keymap } from "@codemirror/view";
import { ASSIST_AFTER, ASSIST_BEFORE, ASSIST_PAUSE, type EditorAssist, type EditorAssistContext } from "./assist.js";

/** A suggestion on show: the text, where it goes, and who wrote it. */
export interface Ghost {
  at: number;
  text: string;
  by?: string;
}

const setGhost = StateEffect.define<Ghost | null>();

class GhostText extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: GhostText) {
    return other.text === this.text;
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = "sf-editor-ghost";
    span.setAttribute("aria-hidden", "true");
    span.textContent = this.text;
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

/** The suggestion on show, gone at any change to the text or a move of the cursor. */
export const ghostField = StateField.define<Ghost | null>({
  create: () => null,
  update(ghost, tr) {
    for (const effect of tr.effects) if (effect.is(setGhost)) return effect.value;
    if (!ghost) return null;
    if (tr.docChanged || tr.selection) return null;
    return ghost;
  },
  provide: (field) => EditorView.decorations.from(field, (ghost): DecorationSet => (ghost ? Decoration.set([Decoration.widget({ widget: new GhostText(ghost.text), side: 1 }).range(ghost.at)]) : Decoration.none)),
});

/** Takes the suggestion on show: its text at the cursor, as one change. */
export function acceptGhost(view: EditorView): boolean {
  const ghost = view.state.field(ghostField, false);
  if (!ghost) return false;
  view.dispatch({ changes: { from: ghost.at, insert: ghost.text }, selection: { anchor: ghost.at + ghost.text.length }, effects: setGhost.of(null), userEvent: "input.complete" });
  return true;
}

function dismissGhost(view: EditorView): boolean {
  if (!view.state.field(ghostField, false)) return false;
  view.dispatch({ effects: setGhost.of(null) });
  return true;
}

/** Whether a suggestion is worth asking for here: a cursor, no selection, no completion list open (one still being
 * worked out, "pending", does not count: it is, after almost every key), something written before it. */
function wanted(state: EditorState): boolean {
  const { main } = state.selection;
  if (!main.empty || state.readOnly || completionStatus(state) === "active") return false;
  const line = state.doc.lineAt(main.head);
  // Only at the end of a line, or before closing brackets and spaces: in the middle of a word it would be in the way.
  if (!/^[\s)\]}"'`;,]*$/.test(line.text.slice(main.head - line.from))) return false;
  return state.sliceDoc(Math.max(0, main.head - 200), main.head).trim().length > 0;
}

/**
 * Suggestions as typed: after a pause, the assist is asked what comes next, and its answer is shown greyed at the
 * cursor. Tab takes it, Escape or any other key leaves it. Typing aborts the question in flight.
 */
export function ghostSuggestions(get: () => { assist?: EditorAssist; context: EditorAssistContext; onGhost?(ghost: Ghost | null): void }) {
  const plugin = ViewPlugin.fromClass(
    class {
      timer: ReturnType<typeof setTimeout> | undefined;
      asking: AbortController | undefined;
      constructor(readonly view: EditorView) {}
      update(update: ViewUpdate) {
        // Only what a person typed asks for a suggestion; a format, a fix or a value set from outside does not.
        const typed = update.transactions.some((tr) => tr.isUserEvent("input.type") || tr.isUserEvent("delete"));
        if (!typed) {
          if (update.docChanged || update.selectionSet) this.stop();
          return;
        }
        this.stop();
        const { assist } = get();
        if (!assist?.complete || !wanted(update.state)) return;
        this.timer = setTimeout(() => this.ask(), ASSIST_PAUSE);
      }
      stop() {
        if (this.timer) clearTimeout(this.timer);
        this.timer = undefined;
        this.asking?.abort();
        this.asking = undefined;
      }
      ask() {
        const { assist, context } = get();
        const state = this.view.state;
        if (!assist?.complete || !wanted(state)) return;
        const at = state.selection.main.head;
        const doc = state.doc;
        const asking = new AbortController();
        this.asking = asking;
        assist
          .complete({ ...context, before: doc.sliceString(Math.max(0, at - ASSIST_BEFORE), at), after: doc.sliceString(at, Math.min(doc.length, at + ASSIST_AFTER)) }, asking.signal)
          .then(
            (answer) => {
              if (asking.signal.aborted || this.view.state.doc !== doc || this.view.state.selection.main.head !== at) return;
              const text = trimOverlap(answer.text, doc.sliceString(at, Math.min(doc.length, at + 200)));
              if (!text.trim()) return;
              this.view.dispatch({ effects: setGhost.of({ at, text, by: answer.by }) });
            },
            () => undefined, // A suggestion that fails is no suggestion: typing goes on as before.
          );
      }
      destroy() {
        this.stop();
      }
    },
  );
  // Told whenever a suggestion appears or goes, so the editor can say so to a screen reader.
  const told = EditorView.updateListener.of((update) => {
    const before = update.startState.field(ghostField, false);
    const after = update.state.field(ghostField, false);
    if (before !== after) get().onGhost?.(after ?? null);
  });
  return [ghostField, plugin, told, Prec.highest(keymap.of([{ key: "Tab", run: acceptGhost }, { key: "Escape", run: dismissGhost }]))];
}

/** A suggestion without what already follows the cursor: a model that repeats ")" after "count(*" adds it once. */
export function trimOverlap(text: string, after: string): string {
  const rest = after.split("\n")[0] ?? "";
  for (let n = Math.min(text.length, rest.length); n > 0; n--) if (rest.startsWith(text.slice(-n)) && rest.slice(0, n).trim()) return text.slice(0, -n);
  return text;
}
