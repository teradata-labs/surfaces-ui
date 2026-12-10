import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { label as text } from "../locale/locale.js";

export interface ConfirmDialogProps {
  /** Whether the dialog is showing. */
  open: boolean;
  /** The question, as a heading: "Turn off 5 accounts?" */
  title: string;
  /** What will happen, and what cannot be undone. */
  body?: ReactNode;
  /** The button that goes ahead, named for what it does: "Turn off", not "OK". Defaults to "Confirm". */
  confirmLabel?: string;
  /** Defaults to "Cancel". */
  cancelLabel?: string;
  /** For something that takes away or cannot be undone: the button is marked, and Cancel has focus first. */
  danger?: boolean;
  /**
   * A word the person must type before the button goes ahead, for something that cannot be undone. Until it is
   * typed the button is marked unavailable; a press then says what is missing and moves to the box.
   */
  typedWord?: string;
  /** Asks why, in a box of its own. `required`: the button waits for it as it waits for the word. */
  reason?: "optional" | "required";
  /** Given what the person wrote as the reason, when `reason` asks for one. */
  onConfirm(answer: { reason: string }): void;
  /** Cancel, Escape, or a press outside the dialog. */
  onCancel(): void;
  className?: string;
}

/**
 * Asks a person to confirm one action before it runs, as a modal dialog: the page behind cannot be used, focus starts
 * inside it and returns where it was, and Escape cancels. Name the button for the action. For something that can be
 * undone, prefer doing it and offering Undo (`ActionReceipt`). `useConfirm` asks from code and waits for the answer.
 */
export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel, danger, typedWord, reason, onConfirm, onCancel, className }: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const answered = useRef(false);
  const wordId = useId();
  const reasonId = useId();
  const errorId = useId();
  const wordBox = useRef<HTMLInputElement>(null);
  const reasonBox = useRef<HTMLInputElement>(null);
  const [word, setWord] = useState("");
  const [why, setWhy] = useState("");
  const [told, setTold] = useState("");
  const wordMissing = typedWord !== undefined && word.trim().toLowerCase() !== typedWord.toLowerCase();
  const reasonMissing = reason === "required" && why.trim() === "";

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      answered.current = false;
      setWord("");
      setWhy("");
      setTold("");
      const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // A browser without modal dialogs (and jsdom) still shows it, without making the page behind inert.
      if (typeof element.showModal === "function") element.showModal();
      else element.setAttribute("open", "");
      // Something to fill in comes first: a person starts where they must type. Otherwise Cancel for a dangerous action.
      (reasonBox.current ?? wordBox.current ?? (danger ? cancel : confirm).current)?.focus();
      return () => {
        if (element.open) element.close?.();
        element.removeAttribute("open");
        back?.focus();
      };
    }
    return undefined;
  }, [open, danger]);

  const answer = (yes: boolean) => {
    if (answered.current) return;
    if (yes && (wordMissing || reasonMissing)) {
      // Say what is missing and go to it; the dialog stays.
      setTold(wordMissing ? text("confirm.needWord", { word: typedWord ?? "" }) : text("confirm.needReason"));
      (wordMissing ? wordBox : reasonBox).current?.focus();
      return;
    }
    answered.current = true;
    if (yes) onConfirm({ reason: why.trim() });
    else onCancel();
  };

  if (!open) return null;
  return (
    <dialog
      ref={dialog}
      className={["sf-confirm", className].filter(Boolean).join(" ")}
      aria-labelledby={titleId}
      aria-describedby={body ? bodyId : undefined}
      onCancel={(event) => {
        // Escape: answer as Cancel, and let React close it.
        event.preventDefault();
        answer(false);
      }}
      // A browser may close a dialog on Escape without asking first (no `cancel`): that is still an answer of no.
      // A `close` that arrives while the dialog is open is not one: it is the news of an earlier close of our own
      // (React's StrictMode runs the effect above, undoes it and runs it again), which comes after it is shown again.
      onClose={() => {
        if (!dialog.current?.open) answer(false);
      }}
      onMouseDown={(event) => {
        // A press on the backdrop lands on the dialog itself, outside its box.
        if (event.target === dialog.current) {
          const box = dialog.current.getBoundingClientRect();
          const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
          if (!inside) answer(false);
        }
      }}
    >
      <h2 id={titleId} className="sf-confirm-title">
        {title}
      </h2>
      {body && (
        <div id={bodyId} className="sf-confirm-body">
          {body}
        </div>
      )}
      {(typedWord !== undefined || reason) && (
        <form
          className="sf-confirm-fields"
          onSubmit={(event) => {
            event.preventDefault();
            answer(true);
          }}
        >
          {reason && (
            <label className="sf-confirm-field" htmlFor={reasonId}>
              <span>{text(reason === "required" ? "confirm.reasonRequired" : "confirm.reason")}</span>
              <input ref={reasonBox} id={reasonId} className="sf-input" value={why} onChange={(event) => setWhy(event.target.value)} aria-required={reason === "required" || undefined} aria-invalid={(told !== "" && reasonMissing) || undefined} aria-describedby={told ? errorId : undefined} autoComplete="off" />
            </label>
          )}
          {typedWord !== undefined && (
            <label className="sf-confirm-field" htmlFor={wordId}>
              <span>{text("confirm.typeWord", { word: typedWord })}</span>
              <input ref={wordBox} id={wordId} className="sf-input" value={word} onChange={(event) => setWord(event.target.value)} aria-required="true" aria-invalid={(told !== "" && wordMissing) || undefined} aria-describedby={told ? errorId : undefined} autoComplete="off" autoCapitalize="off" spellCheck={false} />
            </label>
          )}
          {told && (wordMissing || reasonMissing) && (
            <p id={errorId} className="sf-confirm-error" role="alert">
              {told}
            </p>
          )}
        </form>
      )}
      <div className="sf-confirm-actions">
        <button ref={cancel} type="button" className="sf-button" onClick={() => answer(false)}>
          {cancelLabel ?? text("confirm.cancel")}
        </button>
        <button ref={confirm} type="button" className="sf-button" data-variant={danger ? "danger" : "primary"} aria-disabled={wordMissing || reasonMissing || undefined} onClick={() => answer(true)}>
          {confirmLabel ?? text("confirm.confirm")}
        </button>
      </div>
    </dialog>
  );
}

