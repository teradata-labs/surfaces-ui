// Starts the Surfaces MCP server for the Claude desktop app, at the version this bundle was packed for.
// The app runs this file with its own Node; the server itself comes from the npm registry through npx,
// which a desktop app often cannot find by name, so it is looked for where Node is usually installed.
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { version } = require("../manifest.json");
const windows = process.platform === "win32";
const home = os.homedir();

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
  ...(process.env.PATH || "").split(path.delimiter).filter(Boolean),
  ...(windows
    ? [path.join(process.env.ProgramFiles || "C:\\Program Files", "nodejs"), path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "npm"), ...managed(path.join(process.env.APPDATA || "", "nvm"), "")]
    : ["/opt/homebrew/bin", "/usr/local/bin", path.join(home, ".local", "bin"), path.join(home, ".volta", "bin"), ...managed(path.join(home, ".nvm", "versions", "node"), "bin"), ...managed(path.join(home, ".local", "share", "fnm", "node-versions"), path.join("installation", "bin"))]),
];
const names = windows ? ["npx.cmd", "npx.exe"] : ["npx"];
let npx;
for (const folder of folders) {
  const hit = names.map((name) => path.join(folder, name)).find((file) => fs.existsSync(file));
  if (hit) {
    npx = hit;
    break;
  }
}
if (!npx) {
  process.stderr.write("Surfaces UI needs Node.js 22 or later, and it was not found on this computer. Install it from https://nodejs.org, then turn this extension off and on again.\n");
  process.exit(1);
}

// npx starts Node, and the database's own server starts its own program, so the folders looked in go on their PATH too.
const env = { ...process.env, PATH: [...new Set([path.dirname(npx), ...folders])].join(path.delimiter) };
const child = windows
  ? spawn(`"${npx}" -y @surfaces-ui/mcp@${version}`, { stdio: "inherit", env, shell: true })
  : spawn(npx, ["-y", `@surfaces-ui/mcp@${version}`], { stdio: "inherit", env });
child.on("error", (error) => {
  process.stderr.write(`The Surfaces server could not be started: ${error.message}\n`);
  process.exit(1);
});
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
