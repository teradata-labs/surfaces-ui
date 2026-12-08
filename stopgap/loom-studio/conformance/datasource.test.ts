// Surfaces UI's own DataSource conformance suite, run against Studio's Go engine exactly as a page reaches it:
// connectDataSource({ baseUrl }) from @surfaces-ui/client-connect, over Connect on HTTP/1.1 with fetch.
// The suite is used as published; nothing here changes or leaves out a check.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDataSource } from "@surfaces-ui/client-connect";
import { checkDataSource, conformanceFixtureSql, dataSourceChecks, vitestConformance } from "@surfaces-ui/data/conformance";
import { afterAll, beforeAll, describe, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");

let server: ChildProcess | undefined;
let dir: string | undefined;
let baseUrl: string | undefined;

/** Builds engine-serve, loads the standard fixture into a new database and waits for the address it listens on. */
async function started(): Promise<string> {
  if (baseUrl) return baseUrl;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-conformance-"));
  const binary = path.join(dir, process.platform === "win32" ? "engine-serve.exe" : "engine-serve");
  execFileSync("go", ["build", "-o", binary, "./internal/engine/cmd/engine-serve"], { cwd: repo, stdio: "inherit" });
  const fixture = path.join(dir, "fixture.json");
  // A list, not one string: a name in the fixture holds a semicolon.
  fs.writeFileSync(fixture, JSON.stringify(conformanceFixtureSql("duckdb")));
  const child = spawn(binary, ["-port", "0", "-fixture", fixture], { stdio: ["ignore", "pipe", "inherit"] });
  server = child;
  baseUrl = await new Promise<string>((resolve, reject) => {
    let seen = "";
    child.stdout!.on("data", (chunk: Buffer) => {
      seen += chunk.toString();
      const found = /listening on (http:\/\/\S+)/.exec(seen);
      if (found) resolve(found[1]!);
    });
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`engine-serve stopped before it was listening (exit code ${code}).`)));
  });
  return baseUrl;
}

afterAll(() => {
  server?.kill();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

// One test per check: a rule the engine breaks shows up by name, with what was sent and what came back.
vitestConformance(
  { beforeAll, describe, it },
  "connectDataSource over Studio's Go engine on DuckDB",
  dataSourceChecks,
  async () => {
    const report = await checkDataSource(connectDataSource({ baseUrl: await started() }), { sourceId: "app", subject: "client-connect, Studio engine (Go), DuckDB", dialect: "duckdb" });
    // One line of JSON per report, for whoever wants the table of results.
    if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
    return report;
  },
  // Building the Go program (DuckDB is linked in) can take most of a minute the first time.
  { timeoutMs: 600_000 },
);
