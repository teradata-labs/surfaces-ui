import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as agentLibrary from "@surfaces-ui/agent";
import { describe, expect, it } from "vitest";
import { Ledger } from "./cost.ts";
import { evalById } from "./evals.ts";
import { syntheticFixtures } from "./fixtures.ts";
import type { Model, ModelReply, ModelRequest } from "./gateway.ts";
import { assertReader, defaultReader, libraryReaderAvailable, libraryRetryMessage, readReplyLibrary } from "./reader.ts";
import { compareSets } from "./compare.ts";
import { report } from "./report.ts";
import { Bench, type Options, replay } from "./runner.ts";
import { type CallRecord, Store, finals, firstAnswers, firstId } from "./store.ts";

const msg = (components: unknown[]) => [
  { version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:surfaces:catalog:analytics:v1" } },
  { version: "1.0", updateComponents: { surfaceId: "main", components } },
];
const good = [{ id: "root", component: "Column", children: ["t"] }, { id: "t", component: "Text", text: "Hello", variant: "h1" }];
const fence = (body: string) => "```json\n" + body + "\n```";
/** Synthetic stand-ins for what Haiku wrote: an extra closing brace after a message; and a broken block followed by a whole one. */
const strayBrace = fence(msg(good).map((m) => JSON.stringify(m)).join("\n").replace(/\}$/, "}}"));
const brokenThenWhole = `${fence('{"version":"1.0","createSurface":{"surfaceId":"main","catalogId":"urn:surfaces:catalog:analytics:v1","components":[{"id":"root","component":Hero_PLACEHOLDER}')}\n\nCorrection:\n${fence(msg(good).map((m) => JSON.stringify(m)).join("\n"))}`;
const unknownComponent = fence(msg([{ id: "root", component: "Nope" }]).map((m) => JSON.stringify(m)).join("\n"));
const e1 = evalById("e1");
// The library's forgiving reader is not on every checkout: main's @surfaces-ui/agent has no readMessages (it comes from the polish branch),
// so the tests that exercise it skip there.
const REPAIR_REQUEST = (agentLibrary as unknown as { REPAIR_REQUEST?: string }).REPAIR_REQUEST ?? "";
const library = describe.skipIf(!libraryReaderAvailable);

describe("which reader a run uses", () => {
  it(`defaults to ${libraryReaderAvailable ? "library" : "strict"} on this checkout`, () => {
    expect(defaultReader()).toBe(libraryReaderAvailable ? "library" : "strict");
  });
  it("accepts strict anywhere, and refuses an explicit library reader early, with a clear message, where the library lacks it", () => {
    expect(() => assertReader("strict")).not.toThrow();
    if (libraryReaderAvailable) expect(() => assertReader("library")).not.toThrow();
    else expect(() => assertReader("library")).toThrow(/--retry-reader library needs readMessages/);
  });
});

library("the library's reader against this harness's strict one", () => {
  it("takes a reply with a stray closing brace that the strict reader refuses, and says what it repaired", () => {
    const strict = replay(e1, [strayBrace], "strict").validity[0]!;
    expect(strict.valid).toBe(false);
    const [library] = replay(e1, [strayBrace], "library").validity;
    expect(library).toMatchObject({ valid: true, reader: "library", strictValid: false });
    expect(library!.repairs!.join(" ")).toContain("closing }");
  });
  it("takes a broken block followed by a whole one", () => {
    expect(replay(e1, [brokenThenWhole], "strict").validity[0]!.valid).toBe(false);
    const read = readReplyLibrary("analytics", brokenThenWhole);
    expect(read.validity.valid).toBe(true);
    expect(read.repairs.join(" ")).toContain("earlier block");
  });
  it("agrees with the strict reader on a reply that is fine, and on one the catalog refuses", () => {
    const fine = fence(msg(good).map((m) => JSON.stringify(m)).join("\n"));
    expect(replay(e1, [fine], "library").validity[0]).toMatchObject({ valid: true, strictValid: true });
    expect(replay(e1, [unknownComponent], "library").validity[0]).toMatchObject({ valid: false, strictValid: false });
  });
  it("draws the repaired page", () => {
    const { surfaces } = replay(e1, [strayBrace], "library");
    expect(Object.values(surfaces)[0]!.components.t).toBeDefined();
  });
});

