import { StatusBadge } from "@surfaces-ui/components";
import type { Check } from "../story/verify.js";

const TONE = { ok: "success", warn: "warning", error: "danger" } as const;
const LABEL = { ok: "Ready", warn: "Check", error: "Fix" } as const;

/** What an editor would flag before the story is shown: every problem in plain words, errors first. */
export function ChecksPanel({ checks, onAsk }: { checks: Check[]; onAsk?(text: string): void }) {
  const order = { error: 0, warn: 1, ok: 2 };
  const sorted = [...checks].sort((a, b) => order[a.level] - order[b.level]);
  const errors = checks.filter((c) => c.level === "error").length;
  const warnings = checks.filter((c) => c.level === "warn").length;
  return (
    <div className="dio-form">
      <p className="dio-summary" role="status">
        {errors ? `${errors} to fix` : "Nothing to fix"}
        {warnings ? `, ${warnings} to look at` : ""}.
      </p>
      <ul className="dio-checks">
        {sorted.map((c, i) => (
          <li key={`${c.id}-${i}`}>
            <StatusBadge label={LABEL[c.level]} tone={TONE[c.level]} />
            <span>{c.message}</span>
            {onAsk && c.level !== "ok" ? (
              <button type="button" className="dio-link" onClick={() => onAsk(`Please fix this: ${c.message}`)}>
                Ask the director
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
