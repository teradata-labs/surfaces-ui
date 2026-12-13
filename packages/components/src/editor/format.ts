import type { CodeLanguage } from "./languageNames.js";
import type { SqlEditorDialect } from "./sqlDialects.js";

/** Formats a whole text: any formatter a host has (Prettier, gofmt or Black behind its own route). A throw says why, in words. */
export type CodeFormatter = (code: string, language: CodeLanguage) => string | Promise<string>;

const SQL_LANGUAGE: Record<SqlEditorDialect, string> = {
  standard: "sql",
  postgres: "postgresql",
  duckdb: "duckdb",
  // sql-formatter has no Teradata of its own; standard SQL lays out its statements, and keywords it does not know
  // (QUALIFY, SAMPLE, TOP) stay as they were written.
  teradata: "sql",
};

/** SQL laid out one clause to a line, keywords in capitals, in the dialect's own rules where sql-formatter has them. Loaded on first use. */
export async function formatSql(code: string, dialect: SqlEditorDialect = "standard"): Promise<string> {
  const { format } = await import("sql-formatter");
  return format(code, { language: SQL_LANGUAGE[dialect] as "sql", keywordCase: "upper", tabWidth: 2, linesBetweenQueries: 1 });
}

/** JSON with two spaces; a text that is not JSON says where. */
export function formatJson(code: string): string {
  if (!code.trim()) return code;
  try {
    return `${JSON.stringify(JSON.parse(code), null, 2)}\n`;
  } catch (error) {
    throw new Error(`It is not JSON yet (${error instanceof Error ? error.message : String(error)}).`);
  }
}

/** The formatters that come with the editor: SQL and JSON. For any other language, none; a host gives its own. */
export function builtInFormatter(language: CodeLanguage, dialect?: SqlEditorDialect): ((code: string) => string | Promise<string>) | undefined {
  if (language === "sql") return (code) => formatSql(code, dialect);
  if (language === "json") return formatJson;
  return undefined;
}
