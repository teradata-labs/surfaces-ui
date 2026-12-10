import { type ReactNode, useId } from "react";
import { label as text } from "../locale/locale.js";
import { Button } from "./Button.js";

export interface PermissionPromptProps {
  /** Who is asking, in a few quiet words above the question: "Your assistant is asking". */
  asker?: ReactNode;
  /** What is asked, as a question a person can answer yes or no: "Add “Dentist” to your calendar?" */
  title: string;
  /** What exactly will happen, as short lines: the file, the time, the amount. */
  details?: ReactNode[];
  /** Anything more to show before deciding: the change itself (`DiffView`), a preview. */
  children?: ReactNode;
  /** The button that says yes, named for what happens. Defaults to "Allow". */
  allowLabel?: string;
  /** The button that says no. Saying no is always safe. Defaults to "Not now". */
  denyLabel?: string;
  /** For something that takes away or cannot be undone: the yes button is marked. */
  danger?: boolean;
  /** An answer is on its way: both buttons wait, and the one pressed says so. */
  answering?: "allow" | "deny";
  /** Something went wrong sending the answer, in plain words. */
  error?: ReactNode;
  onAllow(): void;
  onDeny(): void;
  className?: string;
}

/**
 * A question waiting for a yes or no before something is done on a person's behalf: an assistant about to change a
 * file, an app asking to use the calendar. It sits in the page where the work is (it is not a modal, and never
 * takes focus by itself), says exactly what will happen, and its no is as easy to reach as its yes. For a
 * question about a person's own action use `ConfirmDialog`.
 */
export function PermissionPrompt({ asker, title, details, children, allowLabel, denyLabel, danger, answering, error, onAllow, onDeny, className }: PermissionPromptProps) {
  const id = useId();
  return (
    <section className={["sf-permission", className].filter(Boolean).join(" ")} aria-labelledby={id} data-danger={danger || undefined}>
      {asker && <p className="sf-permission-asker">{asker}</p>}
      <h2 id={id} className="sf-permission-title">
        {title}
      </h2>
      {details && details.length > 0 && (
        <ul className="sf-permission-details">
          {details.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}
      {children !== undefined && children !== null && <div className="sf-permission-more">{children}</div>}
      {error && (
        <p className="sf-permission-error" role="alert">
          {error}
        </p>
      )}
      <div className="sf-permission-actions">
        <Button onClick={onDeny} busy={answering !== undefined}>
          {denyLabel ?? text("permission.deny")}
        </Button>
        <Button variant={danger ? "danger" : "primary"} onClick={onAllow} busy={answering !== undefined}>
          {allowLabel ?? text("permission.allow")}
        </Button>
      </div>
    </section>
  );
}
