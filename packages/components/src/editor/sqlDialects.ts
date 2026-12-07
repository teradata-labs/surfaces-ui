import { type CompletionSource, snippetCompletion } from "@codemirror/autocomplete";
import { PostgreSQL, SQLDialect, type SQLNamespace, StandardSQL, keywordCompletionSource, schemaCompletionSource } from "@codemirror/lang-sql";
import { LanguageSupport } from "@codemirror/language";
import type { SqlFunction } from "./sqlFunctions.js";

// Standard SQL's words as @codemirror/lang-sql has them (MIT), which it does not export. A dialect given its own
// keywords is given only those, so a dialect built on standard SQL starts from these. sqlDialects.test.ts fails if
// lang-sql's standard dialect knows a word these lack.
export const STANDARD_KEYWORDS = "absolute action add after all allocate alter and any are as asc assertion at authorization before begin between both breadth by call cascade cascaded case cast catalog check close collate collation column commit condition connect connection constraint constraints constructor continue corresponding count create cross cube current current_date current_default_transform_group current_transform_group_for_type current_path current_role current_time current_timestamp current_user cursor cycle data day deallocate declare default deferrable deferred delete depth deref desc describe descriptor deterministic diagnostics disconnect distinct do domain drop dynamic each else elseif end end-exec equals escape except exception exec execute exists exit external fetch first for foreign found from free full function general get global go goto grant group grouping handle having hold hour identity if immediate in indicator initially inner inout input insert intersect into is isolation join key language last lateral leading leave left level like limit local localtime localtimestamp locator loop map match method minute modifies module month names natural nesting new next no none not of old on only open option or order ordinality out outer output overlaps pad parameter partial path prepare preserve primary prior privileges procedure public read reads recursive redo ref references referencing relative release repeat resignal restrict result return returns revoke right role rollback rollup routine row rows savepoint schema scroll search second section select session session_user set sets signal similar size some space specific specifictype sql sqlexception sqlstate sqlwarning start state static system_user table temporary then timezone_hour timezone_minute to trailing transaction translation treat trigger under undo union unique unnest until update usage user using value values view when whenever where while with without work write year zone ";
export const STANDARD_TYPES = "array binary bit boolean char character clob date decimal double float int integer interval large national nchar nclob numeric object precision real smallint time timestamp varchar varying ";

export type SqlEditorDialect = "standard" | "duckdb" | "postgres" | "teradata";

// Words each engine adds to the language it is closest to, for highlighting and completion.
const TERADATA = {
  keywords:
    "qualify sample top volatile multiset locking access hashrow hashbucket hashamp casespecific case_n range_n period normalize expand prior title named format nowait mload fallback journal checksum compress ordered analytic replace macro procedure exec execute collect statistics help show explain ins upd del sel",
  builtin:
    "zeroifnull nullifzero oreplace otranslate regexp_substr regexp_replace regexp_instr regexp_similar regexp_split_to_table strtok add_months last_day next_day months_between trunc round instr index position td_day_of_week td_day_of_month td_day_of_year td_week_of_year td_month_of_year td_month_begin td_month_end td_week_begin td_week_end td_year_begin td_year_end td_quarter_begin td_quarter_end extract cast coalesce nvl nvl2 greatest least char_length characters bytes hashrow current_date current_time current_timestamp",
  types: "byteint varbyte graphic vargraphic period number clob blob json xml st_geometry interval",
};
const DUCKDB = {
  keywords: "qualify pivot unpivot exclude replace columns describe summarize attach detach install load pragma asof positional using sample tablesample macro",
  builtin:
    "read_parquet read_csv read_csv_auto read_json read_json_auto glob range generate_series list_value struct_pack strftime strptime date_trunc date_part epoch_ms regexp_matches regexp_extract string_split array_agg list list_agg arg_max arg_min approx_count_distinct approx_quantile median mode quantile_cont quantile_disc unnest histogram any_value",
  types: "hugeint uhugeint utinyint usmallint uinteger ubigint struct map list union blob uuid varint",
};

const words = (...lists: (string | undefined)[]) => lists.filter(Boolean).join(" ");
const extend = (base: SQLDialect, more: { keywords: string; builtin: string; types: string }) =>
  // The base's own spec with words added: its strings, comments and operators stay the base's.
  SQLDialect.define({ ...base.spec, keywords: words(base.spec.keywords ?? STANDARD_KEYWORDS, more.keywords), builtin: words(base.spec.builtin, more.builtin), types: words(base.spec.types ?? STANDARD_TYPES, more.types) });

/** The CodeMirror dialect for each engine: Teradata on standard SQL with its own words, DuckDB on PostgreSQL with its own. */
export const SQL_DIALECTS: Record<SqlEditorDialect, SQLDialect> = {
  standard: StandardSQL,
  postgres: PostgreSQL,
  teradata: extend(StandardSQL, TERADATA),
  duckdb: extend(PostgreSQL, DUCKDB),
};

/**
 * The dialect with completion of the schema and of its words, as lang-sql's `sql()` makes it, except that no keyword is
 * offered straight after a dot: `o.` is followed by a column of `o`, never by CHAR.
 */
export function sqlLanguage(dialect: SQLDialect, schema?: SQLNamespace, functions: readonly SqlFunction[] = []) {
  const words = keywordCompletionSource(dialect, true);
  const named = new Set(functions.map((f) => f.name));
  // A function is offered once, with how it is written, not again as a bare word.
  const afterNoDot: CompletionSource = async (context) => {
    if (context.matchBefore(/\.[\w$]*$/)) return null;
    const result = await words(context);
    return result && named.size ? { ...result, options: result.options.filter((o) => !named.has(o.label.toLowerCase())) } : result;
  };
  const options = functions.map((f) =>
    snippetCompletion(`${f.name}(${f.args.map((arg, i) => `\${${i + 1}:${arg.replace(/[{}]/g, "")}}`).join(", ")})`, { label: f.name, type: "function", detail: f.shape, info: f.about, boost: -1 }),
  );
  const calls: CompletionSource = (context) => {
    const word = context.matchBefore(/[\w$]+$/);
    if (!word || context.matchBefore(/\.[\w$]*$/)) return null;
    return { from: word.from, options, validFor: /^[\w$]*$/ };
  };
  return new LanguageSupport(dialect.language, [
    dialect.language.data.of({ autocomplete: schemaCompletionSource({ dialect, schema, upperCaseKeywords: true }) }),
    dialect.language.data.of({ autocomplete: afterNoDot }),
    ...(options.length ? [dialect.language.data.of({ autocomplete: calls })] : []),
  ]);
}
