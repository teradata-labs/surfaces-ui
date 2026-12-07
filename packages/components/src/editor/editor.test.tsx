// @vitest-environment jsdom
import { keywordCompletionSource } from "@codemirror/lang-sql";
import { StandardSQL } from "@codemirror/lang-sql";
import { EditorState } from "@codemirror/state";
import { CompletionContext } from "@codemirror/autocomplete";
import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CodeEditor } from "./CodeEditor.js";
import { formatJson, formatSql } from "./format.js";
import { CODE_LANGUAGES, codeLanguageOf } from "./languageNames.js";
import { loadLanguage } from "./languages.js";
import { SqlEditor } from "./SqlEditor.js";
import { SQL_DIALECTS, STANDARD_KEYWORDS, STANDARD_TYPES, sqlLanguage } from "./sqlDialects.js";

// jsdom draws nothing, so it has no rectangles; CodeMirror asks for them while it lays out.
Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

/** The words a dialect completes after `text`. */
async function completed(dialect: keyof typeof SQL_DIALECTS, text: string) {
  const state = EditorState.create({ doc: text, extensions: SQL_DIALECTS[dialect].extension });
  const result = await keywordCompletionSource(SQL_DIALECTS[dialect], true)(new CompletionContext(state, text.length, true));
  return (result?.options ?? []).map((o) => o.label);
}

describe("the editor's languages", () => {
  it("are told from a file's name or a fence's word", () => {
    expect(["query.sql", "main.py", "server.go", "app.js", "x.mjs", "types.ts", "App.jsx", "Page.tsx", "index.html", "site.css", "package.json", "README.md", "ci.yml", "Makefile"].map(codeLanguageOf)).toEqual(["sql", "python", "go", "javascript", "javascript", "typescript", "jsx", "tsx", "html", "css", "json", "markdown", "yaml", "text"]);
  });

  it("each loads, on its own, when an editor asks for it", async () => {
    for (const language of CODE_LANGUAGES) await expect(loadLanguage(language)).resolves.toBeDefined();
  });
});

describe("SQL's dialects", () => {
  it("start from every word standard SQL knows", async () => {
    // lang-sql does not export its lists; ours are copied from it, and fail here when it learns a word.
    const standard = await completed("standard", "S");
    for (const word of ["SELECT", "SET", "SYSTEM_USER"]) expect(standard).toContain(word);
    const ours = new Set(`${STANDARD_KEYWORDS} ${STANDARD_TYPES}`.toUpperCase().split(" "));
    const theirs = (await keywordCompletionSource(StandardSQL, true)(new CompletionContext(EditorState.create({ doc: "" }), 0, true)))?.options.map((o) => o.label) ?? [];
    expect(theirs.filter((word) => !ours.has(word) && !["TRUE", "FALSE", "NULL", "UNKNOWN"].includes(word))).toEqual([]);
  });

  it("complete Teradata's and DuckDB's own words, and keep standard SQL's", async () => {
    expect(await completed("teradata", "QUAL")).toContain("QUALIFY");
    expect(await completed("teradata", "ZEROIF")).toContain("ZEROIFNULL");
    expect(await completed("teradata", "SEL")).toContain("SELECT");
    expect(await completed("standard", "QUAL")).not.toContain("QUALIFY");
    expect(await completed("duckdb", "READ_PAR")).toContain("READ_PARQUET");
    expect(await completed("duckdb", "SUMMAR")).toContain("SUMMARIZE");
    expect(await completed("duckdb", "JSONB")).toContain("JSONB");
  });
});

describe("SQL completion", () => {
  /** Everything the editor would offer at the end of `text`, from every source the language gives. */
  async function offered(text: string) {
    const state = EditorState.create({ doc: text, extensions: sqlLanguage(SQL_DIALECTS.duckdb, { orders: [{ label: "channel", type: "property", detail: "VARCHAR" }, "amount"] }) });
    const context = new CompletionContext(state, text.length, true);
    const results = await Promise.all(state.languageDataAt<(c: CompletionContext) => unknown>("autocomplete", text.length).map((source) => source(context)));
    return results.flatMap((r) => ((r as { options?: { label: string; detail?: string }[] } | null)?.options ?? []).map((o) => `${o.label}${o.detail ? ` ${o.detail}` : ""}`));
  }

  it("offers a table's columns with their types after its alias and a dot, and no keyword there", async () => {
    const after = await offered("SELECT * FROM orders o WHERE o.ch");
    expect(after).toContain("channel VARCHAR");
    expect(after).not.toContain("CHAR");
    expect(await offered("SELECT * FROM orders WHERE ch")).toContain("CHAR");
  });
});

