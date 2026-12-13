// @vitest-environment jsdom
import { create } from "@bufbuild/protobuf";
import type { Pipelines } from "@surfaces-ui/data";
import { CheckKind, CheckSeverity, GetPipelineResponseSchema, ListRunsResponseSchema, PipelineSchema, type Run, RunSchema, RunState } from "@surfaces-ui/proto";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PipelineQuality, type QualityCheck, type QualityRun, QualityScorecard, qualityOf, qualityStanding, standingText } from "./Quality.js";

afterEach(cleanup);

const runs: QualityRun[] = [1, 2, 3, 4, 5].map((d) => ({ id: `run-${d}`, at: `2026-12-0${d}T02:00:00Z` }));
const check = (name: string, results: (number | null)[], severity: QualityCheck["severity"] = "fail"): QualityCheck => ({ name, severity, results, description: `${name} holds` });

describe("qualityStanding", () => {
  it("reads how a check stands from what each run reported", () => {
    expect(qualityStanding(check("a", [0, 0, 0, 0, 0]))).toMatchObject({ state: "pass", streak: 5, turned: false, made: 5, passed: 5 });
    expect(qualityStanding(check("b", [0, 0, 4, 9, 12]))).toMatchObject({ state: "fail", failedRecords: 12, streak: 3, since: 2, turned: true, passed: 2 });
    expect(qualityStanding(check("c", [0, 0, 0, 0, 3], "warn"))).toMatchObject({ state: "warn", streak: 1, since: 4, turned: true });
    expect(qualityStanding(check("d", [5, 5, 5, 5, 0]))).toMatchObject({ state: "pass", streak: 1, turned: true, passed: 1 });
    expect(qualityStanding(check("e", [null, null, null, null, null]))).toMatchObject({ state: "unknown", made: 0 });
  });

  it("steps over runs that did not make the check, and says when the last one that did was not the latest", () => {
    const standing = qualityStanding(check("f", [0, null, 7, null, null]));
    expect(standing).toMatchObject({ state: "fail", lastRun: 2, streak: 1, made: 2, passed: 1 });
    expect(standingText(standing, runs)).toBe("Last made Dec 3. Began failing in that run");
    expect(standingText(qualityStanding(check("b", [0, 0, 4, 9, 12])), runs)).toBe("Failing since Dec 3, 3 runs");
    expect(standingText(qualityStanding(check("d", [5, 5, 5, 5, 0])), runs)).toBe("Recovered in the latest run");
    expect(standingText(qualityStanding(check("a", [0, 0, 0, 0, 0])), runs)).toBe("Passed every run shown");
  });
});

