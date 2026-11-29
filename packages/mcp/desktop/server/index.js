// Starts the Surfaces MCP server for the Claude desktop app, at the version this bundle was packed for.
// The app runs this file with its own built-in Node; the server itself comes from the npm registry through
// npx, which a desktop app often cannot find by name, so it is looked for where Node is usually installed.
"use strict";
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { version } = require("../manifest.json");
const windows = process.platform === "win32";
const home = os.homedir();
const NEEDS = 22;
// Everything said here lands in the app's log for this extension, which is the only place a person can look.
const say = (text) => process.stderr.write(`[surfaces launcher] ${text}\n`);

/** The newest Node a version manager holds, since those are on no fixed path. */
function managed(root, bin) {
  try {
    const versions = fs.readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    return versions.map((name) => path.join(root, name, bin));
  } catch {
    return [];
  }
}

const folders = [
  ...new Set([
    ...(process.env.PATH || "").split(path.delimiter).filter(Boolean),
    ...(windows
      ? [path.join(process.env.ProgramFiles || "C:\\Program Files", "nodejs"), path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "npm"), ...managed(path.join(process.env.APPDATA || "", "nvm"), "")]
      : [
          "/opt/homebrew/bin",
          "/usr/local/bin",
          path.join(home, ".local", "bin"),
          path.join(home, ".volta", "bin"),
          ...managed(path.join(home, ".nvm", "versions", "node"), "bin"),
          ...managed(path.join(home, ".local", "share", "fnm", "node-versions"), path.join("installation", "bin")),
        ]),
  ]),
];

/** The major version of the Node that sits beside an npx, or nothing when it cannot be asked. */
function nodeBeside(folder) {
  try {
    const out = execFileSync(path.join(folder, windows ? "node.exe" : "node"), ["--version"], { encoding: "utf8", timeout: 5000 });
    return Number(out.trim().replace(/^v/, "").split(".")[0]) || undefined;
  } catch {
    return undefined;
  }
}

// Every npx there is, with the Node it would run. A computer often has an old Node in one folder and a new
// one in another, and the first found is not always the one a Terminal uses.
const names = windows ? ["npx.cmd", "npx.exe"] : ["npx"];
const found = [];
for (const folder of folders) {
  const npx = names.map((name) => path.join(folder, name)).find((file) => fs.existsSync(file));
  if (npx) found.push({ npx, folder, node: nodeBeside(folder) });
}
if (found.length === 0) {
  say(`Surfaces UI needs Node.js ${NEEDS} or later, and none was found on this computer. Install it from https://nodejs.org, then turn this extension off and on again.`);
  process.exit(1);
}
// New enough first; one whose version could not be read is tried before one known to be too old.
const pick = found.find((each) => each.node !== undefined && each.node >= NEEDS) ?? found.find((each) => each.node === undefined);
if (!pick) {
  say(`Surfaces UI needs Node.js ${NEEDS} or later. Found only: ${found.map((each) => `Node ${each.node} in ${each.folder}`).join(", ")}. Install a newer one from https://nodejs.org, then turn this extension off and on again.`);
  process.exit(1);
}
say(`Starting @surfaces-ui/mcp@${version} with ${pick.npx}${pick.node ? ` (Node ${pick.node})` : ""}. The first start downloads it and can take a minute.`);

// npx starts Node, and the database's own server starts its own program, so the folders looked in go on their PATH too.
const env = { ...process.env, PATH: [pick.folder, ...folders.filter((folder) => folder !== pick.folder)].join(path.delimiter) };
// The app's messages are passed on by hand, not by sharing this process's own input and output: the app's
// built-in Node does not always give a child something it can share, and the server then hears nothing and stops.
const stdio = ["pipe", "pipe", "pipe"];
const child = windows
  ? spawn(`"${pick.npx}" -y @surfaces-ui/mcp@${version}`, { stdio, env, shell: true })
  : spawn(pick.npx, ["-y", `@surfaces-ui/mcp@${version}`], { stdio, env });
process.stdin.pipe(child.stdin);
child.stdout.pipe(process.stdout);
child.stderr.pipe(process.stderr);
// A pipe closing on either side is the ordinary end of a session, not something to crash on.
for (const stream of [process.stdin, process.stdout, child.stdin, child.stdout, child.stderr]) stream.on("error", () => {});
process.stdin.on("end", () => child.stdin.end());

child.on("error", (error) => {
  say(`The Surfaces server could not be started: ${error.message}`);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  if (code !== 0) say(`The Surfaces server stopped${signal ? ` on ${signal}` : ` with code ${code}`}.`);
  process.exit(code ?? (signal ? 1 : 0));
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
