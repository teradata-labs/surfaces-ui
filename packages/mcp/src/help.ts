// What `surfaces-mcp` is asked to do, worked out from its arguments before anything is started, and the help it prints.
// Nothing here imports the server, so asking for help opens no database.

export type CliCommand =
  /** No command: run the MCP server over stdio. */
  | { kind: "serve" }
  | { kind: "install" }
  | { kind: "setup" }
  | { kind: "help" }
  | { kind: "version" }
  /** A first argument that is no command and no option of the server: help on stderr, exit code 2. */
  | { kind: "unknown"; argument: string };

/** The options that take the next argument as their value, by command. `--sample` takes none. */
const SERVE_OPTIONS = ["--config"];

/**
 * The first argument decides: `install`, `setup`, or none (or `--config`) for the server. `--help` and `--version`
 * anywhere win, so `surfaces-mcp setup --help` explains and sets nothing up.
 */
export function cliCommand(args: readonly string[]): CliCommand {
  if (args.includes("--help") || args.includes("-h")) return { kind: "help" };
  if (args.includes("--version") || args.includes("-v")) return { kind: "version" };
  const first = args[0];
  if (first === undefined || SERVE_OPTIONS.includes(first)) return { kind: "serve" };
  if (first === "install" || first === "setup") return { kind: first };
  return { kind: "unknown", argument: first };
}

export interface HelpNames {
  /** The config file names the server looks for, the first being the one to create. */
  configFiles: readonly string[];
  /** The Claude desktop app's config file on this system. */
  desktopConfig: string;
  /** The database types `setup --dialect` takes. */
  dialects: readonly string[];
}

export function helpText(version: string, names: HelpNames): string {
  return `surfaces-mcp ${version}: the Surfaces UI MCP server, and two commands that set it up.

Usage
  surfaces-mcp [--config <file>]    Run the MCP server over stdio. This is what an MCP host starts.
  surfaces-mcp install [options]    Add the server to a project's .mcp.json.
  surfaces-mcp setup [options]      Add the server to the Claude desktop app's config, over a database
                                    already set up there or the sample data. Asks what it is not told.
  surfaces-mcp --help, -h           Print this and exit.
  surfaces-mcp --version, -v        Print the version and exit.

Server
  --config <file>     The config file. Default: the first of ${names.configFiles.join(", ")}
                      in the working directory, else in ~/.surfaces. With none, the data source named
                      in the SURFACES_SOURCE_* variables, else the built-in sample data.
  Secrets are read from a .env.local beside the config; the shell's own values win.

install
  --dir <folder>      The project whose .mcp.json is written. Default: the working directory.
  --config <file>     The config file the entry names. Default: the one found in --dir.
  --name <name>       The entry's name in .mcp.json. Default: surfaces.

setup
  --file <file>       The desktop app's config. Default: ${names.desktopConfig}
  --use <name>        The server in that file whose database to use, without asking.
  --dialect <type>    The database type, without asking: ${names.dialects.join(", ")}.
  --sample            The sample data only, with no database.
`;
}
