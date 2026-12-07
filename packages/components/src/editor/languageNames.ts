/** The languages `CodeEditor` highlights, completes and folds. `text` is none of them. */
export type CodeLanguage = "sql" | "python" | "go" | "javascript" | "typescript" | "jsx" | "tsx" | "html" | "css" | "json" | "markdown" | "yaml" | "text";

export const CODE_LANGUAGES: readonly CodeLanguage[] = ["sql", "python", "go", "javascript", "typescript", "jsx", "tsx", "html", "css", "json", "markdown", "yaml", "text"];

/** What a file's name or a fence's word says its language is ("ts", "py", "query.sql", "yml"); `text` when it says none of them. */
export function codeLanguageOf(name: string): CodeLanguage {
  const word = name.toLowerCase().split(/[./]/).pop() ?? "";
  const by: Record<string, CodeLanguage> = {
    sql: "sql", py: "python", python: "python", go: "go", golang: "go", js: "javascript", mjs: "javascript", cjs: "javascript", javascript: "javascript",
    ts: "typescript", mts: "typescript", cts: "typescript", typescript: "typescript", jsx: "jsx", tsx: "tsx", html: "html", htm: "html", css: "css",
    json: "json", jsonc: "json", md: "markdown", markdown: "markdown", yaml: "yaml", yml: "yaml",
  };
  return by[word] ?? "text";
}

