import type { ReactNode } from "react";

export interface ErrorPageProps {
  /** What happened, short: "We can't find this report". */
  title: string;
  /** Why, as far as it may be said, and what can be done. Never an engine's or a server's own text. */
  message: string;
  /** A short code above the title, such as "404". */
  code?: string;
  /** The ways on, the one to take first. */
  actions?: { id: string; label: string }[];
  onAction?(id: string): void;
  /** A picture above the words: the host's own mark or drawing. Decoration, hidden from assistive technology. */
  picture?: ReactNode;
  /** The title's heading level. Default 1. */
  level?: 1 | 2 | 3;
  className?: string;
}

/**
 * What is shown in place of a page that could not be: not found, no longer shared, the server not answering, a failure
 * to draw. It says what happened and the way on. The words are an alert, so they are read out when it appears. It is
 * not a landmark: put it in the page's `main`. For "not found", say the same whether or not the thing exists for
 * someone else, so the page does not tell.
 */
export function ErrorPage({ title, message, code, actions = [], onAction, picture, level = 1, className }: ErrorPageProps) {
  const Title = `h${level}` as "h1" | "h2" | "h3";
  return (
    <div className={["sf-error-page", className].filter(Boolean).join(" ")}>
      {picture && (
        <span className="sf-error-page-picture" aria-hidden="true">
          {picture}
        </span>
      )}
      <div role="alert" className="sf-error-page-words">
        {code && <p className="sf-error-page-code">{code}</p>}
        <Title>{title}</Title>
        <p>{message}</p>
      </div>
      {actions.length > 0 && (
        <div className="sf-error-page-actions">
          {actions.map((action, i) => (
            <button key={action.id} type="button" className="sf-button" data-variant={i === 0 ? "primary" : undefined} onClick={() => onAction?.(action.id)}>
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
