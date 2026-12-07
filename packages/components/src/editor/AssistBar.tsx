import type { AssistControls } from "./setup.js";

/**
 * Under an editor with an assist: what it last said (an explanation, a fix and what it changed, why it failed), who
 * said it, and its buttons. Polite, so a screen reader hears an answer without losing its place; a suggestion on show
 * is said there too, with the key that takes it.
 */
export function AssistBar({ controls }: { controls: AssistControls }) {
  const { note, suggestion, explain, undoFix, dismiss } = controls;
  return (
    <div className="sf-editor-assist">
      <div className="sf-editor-assist-note" role="status" aria-live="polite">
        {note && (
          <>
            <span data-kind={note.kind}>{note.text}</span>
            {note.by && <span className="sf-editor-assist-by">Answered by {note.by}</span>}
          </>
        )}
        {!note && suggestion && <span className="sf-visually-hidden">{`Suggested${suggestion.by ? ` by ${suggestion.by}` : ""}: ${suggestion.text}. Press Tab to take it, Escape to leave it.`}</span>}
      </div>
      <div className="sf-editor-assist-actions">
        {undoFix && (
          <button type="button" className="sf-button" onClick={undoFix}>
            Undo the fix
          </button>
        )}
        {explain && (
          <button type="button" className="sf-button" onClick={explain} disabled={note?.kind === "working"}>
            Explain
          </button>
        )}
        {note && note.kind !== "working" && (
          <button type="button" className="sf-button" onClick={dismiss}>
            Close
          </button>
        )}
        {note?.kind === "working" && (
          <button type="button" className="sf-button" onClick={dismiss}>
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
