import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cliCommand, helpText } from "./help.js";

describe("cliCommand", () => {
  it("runs the server with no arguments, or with a config", () => {
    expect(cliCommand([])).toEqual({ kind: "serve" });
    expect(cliCommand(["--config", "surfaces.config.ts"])).toEqual({ kind: "serve" });
  });

  it("knows its two commands", () => {
    expect(cliCommand(["install", "--dir", "."])).toEqual({ kind: "install" });
    expect(cliCommand(["setup", "--sample"])).toEqual({ kind: "setup" });
  });

  it("gives help or the version wherever it is asked, before any command", () => {
    for (const args of [["--help"], ["-h"], ["setup", "--help"], ["install", "-h"], ["--config", "x", "--help"]]) expect(cliCommand(args)).toEqual({ kind: "help" });
    for (const args of [["--version"], ["-v"]]) expect(cliCommand(args)).toEqual({ kind: "version" });
  });

  it("does not start the server for a word or an option it does not know", () => {
    expect(cliCommand(["serve"])).toEqual({ kind: "unknown", argument: "serve" });
    expect(cliCommand(["--halp"])).toEqual({ kind: "unknown", argument: "--halp" });
  });
});

describe("helpText", () => {
  const text = helpText("1.2.3", { configFiles: ["surfaces.config.ts", "surfaces.config.json"], desktopConfig: "/somewhere/claude_desktop_config.json", dialects: ["teradata", "postgres"] });

  it("names every command and every option the CLI reads", () => {
    // The options cli.ts reads: `flag("--x")` and `args.includes("--x")`. One added there and not here fails this test.
    const source = fs.readFileSync(path.join(import.meta.dirname, "cli.ts"), "utf8");
    const read = [...source.matchAll(/(?:flag|args\.includes)\("(--[a-z-]+)"\)/g)].map((match) => match[1]!);
    expect([...new Set(read)].sort()).toEqual(["--config", "--dialect", "--dir", "--file", "--name", "--sample", "--use"]);
    for (const option of read) expect(text).toContain(option);
    for (const word of ["install", "setup", "--help", "-h", "--version", "-v", "1.2.3", "/somewhere/claude_desktop_config.json", "teradata, postgres"]) expect(text).toContain(word);
  });
});

// The built file, when there is one (after `pnpm build`): asking for help must end at once, with nothing started.
const built = path.join(import.meta.dirname, "..", "dist", "cli.js");
describe.skipIf(!fs.existsSync(built))("the built surfaces-mcp", () => {
  const version = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8")) as { version: string }).version;

  it("prints help to stdout and exits 0", () => {
    for (const flag of ["--help", "-h"]) {
      const out = execFileSync(process.execPath, [built, flag], { encoding: "utf8", timeout: 20_000 });
      expect(out).toContain("surfaces-mcp install [options]");
      expect(out).not.toContain("Surfaces MCP server ready");
    }
  });

  it("prints the version", () => {
    expect(execFileSync(process.execPath, [built, "--version"], { encoding: "utf8", timeout: 20_000 }).trim()).toBe(version);
  });

  it("prints help to stderr and exits 2 for a command it does not know", () => {
    const result = spawnSync(process.execPath, [built, "serve"], { encoding: "utf8", timeout: 20_000 });
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain('"serve" is not a command');
    expect(result.stderr).toContain("surfaces-mcp install [options]");
  });
});
