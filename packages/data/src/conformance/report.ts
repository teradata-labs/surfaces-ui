// The parts every conformance suite shares: a check, the report it ends in, and the small runner between them.
// Nothing here imports a test runner, an engine or a server.

export type CheckStatus = "passed" | "failed" | "skipped";

/** One check as a list shows it before anything has run. */
export interface CheckInfo {
  /** Stable, dotted: `filter.between`, `stream.order`. The first part is the group. */
  id: string;
  /** What must hold, as a sentence. */
  title: string;
}

export interface CheckResult extends CheckInfo {
  status: CheckStatus;
  /**
   * A plain sentence. For a failure: what was sent, what was expected and
   * what came back, so the fix can be found from this alone. For a skip: why
   * it was not run. For a pass: what was seen.
   */
  reason: string;
  durationMs: number;
}

export interface ConformanceReport {
  /** The interface checked: `DataSource`, `Operations`, `Forms` and so on. */
  interface: string;
  /** The name the caller gave the adapter. */
  subject: string;
  results: CheckResult[];
  passed: number;
  failed: number;
  skipped: number;
  /** True when nothing failed. */
  ok: boolean;
}

export interface RunOptions {
  /** A name for the adapter, for the report. */
  subject?: string;
  /** Run only these checks: ids, or a group's prefix (`filter`, `page`). */
  only?: string[];
  /**
   * What the backend cannot do, as ids or prefixes (`group`, `filter.contains`).
   * Each is still tried. A plain refusal (an error with a message) is then a
   * skip, and wrong rows are still a failure: a backend that cannot do
   * something must say so, never answer with something else.
   */
  unsupported?: string[];
  /** The most one check may take, in milliseconds. Default 30,000. */
  timeoutMs?: number;
  /** Called as each check ends, for a caller that prints as it goes. */
  onResult?(result: CheckResult): void;
}

/** Thrown by a check to fail with a sentence. */
export class ConformanceFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConformanceFailure";
  }
}

/** Thrown by a check that has nothing to run against. */
export class ConformanceSkip extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConformanceSkip";
  }
}

/** What the adapter itself threw, kept apart from a failure the suite found. */
export class AdapterRejection extends Error {
  constructor(
    readonly call: string,
    readonly thrown: unknown,
  ) {
    super(`${call} was refused: ${messageOf(thrown)}`);
    this.name = "AdapterRejection";
  }
}

/** What an error says, for a check's sentence. The suite's own: not exported from `@surfaces-ui/data/conformance`. */
export function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return typeof error === "string" ? error : String(error);
}

export const fail = (message: string): never => {
  throw new ConformanceFailure(message);
};

export const skip = (message: string): never => {
  throw new ConformanceSkip(message);
};

/** Runs an adapter call, so that what it throws is known to be the adapter's. */
export async function calling<T>(call: string, run: () => T | Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ConformanceFailure || error instanceof ConformanceSkip) throw error;
    throw new AdapterRejection(call, error);
  }
}

/**
 * Expects a call to be refused, and returns what it threw. `otherwise` is
 * given what came back instead, and writes the failure.
 */
export async function refused<T>(call: () => T | Promise<T>, otherwise: (value: T) => string): Promise<unknown> {
  let value: T;
  try {
    value = await call();
  } catch (error) {
    if (error instanceof ConformanceFailure || error instanceof ConformanceSkip) throw error;
    return error;
  }
  return fail(otherwise(value));
}

/** Shows a value in a message: short, and readable where JSON is not (bigint, undefined). */
export function show(value: unknown): string {
  const text = JSON.stringify(value, (_key, v: unknown) => (typeof v === "bigint" ? Number(v) : v === undefined ? null : v));
  if (text === undefined) return String(value);
  return text.length > 240 ? `${text.slice(0, 237)}...` : text;
}

/** A check: what it is, and the function that throws when it does not hold. A string it returns is what it saw. */
export interface Check<C> extends CheckInfo {
  run(context: C): Promise<string | void> | string | void;
}

const matches = (id: string, patterns: string[] | undefined): boolean => (patterns ?? []).some((p) => id === p || id.startsWith(`${p}.`));

function summarise(name: string, subject: string, results: CheckResult[]): ConformanceReport {
  const count = (status: CheckStatus) => results.filter((r) => r.status === status).length;
  const failed = count("failed");
  return { interface: name, subject, results, passed: count("passed"), failed, skipped: count("skipped"), ok: failed === 0 };
}

/** Runs checks one after another (they may share the backend's state) and gathers the report. */
export async function runChecks<C>(name: string, checks: readonly Check<C>[], context: C, options: RunOptions = {}): Promise<ConformanceReport> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const results: CheckResult[] = [];
  for (const check of checks) {
    if (options.only && options.only.length > 0 && !matches(check.id, options.only)) continue;
    const started = Date.now();
    const declared = matches(check.id, options.unsupported);
    let status: CheckStatus = "passed";
    let reason = "As expected.";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const seen = await Promise.race([
        Promise.resolve().then(() => check.run(context)),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new ConformanceFailure(`No answer in ${Math.round(timeoutMs / 1000)} s. The call never resolved or rejected.`)), timeoutMs);
        }),
      ]);
      if (typeof seen === "string" && seen !== "") reason = seen;
      if (declared) reason = `Declared unsupported, but it works. ${reason}`;
    } catch (error) {
      if (error instanceof ConformanceSkip) {
        status = "skipped";
        reason = error.message;
      } else if (error instanceof AdapterRejection && declared) {
        // What a backend cannot do, it must refuse in words. This one did.
        if (messageOf(error.thrown).trim() === "") {
          status = "failed";
          reason = `Declared unsupported, and ${error.call} was refused, but with no message. Say what the backend cannot do.`;
        } else {
          status = "skipped";
          reason = `Declared unsupported, and the adapter refuses it in words: "${messageOf(error.thrown)}"`;
        }
      } else if (error instanceof ConformanceFailure) {
        status = "failed";
        reason = declared ? `Declared unsupported, so it must be refused with an error, but it answered. ${error.message}` : error.message;
      } else if (error instanceof AdapterRejection) {
        status = "failed";
        reason = `${error.message.replace(/\.$/, "")}. If the backend cannot do this, list "${check.id}" under unsupported; otherwise this call must succeed.`;
      } else {
        status = "failed";
        reason = `The check itself could not finish: ${messageOf(error)}`;
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
    const result: CheckResult = { id: check.id, title: check.title, status, reason, durationMs: Date.now() - started };
    results.push(result);
    options.onResult?.(result);
  }
  return summarise(name, options.subject ?? name, results);
}

