import { describe, expect, it } from "vitest";
import { redact } from "./env.ts";
import { HIDDEN_BY_TABLE } from "./liveguard.ts";
import { tablesOfSet } from "./tables.ts";
import { type Connection } from "./teradata.ts";
import { MARKER, type ViewDb, applyViews, commentDdl, markerComment, plan, stripTrailingOrderBy, verifyViews, viewDdl, viewsCommand } from "./views.ts";

const specs = [...tablesOfSet("holdout"), ...tablesOfSet("holdout2")];

describe("the views' tables", () => {
  it("are the 24 tables of the two holdout sets", () => {
    expect(tablesOfSet("holdout")).toHaveLength(13);
    expect(tablesOfSet("holdout2")).toHaveLength(11);
  });
  it("have no column that the live track hides", () => {
    const hidden = new Set(Object.values(HIDDEN_BY_TABLE).flat().map((c) => c.toLowerCase()));
    for (const spec of specs) for (const col of spec.columns) expect(hidden.has(col.name.toLowerCase()), `${spec.name}.${col.name}`).toBe(false);
  });
});

describe("stripTrailingOrderBy", () => {
  it("takes the final top-level ORDER BY off", () => {
    expect(stripTrailingOrderBy("SELECT a FROM t ORDER BY 1, 2")).toBe("SELECT a FROM t");
    expect(stripTrailingOrderBy("SELECT a FROM t GROUP BY 1 ORDER BY 2 DESC;")).toBe("SELECT a FROM t GROUP BY 1");
  });
  it("leaves a window's ORDER BY, a subquery's, and a string or comment that says it", () => {
    expect(stripTrailingOrderBy("SELECT a, ROW_NUMBER() OVER (ORDER BY b) AS n FROM t ORDER BY 1")).toBe("SELECT a, ROW_NUMBER() OVER (ORDER BY b) AS n FROM t");
    expect(stripTrailingOrderBy("SELECT a FROM (SELECT a FROM t ORDER BY a) x")).toBe("SELECT a FROM (SELECT a FROM t ORDER BY a) x");
    expect(stripTrailingOrderBy("SELECT a FROM t WHERE b = 'order by x' -- order by y")).toBe("SELECT a FROM t WHERE b = 'order by x' -- order by y");
    expect(stripTrailingOrderBy("SELECT a FROM t QUALIFY ROW_NUMBER() OVER (ORDER BY b DESC) <= 5 ORDER BY 1")).toBe("SELECT a FROM t QUALIFY ROW_NUMBER() OVER (ORDER BY b DESC) <= 5");
  });
  it("keeps a query with TOP as it is: Teradata allows its ORDER BY in a view", () => {
    expect(stripTrailingOrderBy("SELECT TOP 5 a FROM t ORDER BY a DESC")).toBe("SELECT TOP 5 a FROM t ORDER BY a DESC");
  });
  it("refuses an ORDER BY that is not the last clause", () => {
    expect(() => stripTrailingOrderBy("SELECT a FROM t ORDER BY 1 UNION ALL SELECT b FROM u")).toThrow(/not a trailing ORDER BY/);
  });

  for (const spec of specs) {
    it(`is right for ${spec.set} ${spec.name}`, () => {
      const out = stripTrailingOrderBy(spec.sql);
      const top = /^SELECT\s+TOP\s+\d+/i.test(spec.sql);
      // Count the ORDER BYs outside every parenthesis, in what is left.
      const outside = (sql: string) => {
        let depth = 0;
        let n = 0;
        const text = sql.replace(/'(?:[^']|'')*'/g, "''");
        for (let i = 0; i < text.length; i++) {
          if (text[i] === "(") depth++;
          else if (text[i] === ")") depth--;
          else if (depth === 0 && /^order\s+by\b/i.test(text.slice(i)) && (i === 0 || /\W/.test(text[i - 1]!))) n++;
        }
        return n;
      };
      if (top) expect(out).toBe(spec.sql);
      else {
        expect(outside(out)).toBe(0);
        // Nothing but the final ORDER BY clause is gone: what is left is the start of the query, and every window and subquery is intact.
        expect(spec.sql.startsWith(out)).toBe(true);
        const gone = spec.sql.slice(out.length);
        expect(gone === "" || /^\s*ORDER BY [\w., ]+(?: DESC| ASC)?(?:, ?[\w. ]+)*\s*$/i.test(gone), gone).toBe(true);
        expect((spec.sql.match(/\bOVER\s*\(/gi) ?? []).length).toBe((out.match(/\bOVER\s*\(/gi) ?? []).length);
      }
      expect(out).not.toMatch(/;/);
    });
  }

  it("only the two TOP queries keep an ORDER BY, and customer_review keeps the one in its window", () => {
    const kept = specs.filter((s) => /\border by\b/i.test(stripTrailingOrderBy(s.sql))).map((s) => s.name).sort();
    expect(kept).toEqual(["customer_review", "fraud_cases_top", "po_lines"]);
  });
});

/** A fake write connection: what exists in the database is a table of name to [TableKind, comment]. */
function fakeDb(existing: Record<string, [string, string | null]> = {}) {
  const ran: string[] = [];
  const state = { ...existing };
  const db: ViewDb = {
    async run(sql) {
      ran.push(sql);
      const asked = /TableName = '([^']+)'/.exec(sql);
      if (/FROM DBC\.TablesV/.test(sql) && asked) return state[asked[1]!] ? [[...state[asked[1]!]!]] : [];
      return [];
    },
  };
  return { db, ran };
}