/** What `useConfirm`'s `confirm` asks. */
export type ConfirmRequest = Omit<ConfirmDialogProps, "open" | "onConfirm" | "onCancel">;

export interface Confirm {
  /** Shows the dialog and resolves true if the person goes ahead, false if not. Asking again while one is open answers the first with false. */
  confirm(request: ConfirmRequest): Promise<boolean>;
  /** As `confirm`, with what the person wrote as the reason (`reason` on the request). */
  ask(request: ConfirmRequest): Promise<{ confirmed: boolean; reason: string }>;
  /** Render this once, anywhere in the component. */
  element: ReactNode;
}

/** Asks for confirmation from an event handler: `if (await confirm({ title, body, confirmLabel, danger })) run()`. */
export function useConfirm(): Confirm {
  const [request, setRequest] = useState<ConfirmRequest>();
  const pending = useRef<(yes: boolean, reason?: string) => void>(undefined);
  const settle = useCallback((yes: boolean, reason = "") => {
    const resolve = pending.current;
    pending.current = undefined;
    setRequest(undefined);
    resolve?.(yes, reason);
  }, []);
  useEffect(() => () => pending.current?.(false), []);
  const ask = useCallback((next: ConfirmRequest) => {
    pending.current?.(false);
    setRequest(next);
    return new Promise<{ confirmed: boolean; reason: string }>((resolve) => {
      pending.current = (confirmed, reason = "") => resolve({ confirmed, reason });
    });
  }, []);
  const confirm = useCallback((next: ConfirmRequest) => ask(next).then((answer) => answer.confirmed), [ask]);
  const element = request ? <ConfirmDialog {...request} open onConfirm={(answer) => settle(true, answer.reason)} onCancel={() => settle(false)} /> : null;
  return { confirm, ask, element };
}