describe("formatting", () => {
  it("lays SQL out a clause to a line with keywords in capitals, Teradata's QUALIFY kept", async () => {
    expect(await formatSql("select region, sum(amount) total from orders where amount > 0 group by region")).toBe(
      ["SELECT", "  region,", "  sum(amount) total", "FROM", "  orders", "WHERE", "  amount > 0", "GROUP BY", "  region"].join("\n"),
    );
    const teradata = await formatSql("select region, amount from orders qualify row_number() over (partition by region order by amount desc) = 1", "teradata");
    expect(teradata).toContain("FROM\n  orders");
    expect(teradata.toLowerCase()).toContain("qualify");
    expect(await formatSql("select * from read_parquet('x.parquet')", "duckdb")).toBe("SELECT\n  *\nFROM\n  read_parquet('x.parquet')");
    await expect(formatSql("select (")).rejects.toThrow();
  });

  it("lays JSON out with two spaces, and says when it is not JSON yet", () => {
    expect(formatJson('{"a":[1,2]}')).toBe('{\n  "a": [\n    1,\n    2\n  ]\n}\n');
    expect(() => formatJson('{"a":')).toThrow(/It is not JSON yet/);
    expect(formatJson("  ")).toBe("  ");
  });
});

describe("CodeEditor and SqlEditor", () => {
  it("draw the text with the language named and the label given", async () => {
    const { container, getByRole } = render(<CodeEditor value={"def total(rows):\n    return sum(rows)\n"} onChange={() => undefined} language="python" label="Script" />);
    expect(container.querySelector("[data-language=python]")).not.toBeNull();
    expect(getByRole("textbox", { name: "Script" }).textContent).toContain("def total(rows):");
    await act(async () => await loadLanguage("python"));
  });

  it("follow a value changed from outside, and tell what is typed", () => {
    const onChange = vi.fn();
    const { rerender, getByRole } = render(<SqlEditor value="SELECT 1" onChange={onChange} dialect="teradata" />);
    rerender(<SqlEditor value="SELECT 2" onChange={onChange} dialect="teradata" />);
    expect(getByRole("textbox", { name: "SQL editor" }).textContent).toBe("SELECT 2");
    // A change from outside reaches onChange too, as the editor's text: a host holding the value sees no difference.
    expect(onChange).toHaveBeenCalledWith("SELECT 2");
  });

  it("format on Shift+Alt+F as one change, and mark what could not be formatted where it is", async () => {
    let value = '{"a":1}';
    const onChange = vi.fn((next: string) => (value = next));
    const { getByRole, container } = render(<CodeEditor value={value} onChange={onChange} language="json" />);
    const box = getByRole("textbox", { name: "Code editor" });
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "F", code: "KeyF", keyCode: 70, shiftKey: true, altKey: true, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(value).toBe('{\n  "a": 1\n}\n');
    expect(onChange).toHaveBeenCalledTimes(1);
    const sql = render(<SqlEditor value="select (" onChange={() => undefined} label="Broken" />);
    await act(async () => {
      sql.getByRole("textbox", { name: "Broken" }).dispatchEvent(new KeyboardEvent("keydown", { key: "F", code: "KeyF", keyCode: 70, shiftKey: true, altKey: true, bubbles: true, cancelable: true }));
    });
    await waitFor(() => expect(sql.container.querySelector(".cm-lintRange-warning")).not.toBeNull());
    expect(container).toBeDefined();
  });

  it("mark a failed query's error and a host's problems", () => {
    const { container } = render(<SqlEditor value={"SELECT amount\nFROM ordrs"} onChange={() => undefined} error={{ message: "Table ordrs does not exist.", line: 2, column: 6 }} problems={[{ message: "Prefer a column list.", line: 1, column: 1, severity: "warning" }]} />);
    expect(container.querySelector(".cm-lintRange-error")?.textContent).toBe("ordrs");
    expect(container.querySelector(".cm-lintRange-warning")?.textContent).toBe("SELECT");
  });
});
