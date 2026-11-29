// Packs the desktop extension: `desktop/` with the package's version stamped into its manifest, as surfaces.mcpb.
// Run by `pnpm --filter @surfaces-ui/mcp pack:desktop`; the file is attached to a release, not published to npm.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const out = path.resolve(process.argv[2] ?? path.join(root, "surfaces.mcpb"));

const stage = fs.mkdtempSync(path.join(os.tmpdir(), "surfaces-mcpb-"));
fs.mkdirSync(path.join(stage, "server"));
const manifest = JSON.parse(fs.readFileSync(path.join(here, "manifest.json"), "utf8"));
manifest.version = version;
fs.writeFileSync(path.join(stage, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
fs.copyFileSync(path.join(here, "server", "index.js"), path.join(stage, "server", "index.js"));
fs.copyFileSync(path.join(here, "README.md"), path.join(stage, "README.md"));
fs.copyFileSync(path.resolve(root, "../../plugins/surfaces-analytics/.claude-plugin/icon.png"), path.join(stage, "icon.png"));

const mcpb = (...args) => execFileSync("pnpm", ["exec", "mcpb", ...args], { cwd: root, stdio: "inherit" });
mcpb("validate", path.join(stage, "manifest.json"));
mcpb("pack", stage, out);
fs.rmSync(stage, { recursive: true, force: true });
console.log(`Packed ${out} for @surfaces-ui/mcp@${version}.`);
