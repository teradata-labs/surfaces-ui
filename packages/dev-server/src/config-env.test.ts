import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { configFromEnv, findConfig, findProgram } from "./config.js";

// A folder holding stand-ins for the programs that start MCP servers, put on PATH so they are found.
const bin = fs.mkdtempSync(path.join(os.tmpdir(), "sf-bin-"));
for (const name of ["uvx", "npx"]) fs.writeFileSync(path.join(bin, name), "");
const uvx = path.join(bin, "uvx");
const npx = path.join(bin, "npx");

describe("configFromEnv", () => {
  it("is nothing when nothing is set, so the sample data is served", () => {
    expect(configFromEnv({})).toBeUndefined();
  });

  it("makes one source from a command, handing the connection string over by name and never keeping it in the config", () => {
    const env: Record<string, string | undefined> = { PATH: bin, SURFACES_SOURCE_DIALECT: "Teradata", SURFACES_SOURCE_SERVER: "uvx teradata-mcp-server --profile 'data scientist'", SURFACES_SOURCE_SECRET: "teradata://u:p@host/db", SURFACES_SOURCE_NAME: "Warehouse" };
    const config = configFromEnv(env)!;
    expect(config.sources).toEqual([{ id: "data", displayName: "Warehouse", engine: "mcp", dialect: "teradata", database: undefined, server: { command: uvx, args: ["teradata-mcp-server", "--profile", "data scientist"], env: ["DATABASE_URI"] } }]);
    expect(env.DATABASE_URI).toBe("teradata://u:p@host/db");
    expect(JSON.stringify(config)).not.toContain("u:p@host");
    const named: Record<string, string | undefined> = { PATH: bin, SURFACES_SOURCE_DIALECT: "mysql", SURFACES_SOURCE_SERVER: "npx -y some-mysql-server", SURFACES_SOURCE_SECRET: "pw", SURFACES_SOURCE_SECRET_NAME: "MYSQL_PASS" };
    expect(configFromEnv(named)!.sources![0]).toMatchObject({ server: { env: ["MYSQL_PASS"] } });
    expect(named.MYSQL_PASS).toBe("pw");
  });

  it("makes one source from an address, with the token kept out of the config", () => {
    const config = configFromEnv({ SURFACES_SOURCE_DIALECT: "postgres", SURFACES_SOURCE_SERVER: "https://data.example.com/mcp", SURFACES_SOURCE_SECRET: "tok" })!;
    expect(config.sources![0]).toMatchObject({ engine: "mcp", dialect: "postgres", server: { url: "https://data.example.com/mcp", secret: "SURFACES_SOURCE_SECRET" } });
    expect(JSON.stringify(config)).not.toContain("tok\"");
  });

  it("reads a setting left unfilled as not set, whatever a settings screen leaves in it", () => {
    for (const blank of ["", "  ", "sample data", "None", "${user_config.data_dialect}"]) {
      expect(configFromEnv({ SURFACES_SOURCE_DIALECT: blank, SURFACES_SOURCE_SERVER: blank, SURFACES_SOURCE_SECRET: blank })).toBeUndefined();
    }
    const env: Record<string, string | undefined> = { PATH: bin, SURFACES_SOURCE_DIALECT: "duckdb", SURFACES_SOURCE_SERVER: "uvx mcp-server-motherduck", SURFACES_SOURCE_SECRET: "${user_config.data_secret}", SURFACES_SOURCE_SECRET_NAME: "" };
    expect(configFromEnv(env)!.sources![0]).toMatchObject({ server: { env: ["DATABASE_URI"] } });
    expect(env.DATABASE_URI).toBeUndefined();
  });

  it("finds a config in the working directory first, then in the person's own folder", () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), "sf-project-"));
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sf-home-"));
    expect(findConfig(project, { SURFACES_HOME: home })).toBeUndefined();
    fs.writeFileSync(path.join(home, "surfaces.config.mjs"), "export default { seeds: true };");
    expect(findConfig(project, { SURFACES_HOME: home })).toBe(path.join(home, "surfaces.config.mjs"));
    fs.writeFileSync(path.join(project, "surfaces.config.ts"), "export default { seeds: true };");
    expect(findConfig(project, { SURFACES_HOME: home })).toBe(path.join(project, "surfaces.config.ts"));
  });

  it("says what is missing or wrong", () => {
    expect(() => configFromEnv({ SURFACES_SOURCE_DIALECT: "postgres" })).toThrow(/needs its database.s MCP server/);
    expect(() => configFromEnv({ SURFACES_SOURCE_SERVER: "uvx x" })).toThrow(/could not be told from the server's command/);
    expect(() => configFromEnv({ SURFACES_SOURCE_DIALECT: "sybase", SURFACES_SOURCE_SERVER: "uvx x" })).toThrow(/must be teradata, postgres, mysql or duckdb, not "sybase"/);
    expect(() => configFromEnv({ SURFACES_SOURCE_DIALECT: "teradata" })).toThrow(/needs its database's MCP server/);
  });

  it("tells the database type from the server's command or the connection string, and reads a typed one loosely", () => {
    const type = (env: Record<string, string | undefined>) => (configFromEnv({ PATH: bin, ...env })!.sources![0] as { dialect?: string }).dialect;
    expect(type({ SURFACES_SOURCE_SERVER: "uvx teradata-mcp-server" })).toBe("teradata");
    expect(type({ SURFACES_SOURCE_SERVER: "npx -y @modelcontextprotocol/server-postgres" })).toBe("postgres");
    expect(type({ SURFACES_SOURCE_SERVER: "uvx mcp-server-motherduck --db-path x" })).toBe("duckdb");
    // A command that names no database: the scheme of the connection string does, and nothing after it is read.
    expect(type({ SURFACES_SOURCE_SERVER: "uvx my-company-server", SURFACES_SOURCE_SECRET: "mysql://u:p@host/db" })).toBe("mysql");
    expect(type({ SURFACES_SOURCE_DIALECT: "sample data", SURFACES_SOURCE_SERVER: "uvx teradata-mcp-server" })).toBe("teradata");
    // Typed by hand on a settings screen with no list to pick from.
    expect(type({ SURFACES_SOURCE_DIALECT: " PostgreSQL ", SURFACES_SOURCE_SERVER: "uvx x" })).toBe("postgres");
    expect(type({ SURFACES_SOURCE_DIALECT: "Teradata Vantage", SURFACES_SOURCE_SERVER: "uvx x" })).toBe("teradata");
    expect(type({ SURFACES_SOURCE_DIALECT: "MariaDB", SURFACES_SOURCE_SERVER: "uvx x" })).toBe("mysql");
    // What is typed wins over what the command suggests.
    expect(type({ SURFACES_SOURCE_DIALECT: "postgres", SURFACES_SOURCE_SERVER: "uvx teradata-mcp-server" })).toBe("postgres");
    expect(() => configFromEnv({ PATH: bin, SURFACES_SOURCE_DIALECT: "postgres", SURFACES_SOURCE_SERVER: "uvx x", SURFACES_SOURCE_SECRET_NAME: "A B" })).toThrow(/plain environment variable name/);
  });

  it("finds the program that starts the server where a desktop app's PATH does not reach, and says how to install one that is missing", () => {
    // Not on PATH, but in the person's own folder of programs.
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "sf-home-"));
    fs.mkdirSync(path.join(home, ".local", "bin"), { recursive: true });
    fs.writeFileSync(path.join(home, ".local", "bin", "sf-test-launcher"), "");
    expect(findProgram("sf-test-launcher", { PATH: "/nowhere", HOME: home })).toBe(path.join(home, ".local", "bin", "sf-test-launcher"));
    expect(findProgram(npx, {})).toBe(npx);
    expect(findProgram("/nowhere/uvx", {})).toBeUndefined();
    // The folders searched go on the PATH the server's own children get.
    const env: Record<string, string | undefined> = { PATH: bin, HOME: home, SURFACES_SOURCE_DIALECT: "teradata", SURFACES_SOURCE_SERVER: "uvx teradata-mcp-server" };
    configFromEnv(env);
    expect(env.PATH!.split(path.delimiter)).toEqual(expect.arrayContaining([bin, path.join(home, ".local", "bin")]));
    expect(() => configFromEnv({ PATH: "/nowhere", HOME: "/nowhere", SURFACES_SOURCE_DIALECT: "postgres", SURFACES_SOURCE_SERVER: "sf-no-such-program --x" })).toThrow(/sf-no-such-program, was not found/);
  });
});
