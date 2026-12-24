import { CodeBlock, DataGrid } from "@surfaces-ui/components";
import { type Catalog, type Surface, type Surfaces, analyticsCatalog } from "@surfaces-ui/spec";
import { type ComponentRenderer, SurfaceView, lazyAnalyticsRenderers } from "@surfaces-ui/spec/react";
import { type ReactNode, useId, useMemo, useState } from "react";
import { type ChatArtifact, type ChatArtifactKind, artifactCounts } from "./artifacts.js";
import { ChatIcon } from "./icons.js";

/** Something a host lets a person do with an artifact: save it to a library, open it in an editor. */
export interface ArtifactAction {
  id: string;
  label: string;
  /** The kinds it is offered for. Default: every kind. */
  kinds?: ChatArtifactKind[];
  /**
   * The artifact, and for a component the surface as the conversation holds it. What it answers (or resolves to) is
   * said under the row ("Saved to the library."); a link there is the host's to give through `said`. If it throws or
   * rejects, the error's message is shown as a problem. While it is at work its button is not pressed again.
   */
  onPress(artifact: ChatArtifact, surface?: Surface): void | ReactNode | Promise<void | ReactNode>;
}

export interface ArtifactListProps {
  /** `threadArtifacts(thread)`. */
  artifacts: ChatArtifact[];
  /** The thread's surfaces, to draw a component when its row is opened. */
  surfaces: Surfaces;
  catalog?: Catalog;
  renderers?: Record<string, ComponentRenderer>;
  /** Bring the reply an artifact is in into view. Without it the row has no "Show in conversation". */
  onShow?(artifact: ChatArtifact): void;
  /** What the host offers for an artifact, after the list's own actions. */
  actions?: ArtifactAction[];
  /** Shown when the conversation has made nothing yet. */
  empty?: ReactNode;
  /** Names the list for assistive technology. Default "Artifacts". */
  label?: string;
  /**
   * The source a query runs on, to preview its first rows under its SQL when its row is opened (read-only, paged in
   * SQL, through the `DataSource` above). Without it a query shows its SQL alone.
   */
  sourceId?: string;
}

const KIND_WORD: Record<ChatArtifactKind, { one: string; many: string }> = {
  component: { one: "Component", many: "Components" },
  query: { one: "Query", many: "Queries" },
};
const KINDS = Object.keys(KIND_WORD) as ChatArtifactKind[];

/**
 * What a conversation has made, newest first: each component an agent drew and each query it ran. A row opens in
 * place to show the thing itself (the component drawn from the thread's own surface, the SQL as it ran), says which
 * question led to it and who answered, and can bring its reply into view. It holds nothing of its own: every row
 * is a pointer into the thread.
 */
