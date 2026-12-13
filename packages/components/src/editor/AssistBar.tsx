import { useId, useState } from "react";
import type { AssistControls } from "./setup.js";

/**
 * Under an editor with an assist: what it last said (an explanation, a fix and what it changed, why it failed), who
 * said it, and its buttons. Polite, so a screen reader hears an answer without losing its place; a suggestion on show
 * is said there too, with the key that takes it.
 */
export function AssistBar({ controls, language }: { controls: AssistControls; language?: string }) {
  const { note, suggestion, explain, write, undoFix, dismiss } = controls;
  const [wanted, setWanted] = useState("");
  const id = useId();
  const working = note?.kind === "working";
  return (
    <div className="sf-editor-assist">
      {write && (
        <form
          className="sf-editor-assist-ask"
          onSubmit={(event) => {
            event.preventDefault();
            if (working || !wanted.trim()) return;
            write(wanted);
            setWanted("");
          }}
        >
          <label htmlFor={id} className="sf-visually-hidden">
            {language === "sql" ? "Describe the query you want, or a change to this one" : "Describe what to write, or a change to this"}
          </label>
          <input id={id} className="sf-input" value={wanted} onChange={(event) => setWanted(event.target.value)} placeholder={language === "sql" ? "Describe the query you want, or a change to this one" : "Describe what to write, or a change to this"} />
          <button type="submit" className="sf-button" aria-disabled={working || !wanted.trim() || undefined}>
            Write
          </button>
        </form>
      )}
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
            {note?.kind === "written" ? "Undo the change" : "Undo the fix"}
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
