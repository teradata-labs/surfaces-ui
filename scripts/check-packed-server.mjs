// Packs @surfaces-ui/mcp as it would be published, installs it into an empty folder with npm, and starts its server
// as a host would: it must answer, list its tools, draw a grid over the sample data and hand a view its rows. The
// server is one bundled file (packages/mcp/bundle-cli.mjs), and a package the bundle should have left out, or a
// file a dependency looks for at run time, fails only here, never in the workspace, where everything is installed.
// Run after `pnpm build`. CI runs it in the check job.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const work = fs.mkdtempSync(path.join(os.tmpdir(), "surfaces-packed-"));
const fail = (message) => {
  console.error(`The packed server does not work: ${message}`);
  process.exit(1);
};

execFileSync("pnpm", ["pack", "--pack-destination", work], { cwd: "packages/mcp", stdio: "ignore" });
const tarball = fs.readdirSync(work).find((name) => name.endsWith(".tgz"));
if (!tarball) fail("pnpm pack wrote no file.");
fs.writeFileSync(path.join(work, "package.json"), '{ "name": "packed-server-check", "private": true }\n');
execFileSync("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error", path.join(work, tarball)], { cwd: work, stdio: "inherit" });

const installed = path.join(work, "node_modules");
const count = fs.readdirSync(installed).flatMap((name) => (name.startsWith("@") ? fs.readdirSync(path.join(installed, name)) : name.startsWith(".") ? [] : [name])).length;
const bin = path.join(installed, "@surfaces-ui", "mcp", "dist", "cli.js");
// Started from the empty folder with only the PATH, as a desktop app starts it: nothing of this repository is reachable.
const child = spawn(process.execPath, [bin], { cwd: work, env: { PATH: process.env.PATH, HOME: work } });
let stderr = "";
child.stderr.on("data", (chunk) => (stderr += chunk));
let buffer = "";
let next = 1;
const waiting = new Map();
child.stdout.on("data", (chunk) => {
  buffer += chunk;
  const lines = buffer.split("\n");
  buffer = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  }
});
child.on("exit", (code) => waiting.size > 0 && fail(`it stopped with code ${code}.\n${stderr}`));
const timer = setTimeout(() => fail(`no answer within 90 seconds.\n${stderr}`), 90_000);
const rpc = (method, params) =>
  new Promise((resolve) => {
    const id = next++;
    waiting.set(id, resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
const call = async (name, args) => {
  const { result, error } = await rpc("tools/call", { name, arguments: args });
  if (error || result.isError) fail(`${name} failed: ${JSON.stringify(error ?? result.content)}\n${stderr}`);
  return result;
};

await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "packed-server-check", version: "0" } });
child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
const tools = (await rpc("tools/list", {})).result.tools.map((tool) => tool.name);
for (const needed of ["show_data_grid", "check_setup", "timing_report", "surfaces_rpc"]) if (!tools.includes(needed)) fail(`the tool ${needed} is missing.`);
await call("show_data_grid", { sql: "SELECT * FROM orders", sourceId: "retail" });
const page = await call("surfaces_rpc", { method: "execute", request: { sourceId: "retail", query: { baseSql: "SELECT * FROM orders", page: { limit: 20 }, sorts: [{ column: "order_id", direction: "SORT_DIRECTION_DESC" }] } } });
if (!(page.structuredContent?.messages?.length > 0)) fail("a view asked for rows and got none.");
clearTimeout(timer);
child.kill();
fs.rmSync(work, { recursive: true, force: true });
console.log(`The packed server works: ${count} packages installed, ${tools.length} tools, a grid over the sample data drew and a page of rows arrived.`);
