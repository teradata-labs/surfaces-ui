import { Chat } from "@surfaces-ui/chat";
import { DataGrid, DataSourceProvider, SchemaExplorer, ThemePicker, ThemeProvider } from "@surfaces-ui/components";
import { type AppDocument, analyticsCatalog, parseApp, validateApp } from "@surfaces-ui/spec";
import { AppView, lazyAnalyticsRenderers } from "@surfaces-ui/spec/react";
import { memoryStorage } from "@surfaces-ui/state";
import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { Backend, ProjectState } from "./backend.js";
import { sampleStarters } from "./sample.js";

type Area = "build" | "data" | "context" | "services" | "history";
const AREAS: { id: Area; label: string }[] = [
  { id: "build", label: "Build" },
  { id: "data", label: "Data" },
  { id: "context", label: "Context" },
  { id: "services", label: "Services" },
  { id: "history", label: "History" },
];

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** Every problem in a document: its shape, then its routes, links, bindings and components. */
function problemsOf(app: AppDocument) {
  const parsed = parseApp(app);
  return "problems" in parsed ? parsed.problems : validateApp(parsed.app, analyticsCatalog);
}

export function Studio({ backend }: { backend: Backend }) {
  const state = useSyncExternalStore(backend.subscribe, backend.get);
  const [area, setArea] = useState<Area>(() => (AREAS.find((a) => a.id === location.hash.slice(1))?.id ?? "build"));
  useEffect(() => {
    history.replaceState(null, "", `#${area}`);
  }, [area]);

  return (
    <ThemeProvider>
      <DataSourceProvider dataSource={backend.dataSource}>
        <div className="studio">
          <header className="studio-bar">
            <strong className="studio-name">Studio</strong>
            <span className="studio-project" title={state.project.description}>
              {state.project.title}
            </span>
            <nav aria-label="Areas" className="studio-areas">
              {AREAS.map((a) => (
                <button key={a.id} type="button" className="studio-area" aria-current={area === a.id ? "page" : undefined} onClick={() => setArea(a.id)}>
                  {a.label}
                </button>
              ))}
            </nav>
            {state.sample && <span className="studio-sample">Sample project · scripted agent</span>}
            <details className="studio-theme">
              <summary>Theme</summary>
              <ThemePicker />
            </details>
          </header>
          {/* The build area stays mounted, so a conversation and the page being looked at survive a visit to the workbench. */}
          <div hidden={area !== "build"} className="studio-area-body">
            <Build backend={backend} state={state} />
          </div>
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
  const storage = useMemo(() => memoryStorage(), []);
  const problems = useMemo(() => problemsOf(state.app), [state.app]);
  const latest = state.versions[0];
  return (
    <div className="studio-build">
      <section className="studio-chat" aria-label="Conversation with the agent">
        <Chat agent={backend.agent} storage={storage} height="100%" starters={sampleStarters} placeholder="Say what the app should do, or what to change" />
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
              <AppView app={state.app} catalog={analyticsCatalog} renderers={lazyAnalyticsRenderers} location={path} onNavigate={setPath} />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function DataArea({ state }: { state: ProjectState }) {
  const [table, setTable] = useState("accounts");
  return (
    <div className="studio-work studio-data">
      <aside className="studio-side" aria-label="Tables">
        <h2>Tables</h2>
        <SchemaExplorer sourceId="app" height={520} onSelect={(_ref, t) => t.ref?.table && setTable(t.ref.table)} />
      </aside>
      <div className="studio-main">
        <h2>
          <code>{table}</code>
        </h2>
        <div className="sf-container">
          <DataGrid key={table} sourceId="app" sql={`SELECT * FROM ${table}`} height={300} />
        </div>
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
