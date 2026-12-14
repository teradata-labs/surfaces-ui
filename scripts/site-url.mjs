#!/usr/bin/env node
// Where the website is served, set in one place: `url` in site.json. Every link that describes the live site (the
// README, the package READMEs and their package.json `homepage`, the plugin and the MCP desktop manifest, the docs)
// names that address. `node scripts/site-url.mjs` rewrites any other address in `addresses` to it; `--check` fails
// while one is left, as check-release does. CHANGELOGs and release notes are history and are left as written.
//
// Moving the site (to the custom domain https://surfaces-ui.com/ and back): set the domain in the repository's Pages
// settings, change `url` in site.json, then run this and `node scripts/package-readmes.mjs`. The Pages build itself
// follows the Pages setting (`actions/configure-pages` gives the base path and address), not this file.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const site = JSON.parse(fs.readFileSync(path.join(root, "site.json"), "utf8"));
const withSlash = (url) => (url.endsWith("/") ? url : `${url}/`);
const target = withSlash(site.url);
if (!site.addresses.map(withSlash).includes(target)) throw new Error("site.json: `url` must be one of `addresses`");
const others = site.addresses.map(withSlash).filter((a) => a !== target);

const skip = (file) => /(^|\/)CHANGELOG\.md$/.test(file) || file.startsWith("docs/releases/") || file === "site.json" || file === "scripts/site-url.mjs";
const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .filter((f) => f && !skip(f) && /\.(md|json|ya?ml|mjs|ts|tsx|txt|html)$/.test(f));

const check = process.argv.includes("--check");
const stale = [];
for (const file of files) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) continue;
  const text = fs.readFileSync(full, "utf8");
  let next = text;
  for (const other of others) {
    // The address with its trailing slash, then on its own (`"homepage": "https://surfaces-ui.com"`).
    next = next.split(other).join(target).split(other.slice(0, -1)).join(target.slice(0, -1));
  }
  if (next === text) continue;
  stale.push(file);
  if (!check) fs.writeFileSync(full, next);
}

if (check && stale.length > 0) {
  console.error(`These name the site somewhere other than ${target} (site.json); run node scripts/site-url.mjs:\n  ${stale.join("\n  ")}`);
  process.exit(1);
}
console.log(check ? `Every link names ${target}.` : `Pointed ${stale.length} files at ${target}.`);
