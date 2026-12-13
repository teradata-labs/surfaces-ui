// @vitest-environment jsdom
import { keywordCompletionSource } from "@codemirror/lang-sql";
import { StandardSQL } from "@codemirror/lang-sql";
import { EditorState } from "@codemirror/state";
import { CompletionContext } from "@codemirror/autocomplete";
import { undo } from "@codemirror/commands";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorView } from "@codemirror/view";
import type { EditorAssist } from "./assist.js";
import { CodeEditor } from "./CodeEditor.js";
import { trimOverlap } from "./ghost.js";
import { formatJson, formatSql } from "./format.js";
import { CODE_LANGUAGES, codeLanguageOf } from "./languageNames.js";
import { loadLanguage } from "./languages.js";
import { SqlEditor } from "./SqlEditor.js";
import { SQL_FUNCTIONS } from "./sqlFunctions.js";
import { SQL_DIALECTS, STANDARD_KEYWORDS, STANDARD_TYPES, sqlLanguage } from "./sqlDialects.js";

afterEach(cleanup);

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

  it("offers a dialect's functions once, with how each is written, and none after a dot", async () => {
    const state = (text: string) => EditorState.create({ doc: text, extensions: sqlLanguage(SQL_DIALECTS.teradata, {}, SQL_FUNCTIONS.teradata) });
    const at = async (text: string) => {
      const s = state(text);
      const context = new CompletionContext(s, text.length, true);
      const results = await Promise.all(s.languageDataAt<(c: CompletionContext) => unknown>("autocomplete", text.length).map((source) => source(context)));
      return results.flatMap((r) => ((r as { options?: { label: string; detail?: string }[] } | null)?.options ?? []).map((o) => `${o.label}${o.detail ? ` ${o.detail}` : ""}`));
    };
    const offered = await at("SELECT add_m");
    expect(offered).toContain("add_months (date, months)");
    expect(offered).toContain("round (number [, places])");
    // Not also as a bare word.
    expect(offered.filter((o) => /^(sum|SUM)\b/.test(o))).toEqual(["sum (expr)"]);
    expect(await at("SELECT o.su")).not.toContain("sum (expr)");
    // DuckDB's are its own.
    expect(SQL_FUNCTIONS.duckdb.map((f) => f.name)).toContain("read_parquet");
    expect(SQL_FUNCTIONS.teradata.map((f) => f.name)).not.toContain("read_parquet");
  });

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

