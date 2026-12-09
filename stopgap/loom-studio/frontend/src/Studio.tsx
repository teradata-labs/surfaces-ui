import { Chat } from "@surfaces-ui/chat";
import { DataGrid, DataSourceProvider, SchemaExplorer, ThemePicker, ThemeProvider } from "@surfaces-ui/components";
import { type AppDocument, analyticsCatalog, parseApp, validateApp } from "@surfaces-ui/spec";
import { AppView, lazyAnalyticsRenderers } from "@surfaces-ui/spec/react";
import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { Backend, ConnectionInfo, Connections, Plugins, ProjectState } from "./backend.js";
import type { Plugin } from "./gen/studio/v1/studio_pb.js";
import { RunState } from "./gen/studio/v1/workflow_pb.js";
import { sampleStarters } from "./sample.js";
import { ToolboxArea, WorkflowArea } from "./Workflow.js";

type Area = "build" | "workflow" | "toolbox" | "data" | "context" | "skills" | "services" | "history";
/** The areas of one project, in the order the work goes: say what is wanted, make it repeatable, then what it stands on. */
const AREAS: { id: Area; label: string }[] = [
  { id: "build", label: "Build" },
  { id: "workflow", label: "Workflow" },
  { id: "data", label: "Data" },
  { id: "context", label: "Context" },
  { id: "skills", label: "Skills" },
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
  const areas = AREAS.filter((a) => (a.id !== "services" || state.services.length > 0) && (a.id !== "workflow" || backend.flows) && (a.id !== "skills" || backend.plugins));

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
          {area === "data" && <DataArea backend={backend} state={state} />}
          {area === "context" && <ContextArea backend={backend} state={state} />}
          {area === "skills" && backend.plugins && <SkillsArea plugins={backend.plugins} />}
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

const KINDS: { id: string; label: string; hint: string }[] = [
  { id: "teradata", label: "Teradata", hint: "Work is sent to the Teradata system through Query Service and stays there." },
  { id: "postgres", label: "Postgres", hint: "Attached to the project's database; read as name.schema.table." },
  { id: "mysql", label: "MySQL", hint: "Attached to the project's database; read as name.schema.table." },
  { id: "duckdb", label: "DuckDB file", hint: "A file in the project's imports folder." },
  { id: "sqlite", label: "SQLite file", hint: "A file in the project's imports folder." },
  { id: "api", label: "API", hint: "An HTTP API that answers in JSON; a workflow step fetches from it." },
  { id: "mcp", label: "MCP server", hint: "Another system's tools. The agent reads with the ones the server marks as only reading; the rest run in a workflow step a person approves." },
  { id: "webhook", label: "Webhook", hint: "A Slack or Teams incoming webhook, for alerts and notify steps." },
];

const plainError = (error: unknown) => (error instanceof Error ? error.message.replace(/^\[[a-z_]+\]\s*/i, "") : String(error));

/** What the project reaches beside its own database, and a form for a person to add one. */
function ConnectionsPanel({ connections, epoch }: { connections: Connections; epoch: number }) {
  const [list, setList] = useState<ConnectionInfo[]>();
  const [kind, setKind] = useState("teradata");
  const [adding, setAdding] = useState(false);
  const [mcpProgram, setMcpProgram] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");

  useEffect(() => {
    let stale = false;
    void connections.list().then(
      (found) => !stale && setList(found),
      (error) => !stale && setProblem(plainError(error)),
    );
    return () => {
      stale = true;
    };
  }, [connections, epoch]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const lines = (name: string) =>
      text(name)
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
    setProblem("");
    setSaid("");
    setBusy(true);
    try {
      const summary = await connections.add({
        name: text("name"),
        kind,
        url: text("url"),
        system: text("system"),
        user: text("user"),
        database: text("database"),
        header: text("header"),
        file: text("file"),
        secret: text("secret"),
        write: form.get("write") === "on",
        command: kind === "mcp" && mcpProgram ? text("command") : "",
        args: kind === "mcp" && mcpProgram ? lines("args") : [],
        env: kind === "mcp" && mcpProgram ? lines("env") : [],
      });
      setSaid(summary);
      setAdding(false);
      setList(await connections.list());
    } catch (error) {
      setProblem(plainError(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove(name: string) {
    setProblem("");
    setSaid("");
    try {
      await connections.remove(name);
      setList(await connections.list());
    } catch (error) {
      setProblem(plainError(error));
    }
  }

  const database = kind === "postgres" || kind === "mysql";
  const fileKind = kind === "duckdb" || kind === "sqlite";
  const where = (c: ConnectionInfo) => (c.kind === "teradata" ? [c.url, c.system, c.user && `as ${c.user}`, c.database && `database ${c.database}`].filter(Boolean).join(" · ") : c.command ? [c.command, ...c.args].join(" ") : c.url || c.file || "");
  return (
    <section className="studio-connections" aria-labelledby="studio-connections-title">
      <h2 id="studio-connections-title">Connections</h2>
      <p className="studio-hint">
        What this project reaches beside its own database. A password, key or connection string is never typed here: it is kept in an environment variable where Studio runs, and the connection holds that variable's name.
      </p>
      {list && list.length === 0 && <p className="studio-hint">There are none yet.</p>}
      {list && list.length > 0 && (
        <ul className="studio-cards">
          {list.map((c) => (
            <li key={c.name} className="studio-card">
              <div className="studio-card-head">
                <h3>
                  <code>{c.name}</code>
                </h3>
                <span className="studio-tag">{KINDS.find((k) => k.id === c.kind)?.label ?? c.kind}</span>
                <span className="studio-tag">{c.kind === "webhook" ? "Send" : c.kind === "mcp" ? "Tools" : c.write ? "Read and write" : "Read only"}</span>
                <button type="button" className="sf-button" onClick={() => void remove(c.name)}>
                  Remove<span className="studio-sr"> {c.name}</span>
                </button>
              </div>
              {where(c) && <p>{where(c)}</p>}
              {c.secret && (
                <p className="studio-hint">
                  Reads <code>{c.secret}</code>
                  {c.secretSet ? "" : ": not set where Studio runs. Set it and start Studio again."}
                </p>
              )}
              {c.env.length > 0 && (
                <p className="studio-hint">
                  The program is given <code>{c.env.join(", ")}</code>
                </p>
              )}
              {c.problem && (
                <p role="status" className="studio-notice">
                  {c.problem}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {said && (
        <p role="status" className="studio-hint">
          {said.charAt(0).toUpperCase() + said.slice(1)}.
        </p>
      )}
      {!adding ? (
        <button type="button" className="sf-button" onClick={() => setAdding(true)}>
          Add a connection
        </button>
      ) : (
        <form className="studio-handover" onSubmit={add}>
          <label>
            Kind
            <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
            <span className="studio-hint">{KINDS.find((k) => k.id === kind)?.hint}</span>
          </label>
          <label>
            Name <span className="studio-hint">Letters, digits and underscores. Steps and SQL refer to it by this.</span>
            <input name="name" required maxLength={63} pattern="[A-Za-z_][A-Za-z0-9_]*" autoComplete="off" />
          </label>
          {kind === "teradata" && (
            <>
              <label>
                Query Service address <span className="studio-hint">For example https://vantage.example.com:1443</span>
                <input name="url" type="url" required autoComplete="off" />
              </label>
              <label>
                System name <span className="studio-hint">As Query Service knows it.</span>
                <input name="system" required autoComplete="off" />
              </label>
              <label>
                User <span className="studio-hint">Leave empty when the variable holds a JWT.</span>
                <input name="user" autoComplete="off" />
              </label>
              <label>
                Default database <span className="studio-hint">Optional.</span>
                <input name="database" autoComplete="off" />
              </label>
            </>
          )}
          {kind === "api" && (
            <>
              <label>
                Address <span className="studio-hint">For example https://api.example.com/v2</span>
                <input name="url" type="url" required autoComplete="off" />
              </label>
              <label>
                Header the key goes in <span className="studio-hint">Empty sends Authorization: Bearer.</span>
                <input name="header" autoComplete="off" />
              </label>
            </>
          )}
          {kind === "mcp" && (
            <>
              <label className="studio-check">
                <input type="checkbox" checked={mcpProgram} onChange={(e) => setMcpProgram(e.target.checked)} /> The server is a program on this machine
                <span className="studio-hint">Studio starts it and talks to it directly. Only a person can add one; the agent cannot.</span>
              </label>
              {!mcpProgram ? (
                <>
                  <label>
                    Address <span className="studio-hint">For example https://mcp.example.com/mcp</span>
                    <input name="url" type="url" required autoComplete="off" />
                  </label>
                  <label>
                    Header the key goes in <span className="studio-hint">Empty sends Authorization: Bearer.</span>
                    <input name="header" autoComplete="off" />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Program <span className="studio-hint">Its name when it is on the PATH, or its full path. For example npx or uvx.</span>
                    <input name="command" required autoComplete="off" />
                  </label>
                  <label>
                    Arguments <span className="studio-hint">One on each line. No keys here.</span>
                    <textarea name="args" rows={3} autoComplete="off" />
                  </label>
                  <label>
                    Environment variables it is given <span className="studio-hint">Their NAMES, one on each line. The program sees these and little else of Studio's environment.</span>
                    <textarea name="env" rows={2} autoComplete="off" />
                  </label>
                </>
              )}
            </>
          )}
          {fileKind && (
            <label>
              File <span className="studio-hint">Its name in the project's imports folder.</span>
              <input name="file" required autoComplete="off" />
            </label>
          )}
          {!fileKind && !(kind === "mcp" && mcpProgram) && (
            <label>
              Environment variable{" "}
              <span className="studio-hint">
                The NAME of the variable that holds {kind === "teradata" ? "the password (or a JWT)" : database ? "the connection string" : kind === "webhook" ? "the webhook's address" : kind === "mcp" ? "the key; empty when the server needs none" : "the key; empty when the API needs none"}. Not the
                value.
              </span>
              <input name="secret" required={kind !== "api" && kind !== "mcp"} pattern="[A-Za-z_][A-Za-z0-9_]*" autoComplete="off" />
            </label>
          )}
          {kind !== "api" && kind !== "webhook" && kind !== "mcp" && (
            <label className="studio-check">
              <input name="write" type="checkbox" /> The project may write to it
              <span className="studio-hint">Writes still wait for a person's approval in a workflow.</span>
            </label>
          )}
          <div className="studio-row">
            <button type="submit" className="sf-button" data-variant="primary" disabled={busy}>
              {busy ? "Trying it" : "Connect"}
            </button>
            <button type="button" className="sf-button" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {problem && (
        <p role="alert" className="studio-error">
          {problem}
        </p>
      )}
    </section>
  );
}

function DataArea({ backend, state }: { backend: Backend; state: ProjectState }) {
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
        {backend.connections && <ConnectionsPanel connections={backend.connections} epoch={state.dataEpoch} />}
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

/** What the engineer brought to the project: skills the agent reads, recipes, and MCP servers to connect. */
function SkillsArea({ plugins }: { plugins: Plugins }) {
  const [list, setList] = useState<Plugin[]>();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");
  const load = useCallback(async () => {
    try {
      setList(await plugins.list());
    } catch (error) {
      setProblem(plainError(error));
    }
  }, [plugins]);
  useEffect(() => {
    void load();
  }, [load]);

  async function attempt(what: string, work: () => Promise<string | void>) {
    setProblem("");
    setSaid("");
    setBusy(what);
    try {
      const summary = await work();
      if (summary) setSaid(summary);
      await load();
    } catch (error) {
      setProblem(plainError(error));
    } finally {
      setBusy("");
    }
  }

  function install(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    void attempt("install", async () => {
      const summary = await plugins.install(text("source"), text("secret"));
      form.reset();
      return summary;
    });
  }

  return (
    <div className="studio-work studio-services">
      <div className="studio-main">
        <h2>Skills and plugins</h2>
        <p className="studio-hint">
          What you bring to this project from your own toolbox. A skill is guidance for one kind of job, which the agent reads when that job comes up and follows. A plugin is a folder of skills, with
          recipes and MCP servers when it has them. Each is copied into the project's folder, so the project carries it wherever it is handed over. Only a person installs one: it changes what the agent
          is told. Studio runs no code a plugin brings.
        </p>
        {list && list.length === 0 && <p className="studio-hint">This project carries none yet.</p>}
        <ul className="studio-cards">
          {list?.map((p) => (
            <li key={(p.loneSkill ? "skill/" : "plugin/") + p.name} className="studio-card">
              <div className="studio-card-head">
                <h3>{p.title || p.name}</h3>
                <span className="studio-tag">{p.loneSkill ? "Skill" : "Plugin"}</span>
                {p.version && <span className="studio-tag">{p.version}</span>}
                {p.changed && <span className="studio-status">Changed since it was installed</span>}
                <button type="button" className="sf-button" disabled={busy !== ""} onClick={() => void attempt("remove", () => plugins.remove(p.name))}>
                  Remove<span className="studio-sr"> {p.name}</span>
                </button>
              </div>
              {p.description && <p>{p.description}</p>}
              <p className="studio-hint">
                From <code>{p.source}</code>
                {p.ref && ` at ${p.ref}`}
                {p.commit && ` (commit ${p.commit.slice(0, 10)})`}
                {p.installedBy && `, installed by ${p.installedBy}`}
                {p.installedAt && ` on ${p.installedAt.slice(0, 10)}`}. To update it, install it again from the same place.
              </p>
              {!p.loneSkill && p.skills.length > 0 && (
                <>
                  <h4>Skills the agent can read</h4>
                  <ul>
                    {p.skills.map((s) => (
                      <li key={s.name}>
                        <code>{s.name}</code>: {s.description}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {p.recipes.length > 0 && (
                <p>
                  Recipes it adds to this project's toolbox: {p.recipes.map((r) => <code key={r}>{r}</code>).reduce<ReactNode[]>((all, one) => (all.length ? [...all, ", ", one] : [one]), [])}
                </p>
              )}
              {p.servers.length > 0 && (
                <>
                  <h4>MCP servers it describes</h4>
                  <ul>
                    {p.servers.map((s) => (
                      <li key={s.name}>
                        <code>{s.name}</code>: {s.command ? <code>{[s.command, ...s.args].join(" ")}</code> : s.url}
                        {s.secret && (
                          <>
                            , key in <code>{s.secret}</code>
                          </>
                        )}
                        {s.env.length > 0 && (
                          <>
                            , given <code>{s.env.join(", ")}</code>
                          </>
                        )}
                        .{" "}
                        {s.connected ? (
                          <span className="studio-tag">Connected</span>
                        ) : s.problem ? (
                          <span className="studio-hint">Not connected as written: {s.problem}</span>
                        ) : (
                          <button type="button" className="sf-button" disabled={busy !== ""} onClick={() => void attempt("connect", () => plugins.connect(p.name, s.name))}>
                            Connect<span className="studio-sr"> {s.name}</span>
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {p.unused.length > 0 && (
                <ul className="studio-hint">
                  {p.unused.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        {said && (
          <p role="status" className="studio-hint">
            {said}.
          </p>
        )}
        <form className="studio-handover" onSubmit={install}>
          <h3>Install a plugin or a skill</h3>
          <label>
            Where it is{" "}
            <span className="studio-hint">
              A folder on this machine, by its whole path, or a place on GitHub: owner/repo, owner/repo/folder, either with @branch or @tag, or its github.com address. A folder with a SKILL.md is one
              skill; one with a plugin.json or a skills folder is a plugin.
            </span>
            <input name="source" required autoComplete="off" />
          </label>
          <label>
            Environment variable with a GitHub token{" "}
            <span className="studio-hint">Only for a private repository. The NAME of the variable, not the token.</span>
            <input name="secret" pattern="[A-Za-z_][A-Za-z0-9_]*" autoComplete="off" />
          </label>
          <div className="studio-row">
            <button type="submit" className="sf-button" data-variant="primary" disabled={busy !== ""}>
              {busy === "install" ? "Copying it" : "Install"}
            </button>
          </div>
        </form>
        {problem && (
          <p role="alert" className="studio-error">
            {problem}
          </p>
        )}
      </div>
    </div>
  );
}

function ServicesArea({ backend, state }: { backend: Backend; state: ProjectState }) {
  return (
    <div className="studio-work studio-services">
      <div className="studio-main">
        <h2>Services</h2>
        <p className="studio-hint">
          Small programs kept in the project folder, in Go or Python, for what queries and pages cannot do. The agent writes them; a person reads the code and approves it before any of it is built or
          run. They run on this machine as you, with only the environment variables each one names.
        </p>
        {state.services.length === 0 && <p className="studio-hint">This project has no services.</p>}
        <ul className="studio-cards">
          {state.services.map((s) => (
            <ServiceCard key={s.name} backend={backend} service={s} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function ServiceCard({ backend, service: s }: { backend: Backend; service: ProjectState["services"][number] }) {
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const act = async (what: string, work: () => Promise<void>) => {
    setBusy(what);
    setProblem("");
    try {
      await work();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy("");
    }
  };
  const status = busy === "start" ? "Building and starting" : s.running ? "Running" : !s.approved ? "Waits for approval" : "Stopped";
  return (
    <li className="studio-card">
      <div className="studio-card-head">
        <h3>{s.name}</h3>
        <span className="studio-tag">{s.language === "go" ? "Go" : "Python"}</span>
        <span className="studio-status" data-running={s.running} role="status">
          {status}
        </span>
        {s.approved && (
          <button type="button" className="sf-button" disabled={busy !== ""} onClick={() => act(s.running ? "stop" : "start", () => backend.setServiceRunning(s.name, !s.running))}>
            {s.running ? "Stop" : "Start"}
          </button>
        )}
      </div>
      <p>{s.description}</p>
      {s.env.length > 0 && (
        <p className="studio-hint">
          It is given these environment variables, and no others: <code>{s.env.join(", ")}</code>
        </p>
      )}
      {s.approved ? (
        <p className="studio-hint">
          {s.approvedBy ? `Approved by ${s.approvedBy}${s.approvedAt ? ` on ${s.approvedAt.slice(0, 10)}` : ""}. ` : ""}
          The app reaches it at <code>{s.path}</code>
        </p>
      ) : (
        <p className="studio-waiting">
          {backend.approveService
            ? "This code has not been approved as it is now. Nothing of it is built or run until you read it and approve it."
            : "This code is not as it was approved, so it does not run. Open the project in Studio to read and approve it."}
        </p>
      )}
      {s.files.length > 0 && (
        <details className="studio-code" open={!s.approved}>
          <summary>
            The code ({s.files.length} {s.files.length === 1 ? "file" : "files"})
          </summary>
          {s.files.map((f) => (
            <figure key={f.path}>
              <figcaption>{f.path}</figcaption>
              {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard */}
              <pre tabIndex={0} aria-label={`${f.path} of ${s.name}`}>
                {f.text}
              </pre>
            </figure>
          ))}
        </details>
      )}
      {!s.approved && backend.approveService && (
        <button type="button" className="sf-button" data-variant="primary" disabled={busy !== ""} onClick={() => act("approve", () => backend.approveService?.(s.name, s.digest) ?? Promise.resolve())}>
          I have read this code. Approve it
        </button>
      )}
      {(problem || s.error) && (
        <p role="alert" className="studio-error">
          {problem || s.error}
        </p>
      )}
      {s.log.length > 0 && (
        <details className="studio-code">
          <summary>Last lines it wrote</summary>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard */}
          <pre tabIndex={0} aria-label={`Last lines from ${s.name}`}>
            {s.log.slice(-40).join("\n")}
          </pre>
        </details>
      )}
    </li>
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
