// @vitest-environment jsdom
import type { DocumentData } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataPanel, dataTables } from "./index.js";

afterEach(cleanup);

const start: DocumentData = { tables: { stays: { rows: [{ payer: "Medicaid", stays: 1200, readmitted: 389 }, { payer: "Medicare", stays: 3100, readmitted: 620 }], from: { sourceId: "warehouse", sql: "SELECT * FROM stays" } } } };

function draw(run?: (sourceId: string, sql: string) => Promise<Record<string, unknown>[]>, readers?: (table: string) => number) {
  const onData = vi.fn();
  function Host() {
    const [data, setData] = useState(start);
    return (
      <DataPanel
        data={data}
        onData={(next) => {
          onData(next);
          setData(next);
        }}
        sources={[{ id: "warehouse", label: "Warehouse" }, { id: "lake", label: "Lake" }]}
        {...(run ? { run } : {})}
        {...(readers ? { readers } : {})}
      />
    );
  }
  render(<Host />);
  return onData;
}
/** The table under "What is read": a table's rows after its steps, apart from the grid its own rows are typed in. */
const read = () => within(document.querySelector<HTMLElement>(".sf-data-preview")!);
const last = (onData: ReturnType<typeof vi.fn>) => onData.mock.lastCall![0] as DocumentData;