library("an issue the library leaves out is not a slip", () => {
  it("does not count a contract that cannot be read (dropped) as a slip, and draws the page without it", () => {
    const created = { version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:surfaces:catalog:analytics:v1", metadata: { extensions: { surfaces_expects: { approve: { type: "nope" } } } } } };
    const reply = fence([JSON.stringify(created), JSON.stringify(msg(good)[1])].join("\n"));
    const read = readReplyLibrary("analytics", reply);
    expect(read.validity.slips).toEqual([]);
    expect(Object.keys(read.surfaces)).toEqual(["main"]);
  });
});

library("the retry message is the shipped repair loop's", () => {
  it("is its request text, what was repaired, then the problems that remain, in the library's own wording", () => {
    const read = readReplyLibrary("analytics", strayBrace.replace("Hello", "Hello") + "\n" + unknownComponent);
    const message = libraryRetryMessage(read);
    expect(message.startsWith(REPAIR_REQUEST)).toBe(true);
    expect(message).toContain("Your last reply was repaired");
    expect(message).toContain("Problems with surfaces you drew (fix them with a new message):");
    expect(message).toMatch(/- VALIDATION_FAILED on "main" at \/updateComponents\/components\/0/);
  });
  it("names a missing root when that is all that is wrong", () => {
    const read = readReplyLibrary("analytics", fence(JSON.stringify(msg([{ id: "t", component: "Text", text: "x" }])[0])));
    expect(libraryRetryMessage(read)).toContain("No component has the id root.");
  });
});

/** A model that answers by call id, so a reply can be broken in exactly one way. */
const scripted = (replies: Record<string, string>, seen: ModelRequest[] = []): Model => ({
  async call(request: ModelRequest): Promise<ModelReply> {
    seen.push(request);
    const text = replies[request.id.endsWith("~retry") ? "retry" : "first"]!;
    return { text, usage: { input: 10, output: 10, cacheRead: 0, cacheWrite: 0 }, seconds: 1, answeredBy: "scripted", finish: "stop", usd: 0.01, costSource: "prices", attempts: 1 };
  },
});
const run = async (first: string, reader: "library" | "strict") => {
  const dir = mkdtempSync(path.join(tmpdir(), "bench-reader-"));
  const seen: ModelRequest[] = [];
  const store = new Store(path.join(dir, "calls.json"));
  const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces"], evals: ["e1"], runs: [1], maxTokens: 1000, concurrency: 1, workRoot: dir, fixtures: syntheticFixtures(), secrets: {} as never, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "j", turns: "build", retry: true, reader };
  const bench = new Bench(options, scripted({ first, retry: fence(msg(good).map((m) => JSON.stringify(m)).join("\n")) }, seen), new Ledger(path.join(dir, "l.jsonl"), 100), store, () => undefined);
  await bench.generate();
  return { store, seen };
};

describe("the retry trigger is: still fails after the shipped reader", () => {
  it.skipIf(!libraryReaderAvailable)("does not retry a reply the shipped reader repairs, and records the repair and that strict would have failed it", async () => {
    const { store, seen } = await run(strayBrace, "library");
    expect(seen).toHaveLength(1);
    const record = store.calls[0]!;
    expect(record.retry).toEqual({ happened: false });
    expect(record.validity).toMatchObject({ valid: true, reader: "library", strictValid: false });
    expect(record.validity!.repairs!.join(" ")).toContain("closing }");
  });
  it.skipIf(!libraryReaderAvailable)("retries one the reader cannot save, with the shipped message, once", async () => {
    const { store, seen } = await run(unknownComponent, "library");
    expect(seen).toHaveLength(2);
    expect(String(seen[1]!.messages.at(-1)!.content).startsWith(REPAIR_REQUEST)).toBe(true);
    const first = store.get(firstId(store.calls[0]!.id))!;
    expect(first.validity).toMatchObject({ valid: false, strictValid: false });
    expect(store.get("surfaces-claude-sonnet-5-5-e1-build-r1")!.validity?.valid).toBe(true);
  });
  it("with the strict reader the stray brace is retried, as before", async () => {
    const { seen } = await run(strayBrace, "strict");
    expect(seen).toHaveLength(2);
  });
});

const rec = (id: string, over: Partial<CallRecord> = {}): CallRecord => ({ id, side: "surfaces", model: "m", eval: "e1", turn: "build", run: 1, maxTokens: 1, status: "ok", at: "", usd: 0.1, seconds: 10, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, validity: { valid: true, strictValid: true }, ...over });
describe("the report and compare for the Surfaces side", () => {
  const all = [
    rec("a", { validity: { valid: true, strictValid: false, repairs: ["A closing } with nothing open to close was left out (line 4). Close each message once."] }, retry: { happened: false } }),
    rec("b", { retry: { happened: true, trigger: "validation", reason: "x", usd: 0.1, seconds: 5 } }),
    rec(firstId("b"), { firstOf: "b", validity: { valid: false, strictValid: false } }),
  ];
  it("shows first answer (shipped reader), first answer (strict reader) and with one retry", () => {
    const text = report(all);
    expect(text).toContain("valid, first answer (shipped reader) | valid, first answer (strict reader) | valid, with one retry");
    expect(text).toMatch(/\| 2 \| 1 \| 50% \(1\/2\) \| 0% \(0\/2\) \| 100% \(2\/2\) \|/);
    expect(text).toContain("1 x A closing } with nothing open to close was left out (line N)");
  });
  it("compare has the same three rows", () => {
    const text = compareSets([{ name: "s", calls: finals(all), first: firstAnswers(all) }]);
    expect(text).toContain("| valid, first answer (shipped reader) | 1/2 (50%) |");
    expect(text).toContain("| valid, first answer, strict reader | 0/2 (0%) |");
    expect(text).toContain("| valid, with one retry | 2/2 (100%) |");
  });
});
