import { Chat } from "@surfaces-ui/chat";
import { DataGrid, DataSourceProvider, SchemaExplorer, ThemePicker, ThemeProvider } from "@surfaces-ui/components";
import { type AppDocument, analyticsCatalog, parseApp, validateApp } from "@surfaces-ui/spec";
import { AppView, lazyAnalyticsRenderers } from "@surfaces-ui/spec/react";
import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { Backend, ProjectState } from "./backend.js";
import { RunState } from "./gen/studio/v1/workflow_pb.js";
import { sampleStarters } from "./sample.js";
import { ToolboxArea, WorkflowArea } from "./Workflow.js";

type Area = "build" | "workflow" | "toolbox" | "data" | "context" | "services" | "history";
/** The areas of one project, in the order the work goes: say what is wanted, make it repeatable, then what it stands on. */
const AREAS: { id: Area; label: string }[] = [
  { id: "build", label: "Build" },
  { id: "workflow", label: "Workflow" },
  { id: "data", label: "Data" },
  { id: "context", label: "Context" },
  { id: "services", label: "Services" },
  { id: "history", label: "History" },
];
const ALL_AREAS: Area[] = [...AREAS.map((a) => a.id), "toolbox"];

const noRuns = () => () => {};
const noFlow = () => undefined;

const liveStarters = ["Invoices arrive as files and someone retypes them. What can we do?", "What is in the toolbox?", "What does this project's workflow do?"];

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** Every problem in a document: its shape, then its routes, links, bindings and components. */
function problemsOf(app: AppDocument) {
  const parsed = parseApp(app);
  return "problems" in parsed ? parsed.problems : validateApp(parsed.app, analyticsCatalog);
}

export function Studio({ backend, onLeave }: { backend: Backend; onLeave?: () => void }) {
  const state = useSyncExternalStore(backend.subscribe, backend.get);
  const [area, setArea] = useState<Area>(() => ALL_AREAS.find((a) => a === location.hash.slice(1)) ?? "build");
  useEffect(() => {
    history.replaceState(null, "", `#${area}`);
  }, [area]);

  const flow = useSyncExternalStore(backend.flows?.subscribe ?? noRuns, backend.flows?.get ?? noFlow);
  const waiting = flow?.runs.filter((r) => r.state === RunState.WAITING).length ?? 0;
  // A project with no services has no use for their area; one with no workflow service behind it has no workflow.
  const areas = AREAS.filter((a) => (a.id !== "services" || state.services.length > 0) && (a.id !== "workflow" || backend.flows));

  return (
    <ThemeProvider>
      <DataSourceProvider dataSource={backend.dataSource}>
        <div className="studio">
          <header className="studio-bar">
            <nav aria-label="Where you are" className="studio-crumbs">
              {onLeave ? (
                <button type="button" className="studio-home" onClick={onLeave}>
                  Loom Studio<span className="studio-sr">: all projects</span>
                </button>
              ) : (
                <strong className="studio-home">Loom Studio</strong>
              )}
              <span aria-hidden="true" className="studio-crumb-mark">
                /
              </span>
              <strong className="studio-project" title={state.project.description}>
                {state.project.title}
              </strong>
            </nav>
            <nav aria-label="This project" className="studio-areas">
              {areas.map((a) => (
                <button key={a.id} type="button" className="studio-area" aria-current={area === a.id ? "page" : undefined} onClick={() => setArea(a.id)}>
                  {a.label}
                  {a.id === "workflow" && waiting > 0 && (
                    <span className="studio-count">
                      {waiting}
                      <span className="studio-sr"> waiting for a person</span>
                    </span>
                  )}
                </button>
              ))}
            </nav>
            {state.sample && <span className="studio-sample">Sample project · scripted agent</span>}
            <div className="studio-shared">
              {backend.flows && (
                <button type="button" className="studio-area" aria-current={area === "toolbox" ? "page" : undefined} onClick={() => setArea("toolbox")} title="Recipes and ingredients, shared by every project">
                  Toolbox
                </button>
              )}
              <details className="studio-theme">
                <summary className="studio-area">Theme</summary>
                <ThemePicker />
              </details>
            </div>
          </header>
          {/* The build area stays mounted, so a conversation and the page being looked at survive a visit to the workbench. */}
          <div hidden={area !== "build"} className="studio-area-body">
            <Build backend={backend} state={state} />
          </div>
          {area === "workflow" && <WorkflowArea backend={backend} dataEpoch={state.dataEpoch} />}
          {area === "toolbox" && <ToolboxArea backend={backend} />}
          {area === "data" && <DataArea state={state} />}
          {area === "context" && <ContextArea backend={backend} state={state} />}
          {area === "services" && <ServicesArea backend={backend} state={state} />}
          {area === "history" && <HistoryArea backend={backend} state={state} />}
        </div>
      </DataSourceProvider>
    </ThemeProvider>
  );
}

