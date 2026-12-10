import { type ReactNode, useEffect, useId, useRef } from "react";
import { label as text } from "../locale/locale.js";

export interface DialogProps {
  /** Whether the dialog is showing. Keep it mounted and change this, so focus goes back where it was. */
  open: boolean;
  /** What the dialog is, as its heading: "Add a phone". */
  title: string;
  /** A sentence under the heading. */
  description?: ReactNode;
  /** The dialog's contents: a form, a list, a picture. */
  children?: ReactNode;
  /** The buttons along the bottom, the main one last: `<Button>Cancel</Button><Button variant="primary">Add</Button>`. */
  actions?: ReactNode;
  /** "sm" for a question, "md" (the default) for a form, "lg" for something to read or a preview. */
  size?: "sm" | "md" | "lg";
  /**
   * Asked to close: the close button, Escape, or a press outside. The host sets `open` to false, or keeps it open
   * (unsaved work) and says why.
   */
  onClose(): void;
  /** Leave out the close button in the corner, for a dialog whose own buttons are the only ways out. Escape still asks. */
  hideClose?: boolean;
  className?: string;
}

/**
 * A modal dialog for something a person does without leaving the page: a short form, a setting, a preview. The page
 * behind cannot be used, focus starts inside (on the first control marked `autoFocus`, else the first one) and goes
 * back where it was, and Escape or a press outside asks to close. To ask yes or no before an action use
 * `ConfirmDialog`; for a few controls beside a button use `Popover`.
 */
export function Dialog({ open, title, description, children, actions, size = "md", onClose, hideClose, className }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const element = dialog.current;
    if (!element || !open || element.open) return undefined;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // A browser without modal dialogs (and jsdom) still shows it, without making the page behind inert.
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
    const first = element.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? element.querySelector<HTMLElement>(".sf-dialog-body :is(input, select, textarea, button, a[href]):not(:disabled)") ?? element.querySelector<HTMLElement>(".sf-dialog-actions :is(button, a[href]):not(:disabled)");
    (first ?? element).focus();
    return () => {
      if (element.open) element.close?.();
      element.removeAttribute("open");
      back?.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={dialog}
      className={["sf-dialog", className].filter(Boolean).join(" ")}
      data-size={size}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      tabIndex={-1}
      onCancel={(event) => {
        // Escape: the host decides, and React closes it.
        event.preventDefault();
        close.current();
      }}
      // A `close` while the dialog is open is the news of our own earlier close (StrictMode runs the effect twice);
      // only one with the dialog shut is the browser's, and asks the host to follow.
      onClose={() => {
        if (!dialog.current?.open) close.current();
      }}
      onMouseDown={(event) => {
        // A press on the backdrop lands on the dialog itself, outside its box.
        if (event.target !== dialog.current) return;
        const box = dialog.current.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        if (!inside) close.current();
      }}
    >
      <header className="sf-dialog-head">
        <h2 id={titleId} className="sf-dialog-title">
          {title}
        </h2>
        {!hideClose && (
          <button type="button" className="sf-dialog-close" aria-label={text("dialog.close")} title={text("dialog.close")} onClick={() => close.current()}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        )}
      </header>
      {description && (
        <p id={descriptionId} className="sf-dialog-description">
          {description}
        </p>
      )}
      {children !== undefined && children !== null && <div className="sf-dialog-body">{children}</div>}
      {actions && <footer className="sf-dialog-actions">{actions}</footer>}
    </dialog>
  );
}
