import { agentEditorAssist } from "@surfaces-ui/chat";
import { type EditorProblem, ObjectBrowser, QueryResult, SqlEditor, type SqlEditorError, formatSql, useDataSource, useSqlSchema } from "@surfaces-ui/components";
import type { TableSnapshot } from "@surfaces-ui/proto";
import { type PageDocument, analyticsCatalog } from "@surfaces-ui/spec";
import { SaveToLibrary } from "../SaveToLibrary.js";
import { useEffect, useMemo, useState } from "react";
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
  const [draft, setDraft] = useState(() => startSql(source));
  const [sql, setSql] = useState(draft);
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
    setSql(text);
    // Pressing Run always runs the query, even when the SQL has not changed.
    setRanAt(new Date().toISOString());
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
          <SqlEditor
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
          {kind === "memory" && (
            <p className="hint">
              The dev server is not running, so this page is using 5,000 sample rows held in memory, which only understands{" "}
              <code>SELECT * FROM orders</code>. Run <code>pnpm serve</code> and reload for full SQL over Parquet, Delta and
              Iceberg.
            </p>
          )}
        </section>

        <section className="card">
          <QueryResult
            sourceId={sourceId}
            sql={sql}
            timeTravel={timeTravel}
            notBefore={ranAt}
            height={440}
            onError={(message, info) => setError(message ? { message, line: info?.line, column: info?.column } : undefined)}
          />
        </section>
      </div>
    </div>
  );
}