function Build({ backend, state }: { backend: Backend; state: ProjectState }) {
  const [path, setPath] = useState("/");
  const [width, setWidth] = useState<"desk" | "phone">("desk");
  const problems = useMemo(() => problemsOf(state.app), [state.app]);
  const latest = state.versions[0];
  return (
    <div className="studio-build">
      <section className="studio-chat" aria-label="Conversation with the agent">
        <Chat key={state.project.id} agent={backend.agent} storage={backend.conversation} height="100%" starters={state.sample ? sampleStarters : liveStarters} placeholder="Say what the app should do, or what to change" />
      </section>
      <section className="studio-preview" aria-label="The app">
        <div className="studio-preview-bar">
          <span className="studio-route" aria-label="Page being shown">
            {path}
          </span>
          <span className="studio-version" aria-live="polite">
            Version {state.version}
            {latest?.note ? ` · ${latest.note}` : ""}
          </span>
          <span className="studio-widths" role="group" aria-label="Preview width">
            <button type="button" className="studio-toggle" aria-pressed={width === "desk"} onClick={() => setWidth("desk")}>
              Desktop
            </button>
            <button type="button" className="studio-toggle" aria-pressed={width === "phone"} onClick={() => setWidth("phone")}>
              Phone
            </button>
          </span>
        </div>
        <div className="studio-frame" data-width={width}>
          {problems.length > 0 ? (
            <div role="alert" className="studio-problems">
              <h2>This version has problems and is not drawn</h2>
              <ul>
                {problems.map((p) => (
                  <li key={`${p.path}${p.message}`}>
                    <code>{p.path}</code> {p.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="studio-app sf-container">
              <AppView key={state.dataEpoch} app={state.app} catalog={analyticsCatalog} renderers={lazyAnalyticsRenderers} location={path} onNavigate={setPath} {...(backend.operations ? { operations: backend.operations } : {})} />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function DataArea({ state }: { state: ProjectState }) {
  const [table, setTable] = useState(state.sample ? "accounts" : "");
  return (
    <div className="studio-work studio-data">
      <aside className="studio-side" aria-label="Tables">
        <h2>Tables</h2>
        <SchemaExplorer key={state.dataEpoch} sourceId="app" height={520} onSelect={(_ref, t) => t.ref?.table && setTable(t.ref.table)} />
      </aside>
      <div className="studio-main">
        {table ? (
          <>
            <h2>
              <code>{table}</code>
            </h2>
            <div className="sf-container">
              <DataGrid key={`${table}${state.dataEpoch}`} sourceId="app" sql={`SELECT * FROM ${table}`} height={300} />
            </div>
          </>
        ) : (
          <p className="studio-hint">Pick a table to look at its rows. A new project has none until the agent makes them or you load a file.</p>
        )}
        <h2>How this database was built</h2>
        <p className="studio-hint">Every statement that changed the database is kept in the project folder, in order. Running them on an empty database builds it again, here or wherever the app is left.</p>
        <ol className="studio-changes">
          {state.changes.map((c) => (
            <li key={c.number}>
              <details>
                <summary>
                  <span className="studio-num">{String(c.number).padStart(4, "0")}</span> {c.summary} <time dateTime={c.appliedAt}>{when(c.appliedAt)}</time>
                </summary>
                <pre>{c.sql}</pre>
              </details>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function ContextArea({ backend, state }: { backend: Backend; state: ProjectState }) {
  const [draft, setDraft] = useState(state.notes);
  const id = useId();
  const given = useMemo(() => `${draft.trim()}\n\n## Tables\n\n${state.changes.filter((c) => c.sql.startsWith("CREATE TABLE")).map((c) => c.sql.replace(/^CREATE TABLE /, "- ").replace(/\s+/g, " ")).join("\n")}`, [draft, state.changes]);
  const tokens = Math.round(given.length / 4);
  return (
    <div className="studio-work studio-context">
      <div className="studio-main">
        <h2 id={id}>Notes for agents</h2>
        <p className="studio-hint">What the app is for, what its words mean and the rules to keep. The agent reads this before it changes anything, and adds to it when you tell it something worth keeping.</p>
        <textarea aria-labelledby={id} className="studio-notes" value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck />
        <div className="studio-actions">
          <button type="button" className="sf-button" data-variant="primary" disabled={draft === state.notes} onClick={() => backend.saveNotes(draft)}>
            Save notes
          </button>
          {draft !== state.notes && <span className="studio-hint">Not saved yet</span>}
        </div>
      </div>
      <aside className="studio-side studio-given" aria-label="What the agent is given">
        <h2>What the agent is given</h2>
        <p className="studio-hint">About {tokens.toLocaleString()} tokens: the notes, then each table with its columns and types. Never a row value.</p>
        <pre>{given}</pre>
      </aside>
    </div>
  );
}

function ServicesArea({ backend, state }: { backend: Backend; state: ProjectState }) {
  return (
    <div className="studio-work studio-services">
      <div className="studio-main">
        <h2>Services</h2>
        <p className="studio-hint">Small programs the app runs beside its pages, written by the agent into the project folder. Go first; Python where a library needs it.</p>
        {state.services.length === 0 && <p className="studio-hint">This project has no services.</p>}
        <ul className="studio-cards">
          {state.services.map((s) => (
            <li key={s.name} className="studio-card">
              <div className="studio-card-head">
                <h3>{s.name}</h3>
                <span className="studio-tag">{s.language === "go" ? "Go" : "Python"}</span>
                <span className="studio-status" data-running={s.running}>
                  {s.running ? "Running" : "Stopped"}
                </span>
                <button type="button" className="sf-button" onClick={() => backend.setServiceRunning(s.name, !s.running)}>
                  {s.running ? "Stop" : "Start"}
                </button>
              </div>
              <p>{s.description}</p>
              <p className="studio-hint">
                Reached at <code>{s.path}</code>
              </p>
              <pre aria-label={`Last lines from ${s.name}`}>{s.log.slice(-6).join("\n")}</pre>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function HistoryArea({ backend, state }: { backend: Backend; state: ProjectState }) {
  return (
    <div className="studio-work studio-history">
      <div className="studio-main">
        <h2>Versions of the app</h2>
        <p className="studio-hint">Each change the agent or a person kept. Restoring one makes a new version; nothing is lost.</p>
        <ol className="studio-versions" reversed>
          {state.versions.map((v) => (
            <li key={v.version} className="studio-card">
              <div className="studio-card-head">
                <h3>Version {v.version}</h3>
                <span className="studio-tag">{v.author === "agent" ? "Agent" : v.author === "person" ? "You" : "Studio"}</span>
                <time dateTime={v.savedAt}>{when(v.savedAt)}</time>
                {v.version === state.version ? (
                  <span className="studio-status" data-running>
                    In use
                  </span>
                ) : (
                  <button type="button" className="sf-button" onClick={() => backend.restore(v.version)}>
                    Restore
                  </button>
                )}
              </div>
              <p>{v.note}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