describe("QualityScorecard", () => {
  const datasets = [
    { name: "customers", checks: [check("unique_customer_id", [0, 0, 0, 0, 0])] },
    { name: "orders_clean", checks: [check("not_null_status", [0, 0, 0, 0, 0]), check("unique_order_id", [0, 0, 0, 0, 12]), check("row_count", [1, 1, 1, 1, 0], "warn")] },
    { name: "region_revenue", checks: [check("accepted_region", [0, 0, 2, 2, 2], "warn"), check("fresh", [null, null, null, null, null])] },
  ];

  it("says how many checks pass, what began failing and what recovered, with failing datasets first", () => {
    const { container } = render(<QualityScorecard runs={runs} datasets={datasets} label="Sales" />);
    expect(container.querySelector(".sf-quality-summary")?.textContent).toBe("3 of 6 checks passing as of Dec 5, 02:00 AM UTC. 1 failing. 1 with a warning. 1 not run yet.");
    expect(container.querySelector('[data-change="began"]')?.textContent).toContain("orders_clean.unique_order_id");
    expect(container.querySelector('[data-change="recovered"]')?.textContent).toContain("orders_clean.row_count");
    const region = screen.getByRole("region", { name: "Data quality, Sales" });
    expect([...region.querySelectorAll(".sf-quality-dataset th")].map((th) => th.firstChild?.textContent)).toEqual(["orders_clean", "region_revenue", "customers"]);
    const row = within(region).getByRole("rowheader", { name: /^unique_order_id/ }).closest("tr")!;
    expect(row.getAttribute("data-state")).toBe("fail");
    expect(row.textContent).toContain("! Failed");
    expect(row.textContent).toContain("12 rows break it");
    expect(row.textContent).toContain("Passed 4 of 5 runs");
    // One mark for each run, and the last is the one that found rows.
    expect([...row.querySelectorAll(".sf-quality-cell")].map((c) => c.getAttribute("data-state"))).toEqual(["pass", "pass", "pass", "pass", "fail"]);
    expect(row.querySelector(".sf-quality-strip")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("offers what breaks a failing check, and tells the agent it was opened", () => {
    const onOpenFailing = vi.fn();
    const onContext = vi.fn();
    render(<QualityScorecard runs={runs} datasets={[{ name: "orders_clean", checks: [check("unique_order_id", [0, 0, 0, 0, 12]), check("ok", [0, 0, 0, 0, 0]), { ...check("no_query", [0, 0, 0, 0, 1]), canOpenFailing: false }] }]} onOpenFailing={onOpenFailing} onContext={onContext} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["See what breaks it: unique_order_id on orders_clean"]);
    fireEvent.click(buttons[0]!);
    expect(onOpenFailing).toHaveBeenCalledWith("orders_clean", expect.objectContaining({ name: "unique_order_id" }));
    expect(onContext).toHaveBeenCalledWith({ kind: "check.opened", summary: "Opened what breaks unique_order_id on orders_clean.", subject: { dataset: "orders_clean", check: "unique_order_id", severity: "fail", failedRecords: 12 } });
  });

  it("says so when there are no checks, or no run has made them", () => {
    render(<QualityScorecard runs={runs} datasets={[]} />);
    expect(screen.getByText("No checks are defined.")).toBeTruthy();
    cleanup();
    render(<QualityScorecard runs={[]} datasets={[{ name: "orders", checks: [check("a", [])] }]} />);
    expect(screen.getByText("No run has made these checks yet.")).toBeTruthy();
  });
});

describe("a pipeline's runs", () => {
  const pipeline = create(PipelineSchema, {
    summary: { id: "sales", name: "Sales" },
    datasets: [
      { name: "orders_raw" },
      { name: "orders_clean", checks: [{ name: "unique_order_id", kind: CheckKind.UNIQUE, columns: ["order_id"] }, { name: "not_null_status", kind: CheckKind.NOT_NULL, columns: ["status"], severity: CheckSeverity.WARN }] },
    ],
  });
  const run = (n: number, failed: number): Run =>
    create(RunSchema, {
      id: `run-${n}`,
      pipelineId: "sales",
      state: RunState.COMPLETED,
      startTime: `2026-12-0${n}T02:00:00Z`,
      datasetRuns: [{ name: "orders_clean", state: RunState.COMPLETED, checks: [{ name: "unique_order_id", failedRecords: BigInt(failed), failingRowsSql: failed ? "SELECT order_id FROM orders_clean GROUP BY 1 HAVING COUNT(*) > 1" : "" }] }],
    });
  // Newest first, as a backend lists them; a dry run and a run that built another dataset are among them.
  const listed = [run(5, 3), create(RunSchema, { id: "dry", startTime: "2026-12-04T09:00:00Z", dryRun: true, datasetRuns: [{ name: "orders_clean", checks: [{ name: "unique_order_id", failedRecords: 99n }] }] }), run(4, 0), create(RunSchema, { id: "other", startTime: "2026-12-03T02:00:00Z", datasetRuns: [{ name: "orders_raw" }] }), run(2, 0), run(1, 0)];

  it("become each check's results, oldest first, without dry runs or runs that made no check", () => {
    const quality = qualityOf(pipeline, listed, 3);
    expect(quality.runs.map((r) => r.id)).toEqual(["run-2", "run-4", "run-5"]);
    expect(quality.datasets).toEqual([
      {
        name: "orders_clean",
        checks: [
          { name: "unique_order_id", description: expect.stringContaining("order_id"), severity: "fail", results: [0, 0, 3] },
          { name: "not_null_status", description: expect.stringContaining("status"), severity: "warn", results: [null, null, null] },
        ],
      },
    ]);
  });

  it("are read from the backend, and a failing check's query is handed to the host and never run", async () => {
    const pipelines = { getPipeline: vi.fn(async () => create(GetPipelineResponseSchema, { pipeline })), listRuns: vi.fn(async () => create(ListRunsResponseSchema, { runs: listed })) } as unknown as Pipelines;
    const onOpenSql = vi.fn();
    render(<PipelineQuality pipelineId="sales" runs={4} pipelines={pipelines} onOpenSql={onOpenSql} />);
    await waitFor(() => expect(screen.getByRole("region", { name: "Data quality, Sales" })).toBeTruthy());
    expect(pipelines.listRuns).toHaveBeenCalledWith({ pipelineId: "sales", pageSize: 12 });
    expect(screen.getByText(/Began failing in the latest run: orders_clean.unique_order_id/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See what breaks it: unique_order_id on orders_clean" }));
    expect(onOpenSql).toHaveBeenCalledWith(expect.stringContaining("HAVING COUNT(*) > 1"), "orders_clean", "unique_order_id");
  });

  it("says what went wrong when the backend does", async () => {
    const pipelines = { getPipeline: async () => Promise.reject(new Error("The pipeline service is not reachable.")), listRuns: async () => create(ListRunsResponseSchema, {}) } as unknown as Pipelines;
    render(<PipelineQuality pipelineId="sales" pipelines={pipelines} />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The pipeline service is not reachable."));
  });
});
