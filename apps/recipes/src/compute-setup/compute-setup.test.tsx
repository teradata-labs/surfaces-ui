// @vitest-environment jsdom
import type { JsonObject } from "@bufbuild/protobuf";
import { validateApp, validateAppData } from "@surfaces-ui/document";
import { analyticsCatalog, appOperationChecks } from "@surfaces-ui/spec";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ComputeConsole } from "./App.js";
import { computeApp } from "./computeApp.js";
import { computeBackend } from "./compute.js";

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

/** Runs an operation as a person would: asked first where it needs approval, then allowed. */
async function approved(platform: ReturnType<typeof computeBackend>, operationId: string, args: JsonObject, reason?: string) {
  const idempotencyKey = `${operationId}-${Math.random()}`;
  const first = await platform.operations.run({ operationId, args, idempotencyKey });
  if (!first.approval) return first;
  return platform.operations.run({ operationId, args, idempotencyKey, approval: { id: first.approval.id, allow: true, digest: first.approval.digest, ...(reason ? { reason } : {}) } });
}
const setup = { workload: "Analytics", region: "us-east", size: "S", min_clusters: 1, max_clusters: 1, auto_suspend_minutes: 10, auto_resume: true };

describe("setting up and configuring a database's compute", () => {
  it("passes validateApp with the platform's operations, and every query names columns the data has", async () => {
    const platform = computeBackend();
    const { operations } = await platform.operations.listOperations({});
    expect(validateApp(computeApp, analyticsCatalog, appOperationChecks(operations))).toEqual([]);
    const report = await validateAppData(computeApp, analyticsCatalog, platform.dataSource);
    expect(report.problems).toEqual([]);
  });

  it("keeps the platform's rules on its side: approval, names, the credit limit, stale saves and deleting", async () => {
    const platform = computeBackend();
    // Creating costs money, so it is asked first; nothing exists until a person allows it.
    const asked = await platform.operations.run({ operationId: "create-compute", args: { name: "adhoc", ...setup } });
    expect(asked.message).toBe("A person must approve this first. Nothing ran.");
    expect(platform.computes().map((c) => c.name)).not.toContain("adhoc");

    expect((await approved(platform, "create-compute", { ...setup, name: "reporting" })).message).toBe("There is already a compute called reporting. Choose another name.");
    const badName = await platform.operations.run({ operationId: "create-compute", args: { ...setup, name: "Ad Hoc!" } });
    expect(badName.errors.map((e) => e.field)).toEqual(["name"]);
    expect((await approved(platform, "create-compute", { ...setup, name: "adhoc", min_clusters: 3, max_clusters: 2 })).message).toMatch(/Fewest clusters is more than most/);
    // Running now: reporting 4 × 3 = 12 and app-serving 2 × 4 = 8, so 20 of 48. XL × 2 is 32 more.
    expect((await approved(platform, "create-compute", { ...setup, name: "adhoc", size: "XL", max_clusters: 2 })).message).toBe(
      "That needs up to 32 credits an hour, and running compute already uses up to 20 of the account's 48. Choose a smaller size or fewer clusters, or suspend another compute first.",
    );
    expect((await approved(platform, "create-compute", { ...setup, name: "adhoc", size: "L", max_clusters: 2 })).message).toBe("Created adhoc. It is running.");
    expect(platform.computes().find((c) => c.name === "adhoc")).toMatchObject({ status: "running", most_credits_per_hour: 16, created_by: "Ana Ruiz", version: 1 });

    // A save made over someone else's change is refused, and says so.
    const before = platform.computes().find((c) => c.name === "etl-nightly")!;
    platform.touch("etl-nightly", { auto_suspend_minutes: 30 });
    const stale = await platform.operations.run({ operationId: "update-compute", args: { name: "etl-nightly", size: "M", max_clusters: 1, auto_suspend_minutes: 5, version: before.version } });
    expect(stale.message).toMatch(/Someone else changed this compute/);
    const fresh = platform.computes().find((c) => c.name === "etl-nightly")!;
    expect((await platform.operations.run({ operationId: "update-compute", args: { name: "etl-nightly", size: "M", max_clusters: 2, auto_suspend_minutes: 5, version: fresh.version } })).message).toBe("Saved etl-nightly.");

    // Deleting cannot be undone: it needs a reason, and a running compute is suspended first.
    expect((await approved(platform, "delete-compute", { name: "adhoc" }, "Done with it.")).message).toBe("adhoc is running. Suspend it first, so no query running on it is cut off.");
    expect((await platform.operations.run({ operationId: "suspend-compute", args: { name: "adhoc" } })).message).toBe("Suspended adhoc.");
    expect((await approved(platform, "delete-compute", { name: "adhoc" }, "Done with it.")).message).toBe("Deleted adhoc.");
    expect(platform.computes().map((c) => c.name)).toEqual(["reporting", "etl-nightly", "app-serving"]);
  });

  it("sets up a compute from the page: the form's fields are the operation's, approved in the dialog, then opened", async () => {
    const platform = computeBackend();
    const { operations } = await platform.operations.listOperations({});
    window.location.hash = "#/new";
    render(<ComputeConsole dataSource={platform.dataSource} operations={platform.operations} operationDefinitions={operations} />);
    await screen.findByRole("heading", { name: "Set up compute" });
    // The page filled the form in first; the person names it and picks a size.
    await waitFor(() => expect((screen.getByRole("combobox", { name: /^Size/ }) as HTMLSelectElement).value).toBe("S"));
    fireEvent.change(screen.getByRole("textbox", { name: /^Name/ }), { target: { value: "adhoc" } });
    fireEvent.change(screen.getByRole("combobox", { name: /^Size/ }), { target: { value: "M" } });
    fireEvent.click(screen.getByRole("button", { name: "Create compute" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("adhoc")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Create compute" }));
    // `then` opens the compute the operation made.
    await waitFor(() => expect(window.location.hash).toBe("#/compute/adhoc"), { timeout: 5000 });
    await screen.findByRole("heading", { name: "adhoc" });
    expect(platform.computes().find((c) => c.name === "adhoc")).toMatchObject({ size: "M", status: "running" });
  });
});
