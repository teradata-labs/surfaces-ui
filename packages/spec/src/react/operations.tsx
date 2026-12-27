import { ActionReceipt, StatusBadge, label, useConfirm } from "@surfaces-ui/components";
import { CONFIRM_WORD, type FilterSpec, approvalDigest, filtersFromSpec } from "@surfaces-ui/data";
import { type SurfaceComponent, resolve, standardFunctions } from "@surfaces-ui/document";
import { type ComponentRenderer, RUN_RISK, type RunAnswer, type RunApproval, type RunJson, type RunJsonObject, type RunReceipt, type RunState, skippedByReason, useRefreshedAt, useRunState } from "@surfaces-ui/runtime";
import { type ReactNode, createContext, useCallback, useMemo } from "react";

/**
 * A data component's renderer that reads again after an operation changed its source: the time comes from the shell
 * (`useRefreshedAt`) and reaches the renderer as `props.notBefore`, which it passes to its component.
 */
export function refreshing(render: ComponentRenderer): ComponentRenderer {
  return (args) => {
    const at = useRefreshedAt(args.props.sourceId);
    const { reportContext } = args;
    const id = args.component.id;
    // A query that fails is told to the reader in the author's words, or else in a plain sentence: the database's own
    // text (a column it lacks, an aggregate it wanted) is for whoever wrote the page, and goes to the agent as a note.
    const shown = typeof args.props.errorMessage === "string" && args.props.errorMessage !== "" ? args.props.errorMessage : label("surface.unavailable");
    const onError = useCallback(
      (message: string) =>
        reportContext({
          kind: "advice.query",
          summary: `The query of "${id}" failed; the reader sees "${shown}". The database said: ${message}`,
        }),
      [reportContext, id, shown],
    );
    const empty = typeof args.props.emptyMessage === "string" && args.props.emptyMessage !== "" ? args.props.emptyMessage : undefined;
    const waiting = useMemo(() => ({ message: empty, componentId: id, reportContext }), [empty, id, reportContext]);
    return <FilterWaitingContext.Provider value={waiting}>{render({ ...args, props: { ...args.props, errorMessage: shown, onError, ...(at ? { notBefore: at } : {}) } })}</FilterWaitingContext.Provider>;
  };
}

/** What a component that waits on a choice says in its place, and how it tells the agent: set by `refreshing`, read by `withFilters`. */
export interface FilterWaiting {
  /** The words a reader sees while nothing is chosen: the component's own `emptyMessage`, when it has one. */
  message?: string;
  componentId?: string;
  reportContext?: (note: { kind: string; summary: string }) => void;
}
export const FilterWaitingContext = createContext<FilterWaiting>({});

/** What a data component tells the page when its query fails, for the renderers that hand it on. */
export function queryFailed(props: Record<string, unknown>): ((message: string) => void) | undefined {
  return typeof props.onError === "function" ? (props.onError as (message: string) => void) : undefined;
}

/** How the operation a control ran stands, in the words and flags its renderer needs. */
export interface RunControl {
  state: RunState | undefined;
  /** It is out, or waiting for the person's approval: the control is marked unavailable and a press sends nothing. */
  working: boolean;
  workingWords: string;
  reread?: () => void;
}

export function useRunControl(componentId: string): RunControl {
  const { state, reread } = useRunState(componentId);
  return { state, working: state?.status === "running" || state?.status === "approving", workingWords: label("run.working"), ...(reread ? { reread } : {}) };
}

/**
 * What a run that changed nothing said, beside the control that ran it: refused, stale (with a way to read the
 * record again), failed, or arguments the server would not take that no input on the page is bound to.
 */
export function RunAlert({ run }: { run: RunControl }) {
  const state = run.state;
  if (!state) return null;
  const loose = state.status === "invalid" ? Object.entries(state.errors ?? {}).filter(([field]) => state.fields?.[field] === undefined) : [];
  if (state.status !== "refused" && state.status !== "stale" && state.status !== "failed" && state.status !== "invalid") return null;
  return (
    <div className="sf-run-alert" role="alert" data-status={state.status}>
      <p>{state.message}</p>
      {loose.length > 0 && (
        <ul>
          {loose.map(([field, message]) => (
            <li key={field}>{`${field}: ${message}`}</li>
          ))}
        </ul>
      )}
      {run.reread && (
        <button type="button" className="sf-button" onClick={run.reread}>
          {label("run.reread")}
        </button>
      )}
    </div>
  );
}

const shown = (value: RunJson | undefined): string => (value === null || value === undefined ? "–" : typeof value === "object" ? JSON.stringify(value) : String(value));

