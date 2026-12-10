import type { ReactNode } from "react";
import { label as text } from "../locale/locale.js";
import type { StatusTone } from "./StatusBadge.js";

export interface NoticeProps {
  /** "info" (the default), "success", "warning" or "danger". Backed by a shape as well as a colour. */
  tone?: Exclude<StatusTone, "neutral">;
  /** The notice in a few words: "Your computer is asleep". */
  title?: ReactNode;
  /** What happened and what to do about it, in a sentence or two. */
  children?: ReactNode;
  /** Buttons or links that put it right, after the words: `<Button size="sm">Try again</Button>`. */
  actions?: ReactNode;
  /** Shows a close button; called when it is pressed. Leave out for a notice that stays until its cause is gone. */
  onDismiss?(): void;
  /**
   * Announce it when it appears. "status" (the default for info and success) waits for a pause; "alert" (the default
   * for warning and danger) interrupts. "none" for a notice that is part of the page from the start.
   */
  announce?: "status" | "alert" | "none";
  className?: string;
}

/**
 * A message that sits in the page where it applies: something went wrong, something needs doing, something worked.
 * It says what happened in words and offers the way to put it right; the tone's colour and mark back the words up.
 * For a passing confirmation of something a person just did ("Copied") use a toast (`useToast`); for a whole page
 * that failed, `ErrorPage`.
 */
export function Notice({ tone = "info", title, children, actions, onDismiss, announce, className }: NoticeProps) {
  const role = announce ?? (tone === "warning" || tone === "danger" ? "alert" : "status");
  return (
    <div className={["sf-notice", className].filter(Boolean).join(" ")} data-tone={tone} role={role === "none" ? undefined : role}>
      <span className="sf-notice-mark" aria-hidden="true" />
      <div className="sf-notice-words">
        {title && <p className="sf-notice-title">{title}</p>}
        {children !== undefined && children !== null && <div className="sf-notice-body">{children}</div>}
      </div>
      {actions && <div className="sf-notice-actions">{actions}</div>}
      {onDismiss && (
        <button type="button" className="sf-dialog-close sf-notice-close" aria-label={text("notice.dismiss")} title={text("notice.dismiss")} onClick={onDismiss}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      )}
    </div>
  );
}
