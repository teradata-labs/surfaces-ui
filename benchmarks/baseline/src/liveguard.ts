/**
 * What the live-query track may never fetch. Nothing here is read from the database: it is the list of columns that are left
 * out of the schema the model is shown and that a statement may not name, by table, so a name or a free-text note is never selected.
 *
 * - People and accounts: names (`full_name`, `name_key`), the customer number, contact details.
 * - Free text a person wrote: a service detail, an activity description, a contact note, delay notes and their AI summaries.
 * - Codes that name a person: buyer codes and who reported a delay; an engine's serial number.
 *
 * `customer_id` is an internal number and stays. The check is by table: a column is refused only in a statement that also names its table
 * (`detail` is a column of `customer_service`, not a word to refuse everywhere), and `SELECT *` is refused on a table that has any.
 */
export const HIDDEN_BY_TABLE: Record<string, string[]> = {
  // customer_intelligence (retail bank)
  customer_profile: ["customer_number", "full_name", "name_key"],
  customer_service: ["detail"],
  customer_activity: ["description", "detail"],
  dp_journey: ["last_contact_note"],
  // GEA_PARTS_DEMO (engine parts)
  PURCHASE_ORDER: ["buyer_code"],
  DELAY_EVENT: ["reported_by", "free_text_notes", "ai_summary"],
  PART_MOVEMENT: ["notes"],
  WORK_ORDER: ["engine_serial"],
};

/** Contact details: refused in any statement, on any table, as they always were. */
export const CONTACT_COLUMNS = /\b(email_address|phone_number)\b/i;

const lower = (name: string) => name.toLowerCase();
const HIDDEN = new Map(Object.entries(HIDDEN_BY_TABLE).map(([table, columns]) => [lower(table), columns.map(lower)]));

/** The columns of `table` (any case) that are never shown or fetched. */
export const hiddenColumns = (table: string): string[] => HIDDEN.get(lower(table.split(".").pop() ?? table)) ?? [];

/** Whether a column of this table may be shown to the model. */
export const isHiddenColumn = (table: string, column: string): boolean => CONTACT_COLUMNS.test(column) || hiddenColumns(table).includes(lower(column));

const strip = (sql: string) => sql.replace(/'(?:[^']|'')*'/g, "''").replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");

/** One select (or any parenthesis): the tables it names directly in its own FROM and JOIN clauses, not those inside a subquery, and whether its list has a star. */
interface Frame {
  star: boolean;
  tables: string[];
  clause: "select" | "from" | "other";
}

/**
 * The reason a statement is refused, or undefined when it may run: a contact detail anywhere; a hidden column of a table the
 * statement names; `SELECT *` (or `t.*`) over a table that has a hidden column, at the same nesting level (a star over a
 * subquery is fine, which is how the engine wraps a page's query to sort and page it).
 */
export function refusal(sql: string, options: { allowStar?: boolean } = {}): string | undefined {
  if (CONTACT_COLUMNS.test(sql)) return "contact details are never fetched";
  const text = strip(sql);
  const words = new Set(text.toLowerCase().match(/[a-z_][a-z0-9_]*/g) ?? []);
  for (const [table, columns] of HIDDEN) {
    if (!words.has(table)) continue;
    const named = columns.find((c) => words.has(c));
    if (named) return `${table}.${named} is never fetched`;
  }
  if (options.allowStar) return undefined;
  // A star over a table with hidden columns, at the same nesting level.
  const stack: Frame[] = [{ star: false, tables: [], clause: "other" }];
  const done: Frame[] = [];
  const tokens = text.match(/\(|\)|,|\*|[A-Za-z_][A-Za-z0-9_$]*(?:\.[A-Za-z_][A-Za-z0-9_$]*)*(?:\.\*)?|"[^"]*"/g) ?? [];
  let previous = "";
  for (const token of tokens) {
    const frame = stack[stack.length - 1]!;
    const word = token.toLowerCase();
    if (token === "(") {
      stack.push({ star: false, tables: [], clause: "other" });
      previous = "(";
      continue;
    }
    if (token === ")") {
      const closed = stack.length > 1 ? stack.pop()! : frame;
      done.push(closed);
      previous = ")";
      continue;
    }
    if (word === "select") frame.clause = "select";
    else if (word === "from" || word === "join") frame.clause = "from";
    else if (["where", "group", "having", "order", "union", "intersect", "except", "qualify", "on", "using", "sample"].includes(word)) frame.clause = "other";
    else if (frame.clause === "select" && (token === "*" || token.endsWith(".*"))) {
      // count(*) sits in a parenthesis of its own whose clause is never "select", so it is not a list star.
      frame.star = true;
    } else if (frame.clause === "from" && /^[A-Za-z_"]/.test(token) && !["as", "inner", "left", "right", "full", "outer", "cross", "natural", "lateral"].includes(word)) {
      if (previous === "from" || previous === "join" || previous === ",") frame.tables.push(word.split(".").pop()!.replace(/"/g, ""));
    }
    previous = word;
  }
  done.push(...stack);
  for (const frame of done) {
    if (!frame.star) continue;
    const table = frame.tables.find((t) => HIDDEN.has(t));
    if (table) return `SELECT * over ${table}, which has columns that are never fetched: name the columns you need`;
  }
  return undefined;
}

/**
 * Why a statement is not read-only, or undefined when it is: only one `SELECT` or `WITH` (or the engine's own `EXPLAIN` of one) may run.
 * A second statement after a semicolon, DDL and DML are all refused; the engine's two session `SET` statements (time zone, query band) are let through. The page-facing connection and `query()` use it; the one
 * write path of the harness (`views.ts`) has its own connection and does not.
 */
export function readOnlyRefusal(sql: string): string | undefined {
  const text = strip(sql).trim().replace(/;\s*$/, "");
  if (text.includes(";")) return "only one statement may run at a time";
  // The engine's own session set-up (time zone, query band) changes no data; nothing else but a SELECT or WITH gets through.
  if (/^set\s+time\s+zone\b/i.test(text) || /^set\s+query_band\s*=\s*''\s+for\s+session$/i.test(text)) return undefined;
  if (!/^(explain\s+)?(select|with)\b/i.test(text)) return "only SELECT statements are run";
  return undefined;
}
