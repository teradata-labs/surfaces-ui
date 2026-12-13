import { agentEditorAssist } from "@surfaces-ui/chat";
import { type EditorProblem, ObjectBrowser, QueryResult, SqlEditor, type SqlEditorError, formatSql, useDataSource, useSqlSchema } from "@surfaces-ui/components";
import type { TableSnapshot } from "@surfaces-ui/proto";
import { type PageDocument, analyticsCatalog } from "@surfaces-ui/spec";
import { SaveToLibrary } from "../SaveToLibrary.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { type QueryBook, addTab, changeTab, closeTab, loadBook, recordAnswer, recordRun, saveBook } from "../workbenchQueries.js";
import { useAgentChoice } from "../agentChoice.js";
import { agentFor } from "../composerAgent.js";
import { demoEditorAssist } from "../demoEditorAssist.js";
import { focusFor } from "../focus.js";
import { type ActiveSource, engineLabel, firstTable, startSql } from "../source.js";

/** SQL workbench: browse tables, write SQL, and explore the result as a table or chart. */
export function Workbench({ source }: { source: ActiveSource }) {
  const { sourceId, kind } = source;
  const dataSource = useDataSource();
  const schema = useSqlSchema(sourceId, { details: true });
  // The queries open on this source, each with its own text and last run, and the runs made: kept in this browser.
  const [book, setBook] = useState<QueryBook>(() => loadBook(sourceId, startSql(source)));
  const kept = useRef(sourceId);
  useEffect(() => {
    if (kept.current !== sourceId) {
      kept.current = sourceId;
      setBook(loadBook(sourceId, startSql(source)));
    } else saveBook(sourceId, book);
    // biome-ignore lint/correctness/useExhaustiveDependencies: the source object is new each render; its id is what changes.
  }, [sourceId, book]);
  const tab = book.tabs.find((t) => t.id === book.active) ?? book.tabs[0]!;
  const { draft, sql } = tab;
  const setDraft = (next: string | ((current: string) => string)) =>
    setBook((current) => {
      const now = current.tabs.find((t) => t.id === current.active);
      return now ? changeTab(current, now.id, { draft: typeof next === "function" ? next(now.draft) : next }) : current;
    });
  const [error, setError] = useState<SqlEditorError | undefined>();
  const [ranAt, setRanAt] = useState(() => new Date().toISOString());
  const [snapshots, setSnapshots] = useState<TableSnapshot[]>([]);
  const [snapshot, setSnapshot] = useState("");
  const [unformatted, setUnformatted] = useState<EditorProblem | undefined>();

  // Help in the editor comes from the model picked for the playground (in any composer's Model menu); with none
  // picked, from rules that say they are rules. A model is asked only on Fix and Explain here: a suggestion at every
  // pause would be a call each.
  const choice = useAgentChoice(kind === "server");
  const first = firstTable(source);
  const assist = useMemo(
    () => (choice.picked.kind === "scripted" ? demoEditorAssist : agentEditorAssist(agentFor(choice.picked, source.dataSource, focusFor(sourceId, first), undefined, source.semantics, choice.model), { complete: false })),
    // biome-ignore lint/correctness/useExhaustiveDependencies: App hands each area a fresh source object; the agent depends on what it reads.
    [choice.picked, choice.model, source.dataSource, sourceId, first],
  );

  // A query over exactly one table can be read as of an earlier snapshot.
  const table = useMemo(() => {
    const name = /^\s*select\s+.+\s+from\s+"?(\w+)"?\s*;?\s*$/is.exec(sql)?.[1]?.toLowerCase();
    return Object.keys(schema).find((t) => t.toLowerCase() === name);
  }, [sql, schema]);

  useEffect(() => {
    setSnapshot("");
    setSnapshots([]);
    if (!table) return;
    let current = true;
    dataSource
      .listSnapshots({ sourceId, ref: { table } })
      .then((response) => current && setSnapshots(response.snapshots))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [dataSource, sourceId, table]);

  const run = (text: string) => {
    setError(undefined);
    // Pressing Run always runs the query, even when the SQL has not changed.
    const at = new Date().toISOString();
    setBook((current) => recordRun(changeTab(current, current.active, { sql: text }), { sql: text, at }));
    setRanAt(at);
  };
  const insert = (name: string) => setDraft((current) => (/\s$/.test(current) || current === "" ? current + name : `${current} ${name}`));
  // The same formatter as Shift+Alt+F, for people who do not know the key.
  const format = () => {
    formatSql(draft, "duckdb").then(
      (next) => {
        setUnformatted(undefined);
        setDraft(next);
      },
      (failure: unknown) => setUnformatted({ message: `This could not be formatted: ${failure instanceof Error ? failure.message : String(failure)}`, severity: "warning" }),
    );
  };
  // The query as a data-explorer surface: a page whose root is a QueryResult. It is the query in the editor, as
  // written, whether or not it has been run: what a person sees is what is saved.
  const explorer = useMemo<PageDocument>(
    () => ({ id: "workbench-query", title: `Query on ${sourceId}`, catalogId: analyticsCatalog.id, components: [{ id: "root", component: "QueryResult", sourceId, sql: draft }] }),
    [sourceId, draft],
  );
  const timeTravel = snapshot && table ? { at: { case: "snapshotId" as const, value: snapshot }, table } : undefined;

  return (
    <div className="workbench">
      <aside className="card side" aria-label="Schema">
        <div className="card-head">
          <h2>Tables</h2>
          <span className={kind === "memory" ? "badge warn" : "badge"}>{engineLabel(source)}</span>
        </div>
        <ObjectBrowser sourceId={sourceId} discovery={source.discovery} height={520} onInsert={insert} onUseSql={(statement) => setDraft(statement)} />
        <p className="hint">
          Open a table to see its columns and the tables it joins with. Double-click or drag a name into the editor; double-click a join
          to insert its JOIN clause. Right-click anything (or press Shift+F10) for SQL and details.
        </p>
      </aside>

      <div className="stage">
        <section className="card">
          <div className="query-tabs" role="group" aria-label="Queries">
            {book.tabs.map((t) => (
              <span key={t.id} className="query-tab" data-active={t.id === tab.id || undefined}>
                <button
                  type="button"
                  className="query-tab-name"
                  aria-pressed={t.id === tab.id}
                  onClick={() => {
                    setError(undefined);
                    setBook((current) => ({ ...current, active: t.id }));
                  }}
                >
                  {t.name}
                </button>
                {book.tabs.length > 1 && (
                  <button type="button" className="query-tab-close" aria-label={`Close ${t.name}`} title={`Close ${t.name}`} onClick={() => setBook((current) => closeTab(current, t.id))}>
                    ×
                  </button>
                )}
              </span>
            ))}
            <button
              type="button"
              className="btn small"
              onClick={() => {
                setError(undefined);
                setBook((current) => addTab(current));
              }}
            >
              New query
            </button>
          </div>
          <SqlEditor
            key={tab.id}
            value={draft}
            onChange={(next) => {
              setDraft(next);
              setUnformatted(undefined);
              // The error was about the text that ran; once that changes it marks the wrong place.
              setError(undefined);
            }}
            onRun={run}
            assist={assist}
            problems={unformatted ? [unformatted] : undefined}
            dialect="duckdb"
            schema={schema}
            error={error}
            minHeight={110}
            placeholder="SELECT …"
          />
          <div className="actions">
            <button type="button" className="btn primary" onClick={() => run(draft)}>
              Run query
            </button>
            <span className="hint">⌘/Ctrl + Enter runs it, or only what is selected</span>
            <button type="button" className="btn" onClick={format} title="Shift + Alt + F">
              Format
            </button>
            <SaveToLibrary source={source} page={explorer} defaultKind="data-explorer" defaultTags={[sourceId]} label="Save to library" />
            {snapshots.length > 0 && (
              <label className="inline">
                <span>Read as of</span>
                <select value={snapshot} onChange={(e) => setSnapshot(e.target.value)}>
                  <option value="">Latest</option>
                  {snapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.committedAt ? s.committedAt.slice(0, 19).replace("T", " ") : `Version ${s.id}`}
                      {s.id.length < 6 ? ` (v${s.id})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {book.history.length > 0 && (
            <details className="query-history">
              <summary>
                History <span className="hint">{book.history.length === 1 ? "1 run" : `${book.history.length} runs`}, kept in this browser</span>
              </summary>
              <ul>
                {book.history.map((r) => (
                  <li key={`${r.at}:${r.sql}`}>
                    <button type="button" className="btn small" onClick={() => setDraft(r.sql)} aria-label={`Put this query in the editor: ${r.sql.replace(/\s+/g, " ").slice(0, 80)}`}>
                      Use
                    </button>
                    <code>{r.sql.replace(/\s+/g, " ")}</code>
                    <span className="hint">
                      {new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      {r.failed ? " · failed" : r.rows !== undefined ? ` · ${r.rows.toLocaleString()} ${r.rows === 1 ? "row" : "rows"}` : ""}
                      {r.ms !== undefined && !r.failed ? ` · ${r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {kind === "memory" && (
            <p className="hint">
              The dev server is not running, so this page is using 5,000 sample rows held in memory, which only understands{" "}
              <code>SELECT * FROM orders</code>. Run <code>pnpm serve</code> and reload for full SQL over Parquet, Delta and
              Iceberg.
            </p>
          )}
        </section>

        <section className="card">
          {!sql.trim() ? (
            <p className="hint">Nothing has run in {tab.name} yet. Write a query above, or describe one, and press Run query.</p>
          ) : (
          <QueryResult
            key={tab.id}
            sourceId={sourceId}
            sql={sql}
            timeTravel={timeTravel}
            notBefore={ranAt}
            height={440}
            onError={(message, info) => setError(message ? { message, line: info?.line, column: info?.column } : undefined)}
            onLoaded={(load) => setBook((current) => recordAnswer(current, sql, load))}
          />
          )}
        </section>
      </div>
    </div>
  );
}