export function ArtifactList({ artifacts, surfaces, catalog = analyticsCatalog, renderers = lazyAnalyticsRenderers, onShow, actions = [], empty, label = "Artifacts", sourceId }: ArtifactListProps) {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<ChatArtifactKind | "all">("all");
  const [open, setOpen] = useState<string>();
  // What became of a host's action, by artifact: at work, what it said, or what went wrong.
  const [outcome, setOutcome] = useState<Record<string, { busy?: string; said?: ReactNode; problem?: string }>>({});
  const press = (action: ArtifactAction, artifact: ChatArtifact, surface?: Surface) => {
    if (outcome[artifact.id]?.busy) return;
    const settle = (next: { said?: ReactNode; problem?: string }) => setOutcome((all) => ({ ...all, [artifact.id]: next }));
    setOutcome((all) => ({ ...all, [artifact.id]: { busy: action.id } }));
    Promise.resolve()
      .then(() => action.onPress(artifact, surface))
      .then(
        (said) => settle(said ? { said } : {}),
        (error) => settle({ problem: error instanceof Error ? error.message : String(error) }),
      );
  };
  const id = useId();
  const counts = useMemo(() => artifactCounts(artifacts), [artifacts]);
  const offered = KINDS.filter((k) => counts[k] > 0);
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return artifacts
      .filter((a) => (kind === "all" || a.kind === kind) && (!words || `${a.title} ${a.detail} ${a.asked} ${a.sql ?? ""}`.toLowerCase().includes(words)))
      .reverse();
  }, [artifacts, kind, search]);

  if (artifacts.length === 0) return <div className="sf-sessions-empty">{empty ?? "Nothing made yet. Charts, tables and queries from this conversation are listed here as the agent makes them."}</div>;
  return (
    <section className="sf-artifacts" aria-label={label}>
      {artifacts.length > 5 && (
        <label className="sf-sessions-search">
          <ChatIcon name="search" />
          <span className="sf-a2-visually-hidden">Search artifacts</span>
          <input className="sf-input" type="search" placeholder="Search artifacts" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      )}
      {offered.length > 1 && (
        <div className="sf-artifacts-kinds" role="group" aria-label="Show">
          {(["all", ...offered] as const).map((k) => (
            <button key={k} type="button" className="sf-chat-tool" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k === "all" ? `All ${artifacts.length}` : `${KIND_WORD[k].many} ${counts[k]}`}
            </button>
          ))}
        </div>
      )}
      <p className="sf-sessions-status" role="status">
        {shown.length === artifacts.length ? `${artifacts.length} made in this conversation` : `${shown.length} of ${artifacts.length}`}
      </p>
      <ul className="sf-session-rows">
        {shown.map((a) => {
          const isOpen = open === a.id;
          const surface = a.surfaceId ? surfaces[a.surfaceId] : undefined;
          const mine = actions.filter((x) => !x.kinds || x.kinds.includes(a.kind));
          return (
            <li key={a.id} className="sf-artifact" data-kind={a.kind} data-open={isOpen || undefined}>
              <button type="button" className="sf-session-open" aria-expanded={isOpen} aria-controls={`${id}-${a.id}`} onClick={() => setOpen(isOpen ? undefined : a.id)}>
                <span className="sf-session-title">
                  <ChatIcon name={a.kind === "query" ? "data" : "artifact"} />
                  {a.title}
                </span>
                <span className="sf-session-meta">{[KIND_WORD[a.kind].one, a.detail, a.generatedBy && `Answered by ${a.generatedBy}`].filter(Boolean).join(" · ")}</span>
              </button>
              {isOpen && (
                <div className="sf-artifact-body" id={`${id}-${a.id}`}>
                  {a.asked && (
                    <p className="sf-chat-panel-note">
                      Asked: <q>{a.asked}</q>
                    </p>
                  )}
                  {surface ? (
                    // Drawn from the thread's own surface, checked against the catalog like the reply's.
                    <div className="sf-artifact-preview sf-container">
                      <SurfaceView surface={surface} catalog={catalog} renderers={renderers} onAction={() => undefined} className="sf-chat-surface" />
                    </div>
                  ) : a.sql ? (
                    <>
                      <CodeBlock code={a.sql} language="sql" label={`SQL of ${a.title}`} />
                      {sourceId && (
                        // A look at what it returns, run again through the same read-only source and paged in SQL.
                        <div className="sf-artifact-preview sf-container">
                          <DataGrid rawNames sourceId={sourceId} sql={a.sql} height={240} label={`First rows of ${a.title}`} />
                        </div>
                      )}
                    </>
                  ) : null}
                  {(onShow || mine.length > 0) && (
                    <div className="sf-chat-actions-row">
                      {onShow && (
                        <button type="button" className="sf-button" onClick={() => onShow(a)}>
                          Show in conversation
                        </button>
                      )}
                      {mine.map((x) => (
                        <button key={x.id} type="button" className="sf-button" aria-disabled={outcome[a.id]?.busy === x.id || undefined} onClick={() => press(x, a, surface)}>
                          {x.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {outcome[a.id]?.problem ? (
                    <p className="sf-chat-error" role="alert">
                      {outcome[a.id]!.problem}
                    </p>
                  ) : (
                    // Always there once the row is open, so what an action says is announced when it arrives.
                    mine.length > 0 && (
                      <p className="sf-chat-panel-note" role="status">
                        {outcome[a.id]?.busy ? "Working…" : outcome[a.id]?.said}
                      </p>
                    )
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <div className="sf-sessions-empty">Nothing matches.</div>}
    </section>
  );
}
