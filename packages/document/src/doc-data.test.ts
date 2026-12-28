import { describe, expect, it } from "vitest";
import { type DocumentData, applyTableSteps, describeTableStep, documentTables, editDocumentData, freshTableName, parseDocumentData, readTableFile, refreshDocumentData, renameTableReaders, shapeDocumentTable, tableReaders } from "./index.js";
import { parseDelimited } from "./doc-data.js";

const stays = [
  { payer: "Medicaid", stays: "1,200", readmitted: 389, ward: "A" },
  { payer: "Medicare", stays: "3,100", readmitted: 620, ward: "A" },
  { payer: "Medicaid", stays: "800", readmitted: 259, ward: "B" },
  { payer: "Uninsured", stays: "", readmitted: null, ward: "B" },
];

describe("a table's steps", () => {
  it("shape rows in order: type, filter, total, work out, sort, limit, rename, keep", () => {
    const shaped = applyTableSteps(stays, [
      { op: "type", column: "stays", as: "number" },
      { op: "filter", column: "stays", is: "not empty" },
      { op: "group", by: ["payer"], measures: [{ column: "stays", aggregate: "sum", as: "stays" }, { column: "readmitted", aggregate: "sum", as: "readmitted" }, { aggregate: "count", as: "wards" }] },
      { op: "compute", as: "share", left: "readmitted", operator: "/", right: "stays" },
      { op: "compute", as: "rate", left: "share", operator: "*", right: 100 },
      { op: "sort", column: "rate", descending: true },
      { op: "limit", rows: 5 },
      { op: "rename", from: "payer", to: "Payer" },
      { op: "keep", columns: ["Payer", "rate", "wards"] },
    ]);
    expect(shaped.problems).toEqual([]);
    expect(shaped.rows).toEqual([
      { Payer: "Medicaid", rate: 32.4, wards: 2 },
      { Payer: "Medicare", rate: 20, wards: 1 },
    ]);
    // The rows given are not changed.
    expect(stays[0]!.stays).toBe("1,200");
  });

  it("pass over a step that names a column that is not there, and say so", () => {
    const shaped = applyTableSteps(stays, [{ op: "drop", columns: ["nothing"] }, { op: "filter", column: "ward", is: "=", value: "B" }, { op: "rename", from: "ward", to: "payer" }]);
    expect(shaped.rows).toHaveLength(2);
    expect(shaped.problems.map((problem) => problem.step)).toEqual([0, 2]);
    expect(shaped.problems[0]!.message).toContain('no column "nothing"');
    expect(describeTableStep({ op: "filter", column: "ward", is: "=", value: "B" })).toBe("Only rows where ward = B");
    expect(describeTableStep({ op: "group", by: ["payer"], measures: [{ column: "stays", aggregate: "sum", as: "stays" }] })).toBe("sum of stays by payer");
  });

  it("compare numbers as numbers and text without regard to case", () => {
    expect(applyTableSteps(stays, [{ op: "filter", column: "readmitted", is: ">", value: "300" }]).rows).toHaveLength(2);
    expect(applyTableSteps(stays, [{ op: "filter", column: "payer", is: "contains", value: "medi" }]).rows).toHaveLength(3);
    expect(applyTableSteps(stays, [{ op: "sort", column: "readmitted" }]).rows.at(-1)!.payer).toBe("Uninsured");
  });
});

describe("a file a person gives", () => {
  it("is read as rows, with numbers as numbers and quotes kept whole", () => {
    expect(parseDelimited('a;b\n"x;1";2\n')).toEqual([["a", "b"], ["x;1", "2"]]);
    const rows = readTableFile("Stays 2026.csv", '\uFEFFpayer,stays,code,note\r\nMedicaid,1200,007,"Said ""no"", twice"\r\nMedicare,3100.5,012,\r\n\r\n');
    expect(rows).toEqual([
      { payer: "Medicaid", stays: 1200, code: "007", note: 'Said "no", twice' },
      { payer: "Medicare", stays: 3100.5, code: "012", note: null },
    ]);
    expect(readTableFile("rows.json", '{"rows":[{"a":1}]}')).toEqual([{ a: 1 }]);
    expect(() => readTableFile("book.xlsx", "PK")).toThrow(/save a spreadsheet as CSV/);
    expect(() => readTableFile("empty.csv", "a,b\n")).toThrow(/no rows/);
    expect(freshTableName({ tables: { stays_2026: { rows: [] } } }, "Stays 2026.csv")).toBe("stays_2026_2");
    expect(freshTableName(undefined, "2026.csv")).toBe("t_2026");
  });
});

