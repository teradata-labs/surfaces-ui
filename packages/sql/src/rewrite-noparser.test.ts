import { create } from "@bufbuild/protobuf";
import { SortDirection, SortSchema, SqlDialect, ViewQuerySchema } from "@surfaces-ui/proto";
import { describe, expect, it, vi } from "vitest";

// A build that leaves the parser out (the page bundle's `no-parser.ts`).
vi.mock("@polyglot-sql/sdk", () => ({
  leftOut: true,
  init: async () => {},
  parse: () => ({ success: false }),
  generate: () => ({ success: false }),
}));

const { assertReadOnly, initSql, rewriteQuery } = await import("./rewrite.js");
await initSql();

const view = (baseSql: string) => create(ViewQuerySchema, { baseSql, sorts: [create(SortSchema, { column: "amount", direction: SortDirection.DESC })], page: { limit: 10 } });

describe("with the parser left out", () => {
  it("wraps a query as written, with no notice where the database accepts that", () => {
    for (const dialect of [SqlDialect.POSTGRES, SqlDialect.MYSQL, SqlDialect.DUCKDB]) {
      const out = rewriteQuery(view("WITH big AS (SELECT * FROM orders WHERE amount > 5) SELECT * FROM big ORDER BY id"), dialect);
      expect(out.sql).toContain("FROM (WITH big AS (SELECT * FROM orders WHERE amount > 5) SELECT * FROM big ORDER BY id)");
      expect(out.sql).toMatch(/LIMIT/);
      expect(out.notices).toEqual([]);
    }
  });

  it("pages a plain Teradata query with TOP and says nothing", () => {
    const out = rewriteQuery(view("SELECT * FROM sales.orders"), SqlDialect.TERADATA);
    expect(out.sql).toMatch(/^SELECT TOP 10 /);
    expect(out.sql).not.toMatch(/LIMIT/);
    expect(out.notices).toEqual([]);
  });

  it("warns on Teradata where only the parser could have moved WITH, LOCKING or ORDER BY", () => {
    for (const sql of ["WITH a AS (SELECT 1 AS x) SELECT * FROM a", "LOCKING ROW FOR ACCESS SELECT * FROM t", "SELECT * FROM t ORDER BY x"]) {
      expect(rewriteQuery(view(sql), SqlDialect.TERADATA).notices.map((n) => n.code)).toEqual(["REWRITE_FALLBACK"]);
    }
    // The words inside a string are not the statement's.
    expect(rewriteQuery(view("SELECT * FROM t WHERE note = 'order by post'"), SqlDialect.TERADATA).notices).toEqual([]);
  });

  it("still refuses anything that is not one read-only query", () => {
    expect(() => assertReadOnly("DELETE FROM orders", SqlDialect.POSTGRES)).toThrow(/Only queries/);
    expect(() => assertReadOnly("SELECT 1; DROP TABLE orders", SqlDialect.POSTGRES)).toThrow(/one statement/);
    expect(() => rewriteQuery(view("SELECT * FROM t; DELETE FROM t"), SqlDialect.TERADATA)).toThrow(/one statement/);
    expect(() => rewriteQuery(view("WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d"), SqlDialect.POSTGRES)).toThrow(/DELETE/);
  });
});