describe("DataPanel", () => {
  it("is drawn for a document with no table yet", () => {
    // No table is chosen and no rename is under way: both are undefined, which once read as a rename under way.
    render(<DataPanel data={{ tables: {} }} onData={() => undefined} />);
    expect(screen.getByLabelText("A file of rows")).toBeTruthy();
  });

  it("takes a file as a new table, and says so", async () => {
    const onData = draw();
    const file = new File(["payer,rate\nMedicaid,32.4\nUninsured,30.2\n"], "Rates by payer.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("A file of rows"), { target: { files: [file] } });
    await waitFor(() => expect(onData).toHaveBeenCalled());
    expect(last(onData).tables.rates_by_payer).toMatchObject({ rows: [{ payer: "Medicaid", rate: 32.4 }, { payer: "Uninsured", rate: 30.2 }], file: { name: "Rates by payer.csv" } });
    expect(screen.getByRole("status").textContent).toContain("Added rates_by_payer");
    expect(dataTables(last(onData))[1]).toEqual({ source: "page", name: "rates_by_payer", columns: [{ name: "payer" }, { name: "rate", numeric: true }] });
  });

  it("adds steps that shape what is read, shows the result, and takes one away", () => {
    const onData = draw();
    fireEvent.change(screen.getByLabelText("What it does"), { target: { value: "compute" } });
    fireEvent.change(screen.getByLabelText("New column"), { target: { value: "share" } });
    fireEvent.change(screen.getByLabelText("Is"), { target: { value: "readmitted" } });
    fireEvent.change(screen.getByLabelText("This column"), { target: { value: "stays" } });
    fireEvent.click(screen.getByRole("button", { name: "Add the step" }));
    expect(last(onData).tables.stays!.steps).toEqual([{ op: "compute", as: "share", left: "readmitted", operator: "/", right: "stays" }]);
    expect(screen.getByRole("columnheader", { name: "share" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What it does"), { target: { value: "sort" } });
    fireEvent.change(screen.getByLabelText("By"), { target: { value: "share" } });
    fireEvent.click(screen.getByRole("button", { name: "Add the step" }));
    expect(read().getAllByRole("row")[1]!.textContent).toContain("Medicaid");
    fireEvent.click(screen.getByRole("button", { name: "Remove step 1" }));
    expect(last(onData).tables.stays!.steps).toEqual([{ op: "sort", column: "share", descending: true }]);
    expect(screen.getByRole("alert").textContent).toContain('no column "share"');
  });

  it("totals by a column, with more than one total", () => {
    const onData = draw();
    fireEvent.change(screen.getByLabelText("What it does"), { target: { value: "group" } });
    fireEvent.click(screen.getByLabelText("payer"));
    fireEvent.change(screen.getByLabelText("Of"), { target: { value: "stays" } });
    fireEvent.click(screen.getByRole("button", { name: "And another" }));
    fireEvent.change(screen.getByLabelText("Of"), { target: { value: "readmitted" } });
    fireEvent.click(screen.getByRole("button", { name: "Add the step" }));
    expect(last(onData).tables.stays!.steps).toEqual([{ op: "group", by: ["payer"], measures: [{ column: "stays", aggregate: "sum", as: "stays" }, { column: "readmitted", aggregate: "sum", as: "readmitted" }] }]);
  });

  it("reads a table again, and from another source, keeping its rows when that fails", async () => {
    const run = vi.fn(async (source: string) => {
      if (source === "lake") throw new Error("No such table.");
      return [{ payer: "Medicaid", stays: 1300, readmitted: 400 }];
    });
    const onData = draw(run);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(onData).toHaveBeenCalled());
    expect(last(onData).tables.stays).toMatchObject({ rows: [{ stays: 1300 }], from: { sourceId: "warehouse" } });
    expect(last(onData).tables.stays!.asOf).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Read from"), { target: { value: "lake" } });
    fireEvent.click(screen.getByRole("button", { name: "Read from here" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Lake could not be read: No such table."));
    expect(onData).toHaveBeenCalledTimes(1);
  });

  it("will not remove or rename a table that a chart reads", () => {
    draw(undefined, () => 2);
    expect((screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(screen.getByText(/2 charts or tables in the document read it/)).toBeTruthy();
  });

  it("joins another of the document's tables on a column, read after that table's own steps", () => {
    const onData = vi.fn();
    const both: DocumentData = { tables: { stays: { rows: [{ payer: 1, stays: 1200 }, { payer: 2, stays: 3100 }, { payer: 7, stays: 5 }] }, payers: { rows: [{ id: 1, plan: "Medicaid" }, { id: 2, plan: "Medicare" }], steps: [{ op: "rename", from: "plan", to: "name" }] } } };
    function Host() {
      const [data, setData] = useState(both);
      return (
        <DataPanel
          data={data}
          onData={(next) => {
            onData(next);
            setData(next);
          }}
        />
      );
    }
    render(<Host />);
    fireEvent.change(screen.getByLabelText("What it does"), { target: { value: "join" } });
    fireEvent.change(screen.getByLabelText("This table's"), { target: { value: "payer" } });
    fireEvent.change(screen.getByLabelText("Matches, in payers,"), { target: { value: "id" } });
    fireEvent.click(screen.getByRole("switch", { name: "Keep rows with no match" }));
    fireEvent.click(screen.getByRole("button", { name: "Add the step" }));
    expect(last(onData).tables.stays!.steps).toEqual([{ op: "join", table: "payers", on: [{ column: "payer", to: "id" }], how: "left" }]);
    expect(screen.getByText("Join payers on payer = id, keeping rows with no match")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "name" })).toBeTruthy();
    expect(read().getAllByRole("row")).toHaveLength(4);
    expect(dataTables(last(onData)).find((each) => each.name === "stays")!.columns.map((each) => each.name)).toEqual(["payer", "stays", "id", "name"]);
    // The joined table cannot be taken away while the join stands.
    fireEvent.click(screen.getByRole("button", { name: /payers/ }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(last(onData).tables.payers).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain('stays joins "payers"');
  });

  it("types in a cell, renames a column, and adds and removes rows", () => {
    const onData = draw();
    const cell = screen.getByLabelText("readmitted, row 1") as HTMLInputElement;
    expect(cell.value).toBe("389");
    fireEvent.change(cell, { target: { value: "401" } });
    fireEvent.blur(cell);
    // A number typed is a number kept, and the table's query and other rows are left as they were.
    expect(last(onData).tables.stays).toMatchObject({ rows: [{ payer: "Medicaid", stays: 1200, readmitted: 401 }, { payer: "Medicare" }], from: { sourceId: "warehouse" } });
    const head = screen.getByLabelText("Name of column payer");
    fireEvent.change(head, { target: { value: "plan" } });
    fireEvent.blur(head);
    expect(Object.keys(last(onData).tables.stays!.rows[0]!)).toEqual(["plan", "stays", "readmitted"]);
    fireEvent.click(screen.getByRole("button", { name: "Add a row" }));
    expect(last(onData).tables.stays!.rows).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Remove row 1" }));
    expect(last(onData).tables.stays!.rows.map((row) => row.plan)).toEqual(["Medicare", null]);
  });

  it("starts an empty table and fills it by pasting from a spreadsheet into a column's name", () => {
    const onData = draw();
    fireEvent.click(screen.getByRole("button", { name: "New table" }));
    expect(Object.keys(last(onData).tables)).toEqual(["stays", "table"]);
    fireEvent.paste(screen.getByLabelText("Name of column column_1"), { clipboardData: { getData: () => "region\tstays\nNorth\t120\nSouth\t90\n" } });
    expect(last(onData).tables.table!.rows).toEqual([{ region: "North", stays: 120 }, { region: "South", stays: 90 }, { region: null, stays: null }]);
    // Pasted into a cell, a block fills from there and the table grows to hold it.
    fireEvent.paste(screen.getByLabelText("stays, row 3"), { clipboardData: { getData: () => "75\t0.2\n60\t0.3" } });
    expect(last(onData).tables.table!.rows.slice(2)).toEqual([{ region: null, stays: 75, column_3: 0.2 }, { region: null, stays: 60, column_3: 0.3 }]);
  });
});