describe("views DDL", () => {
  const spec = specs.find((s) => s.name === "fraud_monthly")!;
  it("lists the columns, and has no ORDER BY unless the query has TOP", () => {
    const ddl = viewDdl(spec, "mydb", "CREATE");
    expect(ddl.startsWith('CREATE VIEW mydb.fraud_monthly ("month", "category", "kind", "investigation", "cases", "amount_usd") AS SELECT ')).toBe(true);
    expect(ddl).not.toMatch(/ORDER BY/i);
    expect(viewDdl(specs.find((s) => s.name === "po_lines")!, "mydb", "CREATE")).toMatch(/SELECT TOP \d+[\s\S]*ORDER BY/);
  });
  it("comments with the marker", () => {
    expect(commentDdl(spec, "mydb", "holdout")).toBe(`COMMENT ON VIEW mydb.fraud_monthly AS '${MARKER} holdout fraud_monthly'`);
    expect(markerComment("holdout2", "po_lines")).toBe(`${MARKER} holdout2 po_lines`);
  });
});

describe("views, dry run", () => {
  it("prints every CREATE VIEW and comment with the database redacted, and opens no connection", async () => {
    const lines: string[] = [];
    // No secrets at all: a dry run must not need them.
    const result = await viewsCommand({}, "holdout", { apply: false, drop: false, verify: false }, (l) => lines.push(l));
    expect(result).toEqual({ outcomes: [], checks: [] });
    const text = lines.join("\n");
    expect(text).toContain("Nothing is run");
    expect(text.match(/CREATE VIEW <your database>\./g)).toHaveLength(13);
    expect(text.match(/COMMENT ON VIEW <your database>\./g)).toHaveLength(13);
    expect(text).toContain(`'${MARKER} holdout complaints_monthly'`);
  });
  it("lists the drops of the other set the same way", () => {
    expect(plan("holdout2", { drop: true })).toHaveLength(11);
    expect(plan("holdout2", { drop: true })[0]).toMatch(/^DROP VIEW <your database>\.suppliers/);
  });
});

