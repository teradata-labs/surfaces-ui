import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The database types a source reached through its own MCP server can be. */
export const DIALECTS = ["teradata", "postgres", "mysql", "duckdb"] as const;
export type SetupDialect = (typeof DIALECTS)[number];

/** One entry of a desktop app's list of local MCP servers. */
export interface DesktopServer {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
}

interface DesktopConfig {
  mcpServers?: Record<string, DesktopServer>;
  [key: string]: unknown;
}

/** A local MCP server found in the desktop config that looks like a database's. */
export interface DatabaseServer {
  /** Its name in the config (`teradata-community`). */
  name: string;
  /** The database type its name and command point to, when they point to one. */
  dialect?: SetupDialect;
  command: string;
  args: string[];
  /** The environment variable that holds its connection string, when one can be told. Never the value. */
  secretName?: string;
  /** Its other environment variables, by name. Surfaces hands a database's server one value, so these are not carried over. */
  otherNames: string[];
}

/** Where the Claude desktop app keeps its list of local MCP servers. */
export function desktopConfigFile(platform: NodeJS.Platform = process.platform, env: Record<string, string | undefined> = process.env, home: string = os.homedir()): string {
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json");
  if (platform === "win32") return path.join(env.APPDATA ?? path.join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json");
  return path.join(env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "Claude", "claude_desktop_config.json");
}

/** Reads the desktop config, or an empty one when the file is not there yet. */
export function readDesktopConfig(file: string): DesktopConfig {
  if (!fs.existsSync(file)) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    throw new Error(`${file} is not valid JSON, so it was left as it is. Fix it (a missing comma or bracket is the usual cause), then run setup again.`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`${file} must hold a JSON object. It was left as it is.`);
  return parsed as DesktopConfig;
}

const HINTS: [SetupDialect, RegExp][] = [
  ["teradata", /teradata|vantage/i],
  ["postgres", /postgres|\bpg\b|supabase|neon/i],
  ["mysql", /mysql|mariadb/i],
  ["duckdb", /duckdb|motherduck/i],
];

/** The variable a server reads its connection string from: `DATABASE_URI`, else the only one that is named like one, else the only one there is. */
function secretNameOf(env: Record<string, string>): string | undefined {
  const names = Object.keys(env);
  if (names.includes("DATABASE_URI")) return "DATABASE_URI";
  const likely = names.filter((name) => /URI|URL|DSN|CONNECTION/i.test(name));
  if (likely.length === 1) return likely[0];
  return names.length === 1 ? names[0] : undefined;
}

/**
 * The local servers in a desktop config that a Surfaces source could be made
 * from: every one started by a command, except the Surfaces server itself.
 * Those that look like a database's (by name, command or arguments) come
 * first and carry the type they look like.
 */
export function databaseServers(config: DesktopConfig, own = "surfaces"): DatabaseServer[] {
  const found: DatabaseServer[] = [];
  for (const [name, server] of Object.entries(config.mcpServers ?? {})) {
    if (name === own || !server || typeof server.command !== "string" || server.command === "") continue;
    const args = Array.isArray(server.args) ? server.args.map(String) : [];
    if (args.some((arg) => arg.startsWith("@surfaces-ui/mcp"))) continue;
    const text = [name, server.command, ...args].join(" ");
    const dialect = HINTS.find(([, pattern]) => pattern.test(text))?.[0];
    const env = server.env && typeof server.env === "object" ? server.env : {};
    const secretName = secretNameOf(env);
    found.push({ name, dialect, command: server.command, args, secretName, otherNames: Object.keys(env).filter((key) => key !== secretName) });
  }
  return found.sort((a, b) => Number(b.dialect !== undefined) - Number(a.dialect !== undefined));
}

/** A command and its arguments as the one line `SURFACES_SOURCE_SERVER` takes, quoting what holds a space. */
export function commandLine(command: string, args: string[]): string {
  return [command, ...args].map((word) => (/\s/.test(word) ? `"${word}"` : word)).join(" ");
}

export interface SurfacesEntryOptions {
  /** The exact version of `@surfaces-ui/mcp` to start. */
  version: string;
  dialect: SetupDialect;
  /** The command that starts the database's MCP server, its program by full path where that is known. */
  command: string;
  args: string[];
  /** The connection string. Left out, the database's server is started without one. */
  secret?: string;
  /** The variable the database's server reads it from. */
  secretName?: string;
  /** How to start `npx`; its full path where a desktop app would not find it. */
  npx?: string;
}

/** The entry that starts the Surfaces server over one database. */
export function surfacesEntry(options: SurfacesEntryOptions): DesktopServer {
  const env: Record<string, string> = { SURFACES_SOURCE_DIALECT: options.dialect, SURFACES_SOURCE_SERVER: commandLine(options.command, options.args) };
  if (options.secret !== undefined && options.secret !== "") env.SURFACES_SOURCE_SECRET = options.secret;
  if (options.secretName && options.secretName !== "DATABASE_URI") env.SURFACES_SOURCE_SECRET_NAME = options.secretName;
  return { command: options.npx ?? "npx", args: ["-y", `@surfaces-ui/mcp@${options.version}`], env };
}

/** The entry that starts the Surfaces server on its sample data. */
export function sampleEntry(version: string, npx = "npx"): DesktopServer {
  return { command: npx, args: ["-y", `@surfaces-ui/mcp@${version}`] };
}

/**
 * Writes the Surfaces entry into the desktop config, keeping every other
 * server and setting as it was. The file is written beside itself and moved
 * into place, so a crash cannot leave half a file, and it is kept readable
 * by its owner only, since it can hold a connection string.
 */
export function writeSurfacesEntry(file: string, entry: DesktopServer, name = "surfaces"): { replaced: boolean } {
  const config = readDesktopConfig(file);
  const servers = config.mcpServers ?? {};
  const replaced = Object.hasOwn(servers, name);
  const next = { ...config, mcpServers: { ...servers, [name]: entry } };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const draft = `${file}.surfaces-setup`;
  fs.writeFileSync(draft, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(draft, file);
  return { replaced };
}

/** What `runSetup` needs from the terminal, so it can be run in a test. */
export interface SetupTerminal {
  say(text: string): void;
  ask(question: string): Promise<string>;
  /** Asks without showing what is typed. */
  askHidden(question: string): Promise<string>;
}

export interface SetupOptions {
  /** The desktop config file. */
  file: string;
  /** The version of `@surfaces-ui/mcp` the entry starts. */
  version: string;
  terminal: SetupTerminal;
  /** Finds a program's full path, for a desktop app that starts servers without a shell's PATH. */
  findProgram(command: string): string | undefined;
  /** Use this server from the config, without asking. */
  use?: string;
  /** The database type, where it cannot be told or is to be overridden. */
  dialect?: string;
  /** Set up the sample data only. */
  sample?: boolean;
}

const asDialect = (text: string | undefined): SetupDialect | undefined => DIALECTS.find((dialect) => dialect === text?.trim().toLowerCase());

/**
 * Sets the Claude desktop app up to start the Surfaces server over a
 * database, by copying the command and the sign-in of a database server the
 * person already has in that app's config, or by asking for them. The sign-in
 * goes from the file to the same file (or from the keyboard, unshown, to the
 * file); it is never printed. Returns what it wrote, with no value in it.
 */
export async function runSetup(options: SetupOptions): Promise<{ wrote: "sample" | "database" | "nothing"; from?: string; dialect?: SetupDialect }> {
  const { file, version, terminal } = options;
  const { say, ask } = terminal;
  const config = readDesktopConfig(file);
  const done = (replaced: boolean) => {
    say(`${replaced ? "Updated" : "Added"} the Surfaces server in ${file}.`);
    say("Next: quit the Claude app fully and open it again, then start a new chat.");
  };
  if (options.sample) {
    done(writeSurfacesEntry(file, sampleEntry(version)).replaced);
    say('Then ask: "Use the surfaces tools to show a chart of the sample retail data."');
    return { wrote: "sample" };
  }

  const servers = databaseServers(config);
  let chosen: DatabaseServer | undefined;
  let manual = false;
  if (options.use) {
    chosen = servers.find((server) => server.name === options.use);
    if (!chosen) throw new Error(`There is no server named "${options.use}" in ${file}.${servers.length > 0 ? ` It has: ${servers.map((server) => server.name).join(", ")}.` : ""}`);
  } else if (servers.length === 0) {
    say(`No database server was found in ${file}, so its details are asked for here.`);
    manual = true;
  } else {
    say("Servers already set up in the Claude app:");
    servers.forEach((server, index) => say(`  ${index + 1}. ${server.name}${server.dialect ? ` (${server.dialect})` : ""}`));
    say(`  ${servers.length + 1}. A database that is not in this list`);
    say(`  ${servers.length + 2}. No database: the sample data only`);
    const suggested = servers[0]!.dialect ? "1" : "";
    const answer = (await ask(`Which one should Surfaces show data from?${suggested ? " [1]" : ""} `)).trim() || suggested;
    const picked = Number(answer);
    if (!Number.isInteger(picked) || picked < 1 || picked > servers.length + 2) {
      say("Nothing was changed.");
      return { wrote: "nothing" };
    }
    if (picked === servers.length + 2) {
      done(writeSurfacesEntry(file, sampleEntry(version)).replaced);
      return { wrote: "sample" };
    }
    if (picked === servers.length + 1) manual = true;
    else chosen = servers[picked - 1];
  }

  let dialect = asDialect(options.dialect) ?? chosen?.dialect;
  if (options.dialect && !asDialect(options.dialect)) throw new Error(`The database type must be one of ${DIALECTS.join(", ")}, not "${options.dialect}".`);
  if (!dialect) {
    dialect = asDialect(await ask(`What kind of database is it? (${DIALECTS.join(", ")}) `));
    if (!dialect) {
      say(`Surfaces works with ${DIALECTS.join(", ")}. Nothing was changed.`);
      return { wrote: "nothing" };
    }
  }

  let command: string;
  let args: string[];
  let secret: string | undefined;
  let secretName: string | undefined;
  if (chosen) {
    ({ command, args, secretName } = chosen);
    secret = secretName ? config.mcpServers?.[chosen.name]?.env?.[secretName] : undefined;
    if (secret !== undefined) say(`The sign-in ${chosen.name} uses (${secretName}) was copied inside that file. It was not shown and went nowhere else.`);
    else if (chosen.otherNames.length > 0) say(`${chosen.name} signs in with several settings (${chosen.otherNames.join(", ")}). Surfaces hands a database's server one connection string, so none was copied; inline views may not be able to sign in.`);
    if (secret !== undefined && chosen.otherNames.length > 0) say(`Its other settings (${chosen.otherNames.join(", ")}) were not copied: Surfaces hands a database's server only its connection string.`);
  } else if (manual) {
    const line = (await ask("The command that starts that database's MCP server (for example: uvx teradata-mcp-server): ")).trim();
    const parts = [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((match) => match[1] ?? match[2] ?? match[3]!);
    if (parts.length === 0) {
      say("Nothing was changed.");
      return { wrote: "nothing" };
    }
    [command, ...args] = parts as [string, ...string[]];
    secretName = (await ask("The name that server reads its connection string from [DATABASE_URI]: ")).trim() || "DATABASE_URI";
    secret = await terminal.askHidden("The connection string (what you type is not shown): ");
  } else return { wrote: "nothing" };

  const found = options.findProgram(command);
  if (!found) say(`The program ${command} was not found on this computer. The entry is written all the same; install ${command}, or inline views will not reach the database.`);
  const entry = surfacesEntry({ version, dialect, command: found ?? command, args, secret, secretName });
  done(writeSurfacesEntry(file, entry).replaced);
  say('Then ask: "Use the surfaces tools to list my tables", and "show <a table> as a grid".');
  say("That file holds the connection string as plain text, as it does for your other servers. Keep it to yourself.");
  return { wrote: "database", from: chosen?.name, dialect };
}