const viewIn = (container: HTMLElement) => EditorView.findFromDOM(container.querySelector(".cm-editor") as HTMLElement)!;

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

  it("in JSON with a schema, offer what fits and mark what does not, keeping the host's own problems", async () => {
    const schema = {
      type: "object",
      properties: { kind: { type: "string", enum: ["bar", "line"], description: "How it is drawn." }, height: { type: "number" } },
      required: ["kind"],
      additionalProperties: false,
    };
    const { container } = render(<CodeEditor value={'{"kind": "pie", "hieght": 3}'} onChange={() => undefined} language="json" schema={schema} problems={[{ message: "Reviewed: too tall.", line: 1, column: 27, severity: "warning" }]} />);
    const view = viewIn(container);
    await waitFor(() => expect(container.querySelectorAll(".cm-lintRange-error")).toHaveLength(2));
    expect([...container.querySelectorAll(".cm-lintRange-error")].map((e) => e.textContent)).toEqual(['"pie"', '"hieght"']);
    // The host's problem is still there after the language's checks ran.
    expect(container.querySelector(".cm-lintRange-warning")?.textContent).toBe("3");
    const { forEachDiagnostic } = await import("@codemirror/lint");
    const messages: string[] = [];
    forEachDiagnostic(view.state, (d) => messages.push(d.message));
    expect(messages).toContain('"hieght" is not a property here. Did you mean "height"?');
    // Completion comes from the editor's own sources at the cursor.
    act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '{"kind": "bar", ' } }));
    const at = view.state.doc.length;
    const context = new CompletionContext(view.state, at, true);
    const results = await Promise.all(view.state.languageDataAt<(c: CompletionContext) => unknown>("autocomplete", at).map((source) => source(context)));
    expect(results.flatMap((r) => ((r as { options?: { label: string }[] } | null)?.options ?? []).map((o) => o.label))).toEqual(["height"]);
  });

  it("grow with their text until a person sizes them, by the handle on the bottom edge, and Enter gives the height back", () => {
    const { container, getByRole, queryByRole, rerender } = render(<SqlEditor value="SELECT 1" onChange={() => undefined} minHeight={100} maxHeight={300} label="Query" />);
    const box = container.querySelector<HTMLElement>(".sf-editor")!;
    expect(box.style.maxHeight).toBe("300px");
    const handle = getByRole("separator", { name: "Height of Query" });
    expect(handle.getAttribute("aria-valuetext")).toBe("As tall as its text");
    // A handle that takes focus always says a value; with no layout here, that is the least.
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    // jsdom has no layout, so the drag starts from the least; each arrow is 24 px.
    act(() => void handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    act(() => void handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    expect(box.style.height).toBe("148px");
    // The height a person gave wins over the most it grows to on its own.
    expect(box.style.maxHeight).toBe("");
    expect(handle.getAttribute("aria-valuetext")).toBe("148 pixels");
    act(() => void handle.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(box.style.height).toBe("");
    expect(box.style.maxHeight).toBe("300px");
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    rerender(<SqlEditor value="SELECT 1" onChange={() => undefined} label="Query" resizable={false} />);
    expect(queryByRole("separator")).toBeNull();
  });

  it("mark a failed query's error and a host's problems", () => {
    const { container } = render(<SqlEditor value={"SELECT amount\nFROM ordrs"} onChange={() => undefined} error={{ message: "Table ordrs does not exist.", line: 2, column: 6 }} problems={[{ message: "Prefer a column list.", line: 1, column: 1, severity: "warning" }]} />);
    expect(container.querySelector(".cm-lintRange-error")?.textContent).toBe("ordrs");
    expect(container.querySelector(".cm-lintRange-warning")?.textContent).toBe("SELECT");
  });
});

describe("an editor's assist", () => {
  const typed = (view: EditorView, text: string) => view.dispatch({ changes: { from: view.state.selection.main.head, insert: text }, selection: { anchor: view.state.selection.main.head + text.length }, userEvent: "input.type" });

  it("shows a suggestion after a pause, greyed, and Tab takes it; typing before it comes asks nothing of the old text", async () => {
    vi.useFakeTimers();
    const asked: string[] = [];
    const assist: EditorAssist = { complete: async (request) => (asked.push(request.before), { text: "SUM(amount)", by: "Scripted, not a model" }) };
    let value = "";
    const { container, getByRole } = render(<SqlEditor value={value} onChange={(next) => (value = next)} assist={assist} schema={{ orders: [{ name: "amount", type: "DECIMAL" }] }} />);
    const view = viewIn(container);
    typed(view, "SELECT region, ");
    await act(async () => void vi.advanceTimersByTime(300));
    typed(view, "");
    await act(async () => void (await vi.advanceTimersByTimeAsync(800)));
    expect(asked).toEqual(["SELECT region, "]);
    expect(container.querySelector(".sf-editor-ghost")?.textContent).toBe("SUM(amount)");
    expect(getByRole("status").textContent).toContain("Suggested by Scripted, not a model: SUM(amount). Press Tab to take it");
    act(() => void view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", keyCode: 9, bubbles: true, cancelable: true })));
    expect(value).toBe("SELECT region, SUM(amount)");
    expect(container.querySelector(".sf-editor-ghost")).toBeNull();
    vi.useRealTimers();
  });

  it("asks nothing in the middle of a word, or with no assist for it", async () => {
    vi.useFakeTimers();
    const asked: string[] = [];
    const { container } = render(<CodeEditor value="total = 1" onChange={() => undefined} language="python" assist={{ complete: async (r) => (asked.push(r.before), { text: "x" }) }} />);
    const view = viewIn(container);
    view.dispatch({ selection: { anchor: 2 } });
    typed(view, "o");
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(asked).toEqual([]);
    vi.useRealTimers();
  });

  it("fixes a marked problem only when Fix is pressed, as one change one undo takes back, saying who fixed it", async () => {
    let value = "SELECT amount FROM ordrs";
    const assist: EditorAssist = { fix: async () => ({ code: "SELECT amount FROM orders", text: "The table is orders.", by: "Scripted, not a model" }) };
    const { container, getByRole, findByText } = render(<SqlEditor value={value} onChange={(next) => (value = next)} assist={assist} error={{ message: "Table ordrs does not exist.", line: 1, column: 20 }} />);
    expect(value).toBe("SELECT amount FROM ordrs");
    const view = viewIn(container);
    // The lint panel lists each problem with its actions, reachable by keyboard.
    const { forEachDiagnostic } = await import("@codemirror/lint");
    const found: { actions?: readonly { name: string; apply(view: EditorView, from: number, to: number): void }[]; from: number; to: number }[] = [];
    forEachDiagnostic(view.state, (d, from, to) => found.push({ ...d, from, to }));
    expect(found[0]!.actions!.map((a) => a.name)).toEqual(["Fix"]);
    await act(async () => found[0]!.actions![0]!.apply(view, found[0]!.from, found[0]!.to));
    await findByText("The table is orders.");
    expect(value).toBe("SELECT amount FROM orders");
    expect(getByRole("status").textContent).toContain("Answered by Scripted, not a model");
    act(() => getByRole("button", { name: "Undo the fix" }).click());
    expect(value).toBe("SELECT amount FROM ordrs");
  });

  it("writes what a person asked for in words as one change, with who wrote it and a way back", async () => {
    let value = "";
    const asked: { instruction: string; tables?: Record<string, string[]> }[] = [];
    const assist: EditorAssist = {
      write: async (request) => {
        asked.push({ instruction: request.instruction, tables: request.tables });
        return { code: "SELECT channel, count(*) FROM orders GROUP BY channel", text: "Orders counted by channel.", by: "Scripted, not a model" };
      },
    };
    const { getByRole, findByText } = render(<SqlEditor value={value} onChange={(next) => (value = next)} assist={assist} schema={{ orders: ["channel"] }} />);
    const box = getByRole("textbox", { name: "Describe the query you want, or a change to this one" }) as HTMLInputElement;
    // Nothing is asked for an empty box.
    act(() => getByRole("button", { name: "Write" }).click());
    expect(asked).toEqual([]);
    fireEvent.change(box, { target: { value: "orders by channel" } });
    await act(async () => getByRole("button", { name: "Write" }).click());
    await findByText("Orders counted by channel.");
    expect(asked).toEqual([{ instruction: "orders by channel", tables: { orders: ["channel"] } }]);
    expect(value).toBe("SELECT channel, count(*) FROM orders GROUP BY channel");
    expect(getByRole("status").textContent).toContain("Answered by Scripted, not a model");
    act(() => getByRole("button", { name: "Undo the change" }).click());
    expect(value).toBe("");
  });

  it("shows why something cannot be written as an answer, with who said it, and changes nothing", async () => {
    let value = "SELECT 1";
    const assist: EditorAssist = { write: async () => ({ text: "No table here holds refunds.", by: "Scripted, not a model" }) };
    const { getByRole, findByText, queryByRole } = render(<SqlEditor value={value} onChange={(next) => (value = next)} assist={assist} />);
    fireEvent.change(getByRole("textbox", { name: "Describe the query you want, or a change to this one" }), { target: { value: "refunds" } });
    await act(async () => getByRole("button", { name: "Write" }).click());
    const said = await findByText("No table here holds refunds.");
    expect(said.getAttribute("data-kind")).toBe("declined");
    expect(getByRole("status").textContent).toBe("No table here holds refunds.Answered by Scripted, not a model");
    expect(value).toBe("SELECT 1");
    expect(queryByRole("button", { name: "Undo the change" })).toBeNull();
  });

  it("explains the code under the editor, and says why when no answer came", async () => {
    const assist: EditorAssist = { explain: async (request) => ({ text: `It reads ${request.code.length} characters.`, by: "Scripted, not a model" }) };
    const { getByRole, findByText } = render(<CodeEditor value="print(1)" onChange={() => undefined} language="python" assist={assist} />);
    act(() => getByRole("button", { name: "Explain" }).click());
    await findByText("It reads 8 characters.");
    act(() => getByRole("button", { name: "Close" }).click());
    expect(getByRole("status").textContent).toBe("");
    const failing = render(<CodeEditor value="x" onChange={() => undefined} label="Other" assist={{ explain: async () => Promise.reject(new Error("The model is busy.")) }} />);
    act(() => failing.getAllByRole("button", { name: "Explain" }).at(-1)!.click());
    await failing.findByText("No answer came: The model is busy.");
  });

  it("draws no bar, and no Fix, without an assist", () => {
    const { container, queryByRole } = render(<SqlEditor value="x" onChange={() => undefined} error={{ message: "No." }} />);
    expect(queryByRole("button", { name: "Explain" })).toBeNull();
    expect(container.querySelector(".sf-editor-assist")).toBeNull();
  });

  it("drops from a suggestion what already follows the cursor", () => {
    expect(trimOverlap("amount)", ")")).toBe("amount");
    expect(trimOverlap("amount", " FROM")).toBe("amount");
  });
});

describe("a text set from outside", () => {
  it("is an undo step of its own, even just after typing", () => {
    const onChange = vi.fn();
    const { container, rerender } = render(<SqlEditor value="" onChange={onChange} label="Query" />);
    const view = EditorView.findFromDOM(container.querySelector(".cm-editor") as HTMLElement)!;
    act(() => view.dispatch({ changes: { from: 0, insert: "select 1" }, selection: { anchor: 8 }, userEvent: "input.type" }));
    rerender(<SqlEditor value="select 1" onChange={onChange} label="Query" />);
    // The host formats it and passes it back at once, within the half second CodeMirror joins changes in.
    rerender(<SqlEditor value={"SELECT\n  1"} onChange={onChange} label="Query" />);
    expect(view.state.doc.toString()).toBe("SELECT\n  1");
    act(() => void undo(view));
    expect(view.state.doc.toString()).toBe("select 1");
    act(() => void undo(view));
    expect(view.state.doc.toString()).toBe("");
  });
});
