#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { CONFIG_FILES, configFromEnv, findConfig, createSurfacesServer, loadConfig, loadEnvFile, openSources, serverOptions } from "@surfaces-ui/dev-server";
import { installMcpServer, readAppHtml } from "./node.js";
import { registerSurfacesApps } from "./server.js";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const at = args.indexOf(name);
  return at === -1 ? undefined : args[at + 1];
};
// stdout carries the MCP protocol, so everything a person should read goes to stderr.
const say = (text: string) => process.stderr.write(`${text}\n`);

try {
  if (args[0] === "install") {
    const dir = flag("--dir") ?? process.cwd();
    const config = flag("--config") ?? CONFIG_FILES.find((f) => fs.existsSync(path.resolve(dir, f)));
    const { file, replaced } = installMcpServer({ dir, config, name: flag("--name") });
    say(`${replaced ? "Updated" : "Added"} the Surfaces server in ${file}.`);
    if (!config) say(`No config found in ${dir}. Create ${CONFIG_FILES[0]} with your data sources before starting the server.`);
  } else {
    // A project's config in the working directory, or a person's own in ~/.surfaces, for a host with no project folder.
    const file = flag("--config") ?? findConfig();
    // Secrets (a warehouse's host and password, a model key) come from the git-ignored .env.local beside the config, as on the dev server.
    const secrets = loadEnvFile(path.dirname(path.resolve(file ?? CONFIG_FILES[0]!)));
    if (secrets.names.length > 0) say(`Read ${secrets.names.join(", ")} from ${secrets.file}.`);
    // With no config file, a source named in the environment (a plugin's settings); with neither, the six sample industry models.
    // Settings that cannot be used (a launcher that is not installed, a database type with no server named) do not stop
    // the server: it starts on the sample data and says what is wrong through `check_setup`, where a person can act on it.
    let fromEnv: ReturnType<typeof configFromEnv>;
    let problem: string | undefined;
    if (!file) {
      try {
        fromEnv = configFromEnv();
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
      }
    }
    const { config, dir } = file ? await loadConfig(file) : { config: fromEnv ?? { seeds: true }, dir: process.cwd() };
    const sources = await openSources(config, dir);
    const backend = await createSurfacesServer(await serverOptions(config, sources, dir));
    const server = new McpServer({ name: "surfaces", version: "0.0.0" });
    registerSurfacesApps(server, { dataSource: backend.dataSource, discovery: backend.discovery, ...(backend.pipelines ? { pipelines: backend.pipelines } : {}), appHtml: readAppHtml });
    const set = (name: string) => {
      const value = process.env[name]?.trim() ?? "";
      return value !== "" && !value.startsWith("${") && !/^(none|sample data)$/i.test(value);
    };
    server.registerTool(
      "check_setup",
      {
        title: "Check the data setup",
        description:
          "Says where this server's data comes from (the person's own database, a config file, or the built-in sample data), whether it can be reached right now, and what to do if not. Call it first when a data tool fails, when someone asks to connect their database, or when only sample data shows and they expected their own. It reads settings and runs one harmless listing; it never shows a password.",
        inputSchema: {},
        annotations: { readOnlyHint: true, destructiveHint: false },
      },
      async () => {
        const lines: string[] = [];
        const own = fromEnv?.sources?.[0];
        if (file) lines.push(`Data comes from the config file ${file}: ${sources.map((s) => s.id).join(", ")}.`);
        else if (own && own.engine === "mcp") lines.push(`Data comes from the person's ${own.dialect} database, set in this plugin's settings, through ${"url" in own.server ? "a remote MCP server" : `the MCP server started by ${path.basename(own.server.command)}`}.`);
        else lines.push("Data is the built-in sample data (retail, healthcare, fraud, telco, transportation, manufacturing). No database is set up.");
        if (problem) lines.push(`The settings could not be used, so the sample data is shown instead: ${problem}`);
        if (!file) {
          lines.push(
            `Settings filled in: database type ${set("SURFACES_SOURCE_DIALECT") ? "yes" : "no"}, host ${set("SURFACES_SOURCE_HOST") ? "yes" : "no"}, user name ${set("SURFACES_SOURCE_USER") ? "yes" : "no"}, password ${set("SURFACES_SOURCE_PASSWORD") ? "yes" : "no"}, whole connection string ${set("SURFACES_SOURCE_SECRET") ? "yes" : "no"}, server command ${set("SURFACES_SOURCE_SERVER") ? "yes" : "no (the default for the database type)"}.`,
          );
        }
        if (own) {
          try {
            const { schemas } = await backend.dataSource.listSchemas({ sourceId: own.id, catalog: "" });
            lines.push(`It works: the database answered, and ${schemas.length} ${schemas.length === 1 ? "database is" : "databases are"} visible${schemas.length > 0 ? ` (${schemas.slice(0, 8).map((x) => x.name).join(", ")}${schemas.length > 8 ? ", and more" : ""})` : ""}.`);
          } catch (error) {
            // The service puts its error code in brackets in front; a person needs the words.
            lines.push(`It does not work yet: ${(error instanceof Error ? error.message : String(error)).replace(/^\[\w+\]\s*/, "")}`);
            lines.push(
              "What to check, in this order: (1) the host, user name and password in the plugin's settings, typed there and never into this conversation; (2) that this computer can reach the database's host, which often needs a VPN; (3) that the first start has had a minute, since the database's MCP server is downloaded the first time it runs. After changing a setting, start a new session.",
            );
          }
        } else if (!file && !problem) {
          lines.push(
            "To use their own Teradata database: in the plugin's settings choose Database type teradata, and enter the host, user name and password. Nothing else is needed. Then start a new session. For Postgres, MySQL or DuckDB the plugin's README gives the one extra setting each needs.",
          );
        }
        return { content: [{ type: "text" as const, text: lines.join("\n") }] };
      },
    );
    await server.connect(new StdioServerTransport());
    say(`Surfaces MCP server ready (${sources.map((s) => s.id).join(", ")}${file ? "" : fromEnv ? "; from this plugin's settings" : problem ? "; sample data, because the settings could not be used" : "; sample data, no config found"}).`);
    if (problem) say(problem);
    const stop = () => void backend.close().then(() => process.exit(0));
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  }
} catch (error) {
  say(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
