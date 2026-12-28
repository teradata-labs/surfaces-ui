#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import readline from "node:readline";
import { CONFIG_FILES, configFromEnv, findConfig, findProgram, createSurfacesServer, loadConfig, loadEnvFile, openSources, serverOptions } from "@surfaces-ui/dev-server";
import { cliCommand, helpText } from "./help.js";
import { installMcpServer, readAppHtml } from "./node.js";
import { registerSurfacesApps } from "./server.js";
import { DIALECTS, desktopConfigFile, runSetup } from "./setup.js";
import { createTiming } from "./timing.js";

// The server is one bundled file; with its source map, an error's stack names the file and line it came from.
process.setSourceMapsEnabled(true);

const args = process.argv.slice(2);
// The published server is one bundled file with the sample datasets' files in a folder beside it (bundle-cli.mjs).
// Run from this repository, there is no such folder and they are read from @surfaces-ui/seeds.
const besideMe = path.join(path.dirname(fileURLToPath(import.meta.url)), "seeds-data");
const bundledSeeds = fs.existsSync(besideMe) ? besideMe : undefined;
const flag = (name: string) => {
  const at = args.indexOf(name);
  return at === -1 ? undefined : args[at + 1];
};
// stdout carries the MCP protocol, so everything a person should read goes to stderr.
const say = (text: string) => process.stderr.write(`${text}\n`);

const packageVersion = () => (JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;

// Worked out before anything is opened. With no command the server runs, since that is how a host starts it;
// a word that is no command gets the help and an error, never a server it did not ask for.
const command = cliCommand(args);
if (command.kind === "version") {
  process.stdout.write(`${packageVersion()}\n`);
  process.exit(0);
}
if (command.kind === "help" || command.kind === "unknown") {
  const help = helpText(packageVersion(), { configFiles: CONFIG_FILES, desktopConfig: desktopConfigFile(), dialects: DIALECTS });
  if (command.kind === "help") {
    process.stdout.write(help);
    process.exit(0);
  }
  say(`"${command.argument}" is not a command or an option of surfaces-mcp.\n\n${help}`);
  process.exit(2);
}

try {
  if (command.kind === "install") {
    const dir = flag("--dir") ?? process.cwd();
    const config = flag("--config") ?? CONFIG_FILES.find((f) => fs.existsSync(path.resolve(dir, f)));
    const { file, replaced } = installMcpServer({ dir, config, name: flag("--name") });
    say(`${replaced ? "Updated" : "Added"} the Surfaces server in ${file}.`);
    if (!config) say(`No config found in ${dir}. Create ${CONFIG_FILES[0]} with your data sources before starting the server.`);
  } else if (command.kind === "setup") {
    // Sets the Claude desktop app up to start this server over a database the person already has there.
    const version = packageVersion();
    const lines = readline.createInterface({ input: process.stdin, output: process.stderr, terminal: process.stdin.isTTY === true });
    let hidden = false;
    // What is typed for a connection string is not echoed.
    const output = lines as unknown as { _writeToOutput(text: string): void };
    const write = output._writeToOutput.bind(lines);
    output._writeToOutput = (text) => {
      if (!hidden) write(text);
    };
    const ask = (question: string) => new Promise<string>((resolve) => lines.question(question, resolve));
    try {
      await runSetup({
        file: flag("--file") ?? desktopConfigFile(),
        version,
        findProgram,
        use: flag("--use"),
        dialect: flag("--dialect"),
        sample: args.includes("--sample"),
        terminal: {
          say,
          ask,
          askHidden: async (question) => {
            process.stderr.write(question);
            hidden = true;
            try {
              return await ask("");
            } finally {
              hidden = false;
              process.stderr.write("\n");
            }
          },
        },
      });
    } finally {
      lines.close();
    }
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
    const { config, dir } = file ? await loadConfig(file) : { config: fromEnv ?? { seeds: bundledSeeds ? { dataDir: bundledSeeds } : true }, dir: process.cwd() };
    const sources = await openSources(config, dir);
    const backend = await createSurfacesServer(await serverOptions(config, sources, dir));
    const server = new McpServer({ name: "surfaces", version: "0.0.0" });
    const timing = createTiming();
    registerSurfacesApps(server, { around: timing.around, dataSource: backend.dataSource, discovery: backend.discovery, ...(backend.pipelines ? { pipelines: backend.pipelines } : {}), appHtml: readAppHtml });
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
          lines.push(`Settings filled in: the database's MCP server ${set("SURFACES_SOURCE_SERVER") ? "yes" : "no"}, database URI or token ${set("SURFACES_SOURCE_SECRET") ? "yes" : "no"}, database type ${set("SURFACES_SOURCE_DIALECT") ? "typed in" : "worked out"}.`);
        }
        if (own) {
          try {
            const { schemas } = await backend.dataSource.listSchemas({ sourceId: own.id, catalog: "" });
            lines.push(`It works: the database answered, and ${schemas.length} ${schemas.length === 1 ? "database is" : "databases are"} visible${schemas.length > 0 ? ` (${schemas.slice(0, 8).map((x) => x.name).join(", ")}${schemas.length > 8 ? ", and more" : ""})` : ""}.`);
          } catch (error) {
            // The service puts its error code in brackets in front; a person needs the words.
            lines.push(`It does not work yet: ${(error instanceof Error ? error.message : String(error)).replace(/^\[\w+\]\s*/, "")}`);
            lines.push(
              "What to check, in this order: (1) the connection string in the plugin's settings, typed there and never into this conversation; (2) that this computer can reach the database's host, which often needs a VPN; (3) that the first start has had a minute, since the database's MCP server is downloaded the first time it runs. After changing a setting, start a new session.",
            );
          }
        } else if (!file && !problem) {
          lines.push(
"This server draws inline views from a database it connects to itself, which is the advanced route. For a page over the person's own database with nothing to set up here, use the artifact-pages skill: it reads through a connector they already have. To connect this server all the same, the plugin's reference (docs/surfaces-analytics.md in the Surfaces UI repository) lists the settings.",
          );
        }
        return { content: [{ type: "text" as const, text: lines.join("\n") }] };
      },
    );
    server.registerTool(
      "timing_report",
      {
        title: "How long views took to load",
        description:
          "Says how long the views this server drew took to get their data, and how much of that was the database and how much this server added. Numbers only: no query, table name or value. Call it when someone asks whether Surfaces is slow, or to compare it with querying the database directly.",
        inputSchema: {},
        annotations: { readOnlyHint: true, destructiveHint: false },
      },
      async () => ({ content: [{ type: "text" as const, text: timing.report() }] }),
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
