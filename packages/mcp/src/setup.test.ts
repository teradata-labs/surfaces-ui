import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { databaseServers, desktopConfigFile, readDesktopConfig, runSetup, surfacesEntry, type SetupTerminal } from "./setup.js";

const SECRET = "teradata://someone:hunter2@db.example:1025/demo";

function scratch(config?: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "surfaces-setup-"));
  const file = path.join(dir, "claude_desktop_config.json");
  if (config !== undefined) fs.writeFileSync(file, typeof config === "string" ? config : JSON.stringify(config));
  return file;
}

function terminal(answers: string[] = [], hidden: string[] = []): SetupTerminal & { said: string[] } {
  const said: string[] = [];
  return {
    said,
    say: (text) => void said.push(text),
    ask: async (question) => {
      said.push(question);
      return answers.shift() ?? "";
    },
    askHidden: async (question) => {
      said.push(question);
      return hidden.shift() ?? "";
    },
  };
}

const withTeradata = () => ({
  theme: "dark",
  mcpServers: {
    playwright: { command: "npx", args: ["@playwright/mcp"] },
    "teradata-community": { command: "uvx", args: ["teradata-mcp-server"], env: { DATABASE_URI: SECRET } },
  },
});

const find = (command: string) => (command === "uvx" ? "/Users/someone/.local/bin/uvx" : undefined);

describe("the desktop config", () => {
  it("is where each system's Claude app keeps it", () => {
    expect(desktopConfigFile("darwin", {}, "/Users/a")).toBe("/Users/a/Library/Application Support/Claude/claude_desktop_config.json");
    expect(desktopConfigFile("linux", {}, "/home/a")).toBe("/home/a/.config/Claude/claude_desktop_config.json");
    expect(desktopConfigFile("win32", { APPDATA: "C:\\Users\\a\\AppData\\Roaming" }, "C:\\Users\\a")).toContain("Claude");
  });

  it("is left alone when it is not valid JSON", () => {
    const file = scratch("{ not json");
    expect(() => readDesktopConfig(file)).toThrow(/left as it is/);
    expect(fs.readFileSync(file, "utf8")).toBe("{ not json");
  });

  it("lists database servers first, with their type, and never the Surfaces server", () => {
    const servers = databaseServers({ mcpServers: { ...withTeradata().mcpServers, surfaces: { command: "npx", args: ["-y", "@surfaces-ui/mcp@0.5.0"] }, pg: { command: "npx", args: ["postgres-mcp"], env: { PG_URL: "x", OTHER: "y" } } } });
    expect(servers.map((server) => [server.name, server.dialect])).toEqual([["teradata-community", "teradata"], ["pg", "postgres"], ["playwright", undefined]]);
    expect(servers[1]).toMatchObject({ secretName: "PG_URL", otherNames: ["OTHER"] });
  });

  it("names the variable only when it is not the usual one", () => {
    expect(surfacesEntry({ version: "1.2.3", dialect: "teradata", command: "uvx", args: ["teradata-mcp-server"], secret: "s", secretName: "DATABASE_URI" })).toEqual({
      command: "npx",
      args: ["-y", "@surfaces-ui/mcp@1.2.3"],
      env: { SURFACES_SOURCE_DIALECT: "teradata", SURFACES_SOURCE_SERVER: "uvx teradata-mcp-server", SURFACES_SOURCE_SECRET: "s" },
    });
  });
});

describe("setup", () => {
  it("copies a database server the person already has, with its program's full path, and shows no sign-in", async () => {
    const file = scratch(withTeradata());
    const out = terminal([""]);
    const result = await runSetup({ file, version: "9.9.9", terminal: out, findProgram: find });
    expect(result).toEqual({ wrote: "database", from: "teradata-community", dialect: "teradata" });
    const written = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(written.mcpServers.surfaces).toEqual({
      command: "npx",
      args: ["-y", "@surfaces-ui/mcp@9.9.9"],
      env: { SURFACES_SOURCE_DIALECT: "teradata", SURFACES_SOURCE_SERVER: "/Users/someone/.local/bin/uvx teradata-mcp-server", SURFACES_SOURCE_SECRET: SECRET },
    });
    // Everything else is as it was.
    expect(written.theme).toBe("dark");
    expect(written.mcpServers["teradata-community"]).toEqual(withTeradata().mcpServers["teradata-community"]);
    expect(written.mcpServers.playwright).toEqual(withTeradata().mcpServers.playwright);
    expect(out.said.join("\n")).not.toContain("hunter2");
    expect(out.said.join("\n")).toContain("quit the Claude app");
    if (process.platform !== "win32") expect(fs.statSync(file).mode & 0o077).toBe(0);
  });

  it("takes a server by name without asking, and refuses a name that is not there", async () => {
    const file = scratch(withTeradata());
    const out = terminal();
    await runSetup({ file, version: "1.0.0", terminal: out, findProgram: find, use: "teradata-community" });
    expect(out.said.some((line) => line.includes("Which one"))).toBe(false);
    await expect(runSetup({ file, version: "1.0.0", terminal: terminal(), findProgram: find, use: "nope" })).rejects.toThrow(/no server named "nope".*teradata-community/);
  });

  it("asks for the details of a database that is not in the config, the connection string unshown", async () => {
    const file = scratch();
    const out = terminal(["postgres", "npx -y postgres-mcp", ""], ["postgres://u:hunter2@h/db"]);
    const result = await runSetup({ file, version: "1.0.0", terminal: out, findProgram: () => undefined });
    expect(result).toMatchObject({ wrote: "database", dialect: "postgres" });
    const entry = JSON.parse(fs.readFileSync(file, "utf8")).mcpServers.surfaces;
    expect(entry.env).toEqual({ SURFACES_SOURCE_DIALECT: "postgres", SURFACES_SOURCE_SERVER: "npx -y postgres-mcp", SURFACES_SOURCE_SECRET: "postgres://u:hunter2@h/db" });
    expect(out.said.join("\n")).not.toContain("hunter2");
    expect(out.said.join("\n")).toContain("was not found on this computer");
  });

  it("sets up the sample data when asked, and changes nothing on an answer it cannot use", async () => {
    const file = scratch(withTeradata());
    const before = fs.readFileSync(file, "utf8");
    expect(await runSetup({ file, version: "1.0.0", terminal: terminal(["nonsense"]), findProgram: find })).toEqual({ wrote: "nothing" });
    expect(fs.readFileSync(file, "utf8")).toBe(before);
    expect(await runSetup({ file, version: "1.0.0", terminal: terminal(), findProgram: find, sample: true })).toEqual({ wrote: "sample" });
    expect(JSON.parse(fs.readFileSync(file, "utf8")).mcpServers.surfaces).toEqual({ command: "npx", args: ["-y", "@surfaces-ui/mcp@1.0.0"] });
  });

  it("says so when a server signs in with several settings, and names them without their values", async () => {
    const file = scratch({ mcpServers: { td: { command: "uvx", args: ["teradata-mcp-server"], env: { TD_HOST: "db.example", TD_USER: "someone", TD_PASSWORD: "hunter2" } } } });
    const out = terminal(["1"]);
    await runSetup({ file, version: "1.0.0", terminal: out, findProgram: find });
    const text = out.said.join("\n");
    expect(text).toContain("TD_HOST, TD_USER, TD_PASSWORD");
    expect(text).not.toContain("hunter2");
    expect(JSON.parse(fs.readFileSync(file, "utf8")).mcpServers.surfaces.env.SURFACES_SOURCE_SECRET).toBeUndefined();
  });
});