const MARK: Record<CheckStatus, string> = { passed: "ok  ", failed: "FAIL", skipped: "skip" };

/** The report as text, one check a line, failures and skips with their reason. `verbose` gives every reason. */
export function formatReport(report: ConformanceReport, options: { verbose?: boolean } = {}): string {
  const lines = [`${report.interface} conformance: ${report.subject}`, `${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped`];
  for (const result of report.results) {
    lines.push(`  ${MARK[result.status]} ${result.id}  ${result.title}`);
    if (result.status !== "passed" || options.verbose) lines.push(`         ${result.reason}`);
  }
  return lines.join("\n");
}

/** Throws when a report has a failure, with every failure's reason in the message. For any test runner. */
export function assertConformance(report: ConformanceReport): void {
  if (report.ok) return;
  const failures = report.results.filter((r) => r.status === "failed");
  throw new Error(`${report.interface} conformance: ${report.subject}: ${failures.length} of ${report.results.length} checks failed.\n${failures.map((r) => `  ${r.id}  ${r.title}\n    ${r.reason}`).join("\n")}`);
}

/**
 * What a runner hands a test's body, as far as the suite uses it: a way to mark the test skipped. Both Vitest's
 * and `node:test`'s contexts have it.
 */
export interface TestContextLike {
  skip(reason?: string): unknown;
}

/**
 * A test's body as both runners take it. It returns nothing: `node:test` types a body as returning
 * `void | Promise<void>`, so one typed to return `unknown` is refused there under strict TypeScript.
 */
export type TestBodyLike = (context: TestContextLike) => void | Promise<void>;

/** The functions of Vitest a caller hands over: `import { beforeAll, describe, it } from "vitest"`. */
export interface VitestLike {
  describe(name: string, body: () => void): unknown;
  it(name: string, body: TestBodyLike): unknown;
  beforeAll(body: () => Promise<void>, timeout?: number): unknown;
}

/** The functions of `node:test` a caller hands over: `import { before, describe, it } from "node:test"`. */
export interface NodeTestLike {
  describe(name: string, body: () => void): unknown;
  it(name: string, body: TestBodyLike): unknown;
  before(body: () => Promise<void>, options?: { timeout?: number }): unknown;
}

export interface ConformanceTestsOptions {
  /** The most the whole suite may take, in milliseconds. Default 120,000. */
  timeoutMs?: number;
}

function define(describe: VitestLike["describe"], it: (name: string, body: (context: Partial<TestContextLike> | undefined) => void) => unknown, once: (run: () => Promise<void>) => void, name: string, checks: readonly CheckInfo[], run: () => Promise<ConformanceReport>): void {
  describe(name, () => {
    let report: ConformanceReport | undefined;
    let broke: unknown;
    once(async () => {
      try {
        report = await run();
      } catch (error) {
        broke = error;
      }
    });
    for (const check of checks) {
      // A runner that hands a body no context (or one with no `skip`) still gets its failures.
      it(`${check.id}: ${check.title}`, (context: Partial<TestContextLike> | undefined) => {
        if (broke !== undefined) throw broke;
        const result = report?.results.find((r) => r.id === check.id);
        // Not in the report: left out by `only`.
        if (!result) return void context?.skip?.("Not run.");
        if (result.status === "skipped") return void context?.skip?.(result.reason);
        if (result.status === "failed") throw new Error(result.reason);
      });
    }
  });
}

/**
 * One Vitest test per check, with the suite run once before them. Vitest is
 * not imported here: hand its functions in.
 *
 *   import { beforeAll, describe, it } from "vitest";
 *   vitestConformance({ beforeAll, describe, it }, "my adapter", dataSourceChecks, () => checkDataSource(mine, { sourceId: "shop" }));
 */
export function vitestConformance(vitest: VitestLike, name: string, checks: readonly CheckInfo[], run: () => Promise<ConformanceReport>, options: ConformanceTestsOptions = {}): void {
  define(vitest.describe, vitest.it, (body) => vitest.beforeAll(body, options.timeoutMs ?? 120_000), name, checks, run);
}

/**
 * One `node:test` test per check, with the suite run once before them.
 *
 *   import { before, describe, it } from "node:test";
 *   nodeTestConformance({ before, describe, it }, "my adapter", dataSourceChecks, () => checkDataSource(mine, { sourceId: "shop" }));
 */
export function nodeTestConformance(nodeTest: NodeTestLike, name: string, checks: readonly CheckInfo[], run: () => Promise<ConformanceReport>, options: ConformanceTestsOptions = {}): void {
  define(nodeTest.describe, nodeTest.it, (body) => nodeTest.before(body, { timeout: options.timeoutMs ?? 120_000 }), name, checks, run);
}
