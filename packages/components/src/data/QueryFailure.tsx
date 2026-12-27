import { createContext, type CSSProperties, type ReactNode, useContext } from "react";
import { label as text } from "../locale/locale.js";
import { ReportError } from "./messages.js";

const HideReasons = createContext(false);

/**
 * Keeps the engine's own text for a failed query away from the people reading everything inside: no "What went
 * wrong", and no `data-error` in the page. `onError` is still told it, so a host or an agent can act on it. For pages
 * whose readers should not see table names, column names or SQL in an error.
 */
export function FailureReasons({ hidden = true, children }: { hidden?: boolean; children?: ReactNode }) {
  return <HideReasons.Provider value={hidden}>{children}</HideReasons.Provider>;
}

export interface QueryFailureProps {
  /** The engine's own text for what went wrong. */
  error: string;
  /** The page's words for it (`errorMessage`). With none, the failure says so itself and shows the engine's text open. */
  message?: string;
  /** Told the engine's text, once for each failure. */
  onError?: (message: string) => void;
  /** Keeps the engine's text from the reader, here only (see `FailureReasons` for a whole page). */
  hideReason?: boolean;
  /** Runs the query again; with none there is no "Try again". */
  onRetry?: () => void;
  /** For a failure inside a line of text or a small tile (a number, a sparkline): no box, no padding. */
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * What a data component draws when its query fails: a plain sentence, the engine's own text one press away when it gave any
 * ("What went wrong", closed when the page wrote the sentence and open when it did not), and under them a way to try
 * again where the component has one. Centred in the space the component would have filled. Quiet, in the page's own type: not red, not monospace, since the reader did nothing wrong.
 */
export function QueryFailure({ error, message, onError, onRetry, hideReason, compact, className, style }: QueryFailureProps) {
  const hidden = useContext(HideReasons) || hideReason === true;
  const Box = compact ? "span" : "div";
  const Line = compact ? "span" : "p";
  const line = message ?? text("data.failed");
  // An engine does not always say why (a dropped connection, a cancelled call); with nothing to add, no "What went wrong".
  const reason = error.trim();
  const hasReason = !hidden && reason !== "" && reason !== line;
  return (
    <Box className={`sf-failure${className ? ` ${className}` : ""}`} role="alert" data-error={hidden ? undefined : error} data-compact={compact || undefined} style={style}>
      <Line className="sf-failure-line">{line}</Line>
      {hasReason && (
        <details className="sf-failure-details" open={message === undefined || undefined}>
          <summary>{text("data.whatWentWrong")}</summary>
          <code>{reason}</code>
        </details>
      )}
      {onRetry && (
        <button type="button" className="sf-button sf-failure-retry" data-size="sm" onClick={onRetry}>
          {text("data.tryAgain")}
        </button>
      )}
      <ReportError error={error} onError={onError} />
    </Box>
  );
}
