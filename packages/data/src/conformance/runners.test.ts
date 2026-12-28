// The runners' own functions are handed in as they are imported, with no wrapper and no cast: this file is
// type-checked by `pnpm typecheck`, so a `VitestLike` or `NodeTestLike` they stop fitting fails there.
import { before as nodeBefore, describe as nodeDescribe, it as nodeIt } from "node:test";
import { beforeAll, describe, expect, it } from "vitest";
import { type CheckInfo, type ConformanceReport, nodeTestConformance, vitestConformance } from "./report.js";

const checks: CheckInfo[] = [
  { id: "a.passes", title: "A check that passes" },
  { id: "a.skipped", title: "A check that is skipped" },
  { id: "a.left-out", title: "A check the report does not hold" },
];

const report = async (): Promise<ConformanceReport> => ({
  interface: "Example",
  subject: "runners",
  results: [
    { ...checks[0]!, status: "passed", reason: "As expected.", durationMs: 0 },
    { ...checks[1]!, status: "skipped", reason: "Nothing to run against.", durationMs: 0 },
  ],
  passed: 1,
  failed: 0,
  skipped: 1,
  ok: true,
});

// Vitest's own functions, run for real: one test per check, the skipped ones skipped.
vitestConformance({ beforeAll, describe, it }, "vitest's own functions", checks, report);

describe("node:test's own functions", () => {
  it("fit NodeTestLike", () => {
    // Compiling is the test. Vitest is the runner in this process, so node:test's functions are not called here:
    // tests they register would run outside it.
    const register = () => nodeTestConformance({ before: nodeBefore, describe: nodeDescribe, it: nodeIt }, "node:test", checks, report);
    expect(register).toBeTypeOf("function");
  });

  it("are called as node:test calls them", async () => {
    const bodies: (() => unknown)[] = [];
    const hooks: (() => Promise<void>)[] = [];
    const skipped: (string | undefined)[] = [];
    nodeTestConformance(
      {
        describe: (_name, body) => body(),
        it: (_name, body) => bodies.push(() => body({ skip: (reason) => skipped.push(reason) })),
        before: (body, options) => {
          expect(options?.timeout).toBe(5);
          hooks.push(body);
        },
      },
      "a runner",
      checks,
      report,
      { timeoutMs: 5 },
    );
    for (const hook of hooks) await hook();
    for (const body of bodies) expect(await body()).toBeUndefined();
    expect(skipped).toEqual(["Nothing to run against.", "Not run."]);
  });
});
