import { describe, expect, it } from "vitest";
import { createTiming } from "./timing.js";

const DATABASE_CALL = Symbol.for("surfaces-ui.database-call");
const tell = (spent: number) => (globalThis as unknown as Record<symbol, (ms: number) => void>)[DATABASE_CALL]!(spent);
const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

describe("timing", () => {
  it("gives each request the database time of its own calls, when two run at once", async () => {
    const timing = createTiming();
    await Promise.all([
      timing.around("execute", async () => {
        await wait(5);
        tell(100);
        tell(20);
        return { structuredContent: { messages: ["abc"] } };
      }),
      timing.around("listTables", async () => {
        tell(7);
        await wait(1);
        return { structuredContent: {} };
      }),
      timing.around("execute", async () => ({ structuredContent: {} })),
    ]);
    const byCalls = Object.fromEntries(timing.requests.map((request) => [`${request.method}:${request.databaseCalls}`, request.databaseMs]));
    expect(byCalls).toEqual({ "execute:2": 120, "listTables:1": 7, "execute:0": 0 });
    // A database call made outside any request is not counted against one.
    tell(999);
    expect(timing.requests.reduce((sum, request) => sum + request.databaseMs, 0)).toBe(127);
  });

  it("reports numbers and method names, and nothing a request carried", async () => {
    const timing = createTiming();
    expect(timing.report()).toContain("No view has asked");
    await timing.around("execute", async () => {
      tell(40);
      return { structuredContent: { messages: ["MARKER-VALUE"] } };
    });
    await timing.around("execute", async () => ({ isError: true, structuredContent: { messages: ["MARKER-VALUE"] } }));
    const report = timing.report();
    expect(report).toContain("execute: 1 that asked the database");
    expect(report).toContain("1 requests failed");
    expect(report).not.toContain("MARKER-VALUE");
  });

  it("keeps only the last requests", async () => {
    const timing = createTiming(3);
    for (let index = 0; index < 5; index++) await timing.around("execute", async () => ({}));
    expect(timing.requests).toHaveLength(3);
  });
});
