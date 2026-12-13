/** One query open in the workbench: what is in its editor, and what it last ran. */
export interface QueryTab {
  id: string;
  name: string;
  draft: string;
  /** The text of its last run; empty until it has run. */
  sql: string;
}

/** One run, as the history lists it. The SQL a person wrote, never a row of its answer. */
export interface QueryRun {
  sql: string;
  /** ISO time it was run. */
  at: string;
  rows?: number;
  ms?: number;
  failed?: boolean;
}

export interface QueryBook {
  tabs: QueryTab[];
  active: string;
  history: QueryRun[];
}

/** How many runs the history keeps. */
export const HISTORY_LIMIT = 30;

const key = (sourceId: string) => `surfaces.workbench.${sourceId}`;

export function startBook(sql: string): QueryBook {
  return { tabs: [{ id: "q1", name: "Query 1", draft: sql, sql }], active: "q1", history: [] };
}

/** The queries kept for a source in this browser, or a first one. Anything that is not a book is left behind. */
export function loadBook(sourceId: string, startSql: string): QueryBook {
  try {
    const kept = JSON.parse(localStorage.getItem(key(sourceId)) ?? "null") as Partial<QueryBook> | null;
    const tabs = Array.isArray(kept?.tabs) ? kept.tabs.filter((t): t is QueryTab => typeof t?.id === "string" && typeof t.name === "string" && typeof t.draft === "string").map((t) => ({ ...t, sql: typeof t.sql === "string" ? t.sql : "" })) : [];
    if (!tabs.length) return startBook(startSql);
    const history = Array.isArray(kept?.history) ? kept.history.filter((r): r is QueryRun => typeof r?.sql === "string" && typeof r.at === "string").slice(0, HISTORY_LIMIT) : [];
    return { tabs, active: tabs.some((t) => t.id === kept?.active) ? (kept!.active as string) : tabs[0]!.id, history };
  } catch {
    return startBook(startSql);
  }
}

export function saveBook(sourceId: string, book: QueryBook): void {
  try {
    localStorage.setItem(key(sourceId), JSON.stringify(book));
  } catch {
    // A browser that keeps nothing still works; the queries last as long as the page.
  }
}

/** A new empty query, named with the first number no open one has, and made the one shown. */
export function addTab(book: QueryBook, draft = ""): QueryBook {
  let n = 1;
  while (book.tabs.some((t) => t.name === `Query ${n}`)) n++;
  let id = `q${n}`;
  while (book.tabs.some((t) => t.id === id)) id += "x";
  return { ...book, tabs: [...book.tabs, { id, name: `Query ${n}`, draft, sql: "" }], active: id };
}

/** Closes a query; the last one cannot be closed. The one beside it is shown when it was the one shown. */
export function closeTab(book: QueryBook, id: string): QueryBook {
  if (book.tabs.length < 2) return book;
  const at = book.tabs.findIndex((t) => t.id === id);
  if (at < 0) return book;
  const tabs = book.tabs.filter((t) => t.id !== id);
  return { ...book, tabs, active: book.active === id ? tabs[Math.min(at, tabs.length - 1)]!.id : book.active };
}

export function changeTab(book: QueryBook, id: string, change: Partial<Pick<QueryTab, "draft" | "sql">>): QueryBook {
  return { ...book, tabs: book.tabs.map((t) => (t.id === id ? { ...t, ...change } : t)) };
}

/** A run at the top of the history; the same SQL run again moves up rather than being listed twice. */
export function recordRun(book: QueryBook, run: QueryRun): QueryBook {
  return { ...book, history: [run, ...book.history.filter((r) => r.sql.trim() !== run.sql.trim())].slice(0, HISTORY_LIMIT) };
}

/** A run's answer, written onto the newest run of that SQL. */
export function recordAnswer(book: QueryBook, sql: string, answer: Pick<QueryRun, "rows" | "ms" | "failed">): QueryBook {
  const at = book.history.findIndex((r) => r.sql === sql);
  if (at < 0) return book;
  return { ...book, history: book.history.map((r, i) => (i === at ? { ...r, ...answer } : r)) };
}