describe("a document's data", () => {
  const data: DocumentData = { tables: { stays: { rows: stays, steps: [{ op: "filter", column: "ward", is: "=", value: "A" }], from: { sourceId: "warehouse", sql: "SELECT * FROM stays" } }, notes: { rows: [{ a: 1 }], file: { name: "notes.csv" } } } };

  it("is read by its figures with each table's steps applied", () => {
    expect(documentTables(data).stays).toHaveLength(2);
    expect("data" in parseDocumentData(JSON.parse(JSON.stringify(data)))).toBe(true);
    expect("problems" in parseDocumentData({ tables: { "bad name": { rows: [] } } })).toBe(true);
    const parts = [{ id: "c", sourceId: "page", sql: "select * from stays;" }, { id: "d", sourceId: "warehouse", sql: "SELECT * FROM stays" }, { id: "e", sourceId: "page", sql: "SELECT * FROM notes" }];
    expect(tableReaders(parts, data, "stays")).toEqual(["c"]);
    expect(renameTableReaders(parts, data, "stays", "all_stays")).toEqual([{ id: "c", props: { sql: "SELECT * FROM all_stays" } }]);
  });

  it("is edited a table at a time", () => {
    const edited = editDocumentData(data, [
      { op: "steps", name: "stays", steps: [] },
      { op: "rename", name: "notes", to: "stays" },
      { op: "rename", name: "notes", to: "remarks" },
      { op: "origin", name: "stays", from: { sourceId: "lake", sql: "SELECT * FROM visits" } },
      { op: "table", name: "bad name", table: { rows: [] } },
      { op: "remove", name: "nothing" },
    ]);
    expect(Object.keys(edited.data.tables)).toEqual(["stays", "remarks"]);
    expect(edited.data.tables.stays).toMatchObject({ steps: [], from: { sourceId: "lake" } });
    expect(edited.issues.map((issue) => issue.path.split("/")[1])).toEqual(["1", "4", "5"]);
  });

  it("is read again from where it came, keeping its steps and what could not be read", async () => {
    const now = new Date("2026-12-24T09:00:00Z");
    const result = await refreshDocumentData(data, async (source, sql) => (source === "warehouse" ? [{ payer: "Medicaid", ward: "A", sql }, { payer: "Other", ward: "B", sql }] : []), now);
    expect(result.refreshed).toEqual(["stays"]);
    expect(result.kept).toEqual([{ table: "notes", why: "It came from the file notes.csv: give the file again to renew it." }]);
    expect(result.data.tables.stays).toMatchObject({ asOf: now.toISOString(), steps: data.tables.stays!.steps });
    expect(documentTables(result.data).stays).toHaveLength(1);
    const failed = await refreshDocumentData(data, async () => Promise.reject(new Error("No such table.")), now, ["stays"]);
    expect(failed.kept).toEqual([{ table: "stays", why: "No such table." }]);
    expect(failed.data.tables.stays!.rows).toBe(stays);
  });
});

