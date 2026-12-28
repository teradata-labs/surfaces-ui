import { describe, expect, it } from "vitest";
import { addColumn, addRow, cellFromText, pasteCells, removeColumn, removeRow, renameColumn, setRowCell } from "./doc-rows.js";

const rows = [
  { payer: "Medicare", rate: 0.19 },
  { payer: "Medicaid", rate: 0.24 },
];

describe("a table's rows, changed by hand", () => {
  it("reads typed text as a cell: nothing, a plain number, or the words", () => {
    expect([cellFromText(" "), cellFromText("12.5"), cellFromText("-3"), cellFromText("007"), cellFromText("$4"), cellFromText(" North ")]).toEqual([null, 12.5, -3, "007", "$4", "North"]);
  });

  it("sets a cell, and adds and removes rows and columns without touching what it was given", () => {
    expect(setRowCell(rows, 1, "rate", 0.3)[1]).toEqual({ payer: "Medicaid", rate: 0.3 });
    expect(addRow(rows, 0)).toEqual([rows[0], { payer: null, rate: null }, rows[1]]);
    expect(removeRow(rows, 0)).toEqual([rows[1]]);
    expect(addColumn(rows)).toEqual({ column: "column_3", rows: [{ payer: "Medicare", rate: 0.19, column_3: null }, { payer: "Medicaid", rate: 0.24, column_3: null }] });
    expect(addColumn([]).rows).toEqual([{ column_1: null }]);
    expect(removeColumn(rows, "rate")).toEqual([{ payer: "Medicare" }, { payer: "Medicaid" }]);
    expect(rows[1]).toEqual({ payer: "Medicaid", rate: 0.24 });
  });

  it("renames a column in its place, and not to a name that is taken or empty", () => {
    expect(Object.keys(renameColumn(rows, "payer", "plan")[0]!)).toEqual(["plan", "rate"]);
    expect(renameColumn(rows, "payer", "rate")).toEqual(rows);
    expect(renameColumn(rows, "payer", " ")).toEqual(rows);
  });

  it("pastes a block copied from a spreadsheet from a cell on, growing the table", () => {
    const pasted = pasteCells(rows, 1, "rate", "0.3\t12\n0.1\t40\n");
    expect(pasted.cells).toBe(4);
    expect(pasted.rows).toEqual([
      { payer: "Medicare", rate: 0.19, column_3: null },
      { payer: "Medicaid", rate: 0.3, column_3: 12 },
      { payer: null, rate: 0.1, column_3: 40 },
    ]);
    // One line with no tab is one cell, commas and all.
    expect(pasteCells(rows, 0, "payer", "Blue Cross, PPO").rows[0]).toEqual({ payer: "Blue Cross, PPO", rate: 0.19 });
  });

  it("takes the first line as the columns' names when pasted into a name", () => {
    const pasted = pasteCells([{ column_1: null, column_2: null }], 0, "column_1", "region\tstays\treadmitted\nNorth\t120\t21\nSouth\t90\t18", { headings: true });
    expect(pasted.rows).toEqual([
      { region: "North", stays: 120, readmitted: 21 },
      { region: "South", stays: 90, readmitted: 18 },
    ]);
  });
});
