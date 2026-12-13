import { describe, expect, it } from "vitest";
import { HISTORY_LIMIT, addTab, changeTab, closeTab, recordAnswer, recordRun, startBook } from "./workbenchQueries.js";

describe("the workbench's queries", () => {
  it("opens a new query beside the others, names it with the first free number, and never closes the last", () => {
    let book = addTab(addTab(startBook("SELECT 1")));
    expect(book.tabs.map((t) => t.name)).toEqual(["Query 1", "Query 2", "Query 3"]);
    expect(book.active).toBe(book.tabs[2]!.id);
    book = closeTab(book, book.tabs[1]!.id);
    expect(addTab(book).tabs.map((t) => t.name)).toEqual(["Query 1", "Query 3", "Query 2"]);
    // Closing the one shown shows the one beside it.
    book = closeTab(book, book.active);
    expect(book.active).toBe(book.tabs[0]!.id);
    expect(closeTab(book, book.active)).toBe(book);
  });

  it("keeps what each query holds apart", () => {
    const book = changeTab(addTab(startBook("SELECT 1")), "q2", { draft: "SELECT 2" });
    expect(book.tabs.map((t) => t.draft)).toEqual(["SELECT 1", "SELECT 2"]);
  });

  it("lists a run once, newest first, with its answer, and forgets the oldest", () => {
    let book = startBook("");
    for (let n = 0; n < HISTORY_LIMIT + 5; n++) book = recordRun(book, { sql: `SELECT ${n}`, at: `t${n}` });
    expect(book.history).toHaveLength(HISTORY_LIMIT);
    expect(book.history[0]!.sql).toBe(`SELECT ${HISTORY_LIMIT + 4}`);
    book = recordRun(book, { sql: "SELECT 10", at: "again" });
    expect(book.history.filter((r) => r.sql === "SELECT 10")).toEqual([{ sql: "SELECT 10", at: "again" }]);
    expect(recordAnswer(book, "SELECT 10", { rows: 3, ms: 12, failed: false }).history[0]).toEqual({ sql: "SELECT 10", at: "again", rows: 3, ms: 12, failed: false });
  });
});