describe("a join", () => {
  const data: DocumentData = {
    tables: {
      stays: { rows: [{ ward: "A", payer: 1, stays: 10 }, { ward: "B", payer: 2, stays: 4 }, { ward: "C", payer: 9, stays: 1 }, { ward: "D", payer: null, stays: 7 }] },
      payers: { rows: [{ id: "1", name: "Medicaid", stays: "many" }, { id: "2", name: "Medicare", stays: "some" }, { id: "2", name: "Medicare Advantage", stays: "few" }], steps: [{ op: "filter", column: "name", is: "!=", value: "Medicare" }] },
    },
  };
  const joined = (how?: "inner" | "left") => applyTableSteps(data.tables.stays!.rows, [{ op: "join", table: "payers", on: [{ column: "payer", to: "id" }], ...(how ? { how } : {}) }], (name) => shapeDocumentTable(data, name).rows);

  it("adds another table's columns where the cells are equal, a number matching the same number as text", () => {
    expect(joined().problems).toEqual([]);
    // The other table is read after its own steps, and its column of the same name is told apart.
    expect(joined().rows).toEqual([
      { ward: "A", payer: 1, stays: 10, id: "1", name: "Medicaid", stays_payers: "many" },
      { ward: "B", payer: 2, stays: 4, id: "2", name: "Medicare Advantage", stays_payers: "few" },
    ]);
    expect(joined("left").rows.map((row) => [row.ward, row.name])).toEqual([["A", "Medicaid"], ["B", "Medicare Advantage"], ["C", null], ["D", null]]);
    expect(describeTableStep({ op: "join", table: "payers", on: [{ column: "payer", to: "id" }], how: "left" })).toBe("Join payers on payer = id, keeping rows with no match");
  });

  it("gives a row once for each match, and drops the matched column when both call it the same", () => {
    const shaped = applyTableSteps([{ id: 2, n: 1 }], [{ op: "join", table: "payers", on: [{ column: "id", to: "id" }] }], () => data.tables.payers!.rows);
    expect(shaped.rows).toEqual([
      { id: 2, n: 1, name: "Medicare", stays: "some" },
      { id: 2, n: 1, name: "Medicare Advantage", stays: "few" },
    ]);
  });

  it("is passed over, with why, when the table or a column is not there, or two tables join each other", () => {
    expect(applyTableSteps(data.tables.stays!.rows, [{ op: "join", table: "gone", on: [{ column: "payer", to: "id" }] }], () => undefined).problems[0]?.message).toContain('no table "gone"');
    expect(joined().problems).toEqual([]);
    expect(applyTableSteps(data.tables.stays!.rows, [{ op: "join", table: "payers", on: [{ column: "payer", to: "code" }] }], () => data.tables.payers!.rows).problems[0]?.message).toContain('payers has no column "code"');
    const looped: DocumentData = { tables: { a: { rows: [{ k: 1, x: 1 }], steps: [{ op: "join", table: "b", on: [{ column: "k", to: "k" }] }] }, b: { rows: [{ k: 1, y: 2 }], steps: [{ op: "join", table: "a", on: [{ column: "k", to: "k" }] }] } } };
    expect(shapeDocumentTable(looped, "a").rows).toEqual([{ k: 1, x: 1, y: 2 }]);
    expect(shapeDocumentTable(looped, "b").rows).toEqual([{ k: 1, y: 2, x: 1 }]);
    expect(documentTables(looped).a).toEqual([{ k: 1, x: 1, y: 2 }]);
  });

  it("stops at the most rows a document keeps, and follows a table that is renamed or keeps one that is joined", () => {
    const many = Array.from({ length: 600 }, () => ({ k: 1 }));
    const blown = applyTableSteps(many, [{ op: "join", table: "many", on: [{ column: "k", to: "k" }] }], () => many);
    expect(blown.rows).toHaveLength(600);
    expect(blown.problems[0]?.message).toContain("more than 250,000 rows");
    const withJoin: DocumentData = { tables: { ...data.tables, stays: { ...data.tables.stays!, steps: [{ op: "join", table: "payers", on: [{ column: "payer", to: "id" }] }] } } };
    expect(editDocumentData(withJoin, [{ op: "remove", name: "payers" }]).issues[0]?.message).toBe('stays joins "payers". Take that step away first.');
    const renamed = editDocumentData(withJoin, [{ op: "rename", name: "payers", to: "plans" }]);
    expect(renamed.issues).toEqual([]);
    expect(renamed.data.tables.stays?.steps).toEqual([{ op: "join", table: "plans", on: [{ column: "payer", to: "id" }] }]);
    expect(documentTables(renamed.data).stays).toHaveLength(2);
    expect(parseDocumentData(withJoin)).toHaveProperty("data");
  });
});