/** What an approval is about, as the server will run it: the operation, each argument, and the rows for `matching`. */
function ApprovalBody({ request }: { request: RunApproval }) {
  const subject = request.subject ?? {};
  const args = subject.args !== null && typeof subject.args === "object" && !Array.isArray(subject.args) ? (subject.args as RunJsonObject) : {};
  const matching = subject.matching !== null && typeof subject.matching === "object" && !Array.isArray(subject.matching) ? (subject.matching as RunJsonObject) : undefined;
  const irreversible = request.risk === RUN_RISK.irreversible;
  return (
    <>
      <p className="sf-confirm-tags">
        <StatusBadge label={label(irreversible ? "run.irreversible" : "run.highRisk")} tone={irreversible ? "danger" : "warning"} />
      </p>
      {request.detail && <p>{request.detail}</p>}
      <dl className="sf-confirm-subject">
        <dt>{label("run.operation")}</dt>
        <dd>{shown(subject.operation)}</dd>
        {Object.entries(args).map(([name, value]) => (
          <div key={name} style={{ display: "contents" }}>
            <dt>{name}</dt>
            <dd>{shown(value)}</dd>
          </div>
        ))}
        {matching && (
          <>
            <dt>{label("run.rows")}</dt>
            <dd>{shown(matching.rows)}</dd>
          </>
        )}
      </dl>
    </>
  );
}

/**
 * The approval an operation asks for, as this library's `ConfirmDialog`: what will run, the button named for the
 * action, Cancel in focus first, a reason where the operation requires one, and for one that cannot be undone the
 * word to type. Render `element` once; give `confirm` to `AppView` or `operationRunner`. Cancel and Escape answer
 * "no", which the server records.
 */
export function useOperationConfirm(): { confirm(request: RunApproval): Promise<RunAnswer | undefined>; element: ReactNode } {
  const { ask, element } = useConfirm();
  const confirm = async (request: RunApproval): Promise<RunAnswer> => {
    const answer = await ask({
      title: request.title,
      body: <ApprovalBody request={request} />,
      confirmLabel: request.title.replace(/\?\s*$/, "") || undefined,
      danger: true,
      reason: request.reasonRequired ? "required" : undefined,
      typedWord: request.risk === RUN_RISK.irreversible ? CONFIRM_WORD : undefined,
    });
    return answer.confirmed ? { allow: true, reason: answer.reason } : { allow: false };
  };
  return { confirm, element };
}

/** The digest of what an approval shows, as every backend computes it. */
export const operationDigest = (content: { sql: string; subject: RunJsonObject }) => approvalDigest(content);

/** A partial run's receipt with this library's components: what it did, each row left alone and why, and a button to go on. */
export function OperationReceipt({ title, message, affected, skipped, approved, done }: RunReceipt) {
  return (
    <div className="sf-run-receipt">
      <ActionReceipt title={title} outcome={affected === 0 ? "none" : "partial"} summary={message} approvedBy={approved ? [{ by: label("run.you"), at: approved.at, reason: approved.reason || undefined }] : []} changes={[{ label: label("run.changed"), after: String(affected) }, { label: label("run.leftAlone"), after: String(skipped.length) }]} />
      {skipped.length > 0 && (
        <section className="sf-run-skipped" aria-label={label("run.leftAlone")}>
          <h3>{label("run.leftAlone")}</h3>
          {/* By reason, a few keys of each: a run over a thousand rows must not draw a thousand lines. */}
          <ul>
            {skippedByReason(skipped).map((group) => (
              <li key={group.reason}>
                <strong>{`${group.reason.replace(/[.]$/, "")} (${group.count})`}</strong>
                {`: ${group.keys.join(", ")}${group.more ? `, ${label("run.andMore", { count: group.more })}` : ""}`}
              </li>
            ))}
          </ul>
        </section>
      )}
      <button type="button" className="sf-button" data-variant="primary" onClick={done}>
        {label("run.continue")}
      </button>
    </div>
  );
}

const functions = Object.fromEntries(Object.entries(standardFunctions).map(([name, fn]) => [name, fn.implementation]));

/**
 * For `run`'s `matching`: the query of one of this library's data components as written on the page, with its
 * bindings read from the page's data: its `sql` and its `filters`. What a person sorted or filtered inside the
 * component by hand is not part of it.
 */
export function componentMatchingQuery(component: SurfaceComponent, data: unknown): { sourceId: string; query: object } | undefined {
  const props = resolve({ sourceId: component.sourceId, sql: component.sql, filters: component.filters }, { data, scope: "/", functions }) as { sourceId?: unknown; sql?: unknown; filters?: unknown };
  if (typeof props.sourceId !== "string" || typeof props.sql !== "string" || props.sql === "") return undefined;
  try {
    return { sourceId: props.sourceId, query: { baseSql: props.sql, filters: Array.isArray(props.filters) ? filtersFromSpec(props.filters as FilterSpec[]) : [] } };
  } catch {
    return undefined;
  }
}