describe("views, applied to a fake database", () => {
  it("creates what is not there, then comments each view", async () => {
    const { db, ran } = fakeDb();
    const out = await applyViews(db, "holdout", { database: "mydb" });
    expect(out.every((o) => o.action === "created")).toBe(true);
    const writes = ran.filter((s) => !/^SELECT/.test(s));
    expect(writes).toHaveLength(26);
    expect(writes[0]).toMatch(/^CREATE VIEW mydb\.complaints_monthly /);
    expect(writes[1]).toBe(`COMMENT ON VIEW mydb.complaints_monthly AS '${MARKER} holdout complaints_monthly'`);
  });
  it("replaces a view that carries the marker, and only that", async () => {
    const { db, ran } = fakeDb({ fraud_monthly: ["V", markerComment("holdout", "fraud_monthly")] });
    const out = await applyViews(db, "holdout", { database: "mydb" });
    expect(out.find((o) => o.name === "fraud_monthly")!.action).toBe("replaced");
    expect(ran.filter((s) => /^REPLACE VIEW/.test(s))).toHaveLength(1);
    expect(ran.filter((s) => /^CREATE VIEW/.test(s))).toHaveLength(12);
  });
  it("refuses, before running anything, when the name is taken by a table, or by a view that is not ours", async () => {
    for (const taken of [["T", null], ["V", null], ["V", "someone else's view"], ["T", `${MARKER} holdout fraud_monthly`]] as [string, string | null][]) {
      const { db, ran } = fakeDb({ fraud_monthly: taken });
      await expect(applyViews(db, "holdout", { database: "mydb" })).rejects.toThrow(/Refusing: fraud_monthly .*Nothing was changed/);
      expect(ran.filter((s) => !/^SELECT/.test(s))).toEqual([]);
    }
  });
  it("drops only views that carry the marker", async () => {
    const { db, ran } = fakeDb({ fraud_monthly: ["V", markerComment("holdout", "fraud_monthly")], products: ["T", null], bank_facts: ["V", "mine"] });
    const out = await applyViews(db, "holdout", { database: "mydb", drop: true });
    expect(ran.filter((s) => /^DROP/.test(s))).toEqual(["DROP VIEW mydb.fraud_monthly"]);
    expect(out.filter((o) => o.action === "dropped").map((o) => o.name)).toEqual(["fraud_monthly"]);
  });
  it("never writes outside the database it was given, nor any statement but CREATE, REPLACE, COMMENT and DROP VIEW", async () => {
    const { db, ran } = fakeDb({ fraud_monthly: ["V", markerComment("holdout", "fraud_monthly")] });
    await applyViews(db, "holdout", { database: "mydb" });
    await applyViews(db, "holdout", { database: "mydb", drop: true });
    for (const sql of ran.filter((s) => !/^SELECT/.test(s))) expect(sql).toMatch(/^(CREATE VIEW|REPLACE VIEW|COMMENT ON VIEW|DROP VIEW) mydb\./);
  });
});

describe("verifyViews", () => {
  /** A read connection that answers the table's query with 3 rows and the view's COUNT and SUM from `view`. */
  const connection = (view: [number, number]): Connection => {
    let sql = "";
    let described: unknown[][] = [];
    const spec = specs.find((s) => s.name === "suppliers")!;
    return {
      cursor: () => ({
        async executeAsync(text: string) {
          sql = text;
          described = /COUNT\(\*\)/.test(text) ? [["count"], ["sum"]] : spec.columns.map((c) => [`${c.name}\tINTEGER`]);
        },
        fetchall: () => (/COUNT\(\*\)/.test(sql) ? [[view[0], view[1]]] : [1, 2, 3].map((n) => spec.columns.map((c, i) => (i === 0 ? n : c.kind === "text" ? "x" : 10)))),
        fetchmany: () => [],
        get description() {
          return described;
        },
        close: () => undefined,
      }),
      closeAsync: async () => undefined,
    };
  };
  it("agrees when the count and the sum are the same, and says so when they are not", async () => {
    const fine = (await verifyViews(connection([3, 30]), "holdout2", "mydb")).find((c) => c.name === "suppliers")!;
    expect(fine).toMatchObject({ rows: 3, expectedRows: 3, column: "lead_time_days_avg", sum: 30, expectedSum: 30, agree: true });
    const off = (await verifyViews(connection([3, 31]), "holdout2", "mydb")).find((c) => c.name === "suppliers")!;
    expect(off.agree).toBe(false);
    expect((await verifyViews(connection([4, 30]), "holdout2", "mydb")).find((c) => c.name === "suppliers")!.agree).toBe(false);
  });
});

describe("the database name in what is printed", () => {
  it("is redacted in any case", () => {
    expect(redact("Object 'MyBigDatabase.fraud_monthly' does not exist", { FIELD_DATABASE: "mybigdatabase" })).toBe("Object '<redacted>.fraud_monthly' does not exist");
  });
});
