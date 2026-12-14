#!/usr/bin/env node
// Prints name@version, one a line, for each published package (packages/*, not private) whose version
// is not on the npm registry yet. The Release workflow runs it before and after `changeset publish` and
// takes a package that was missing before and is there after as published, so it never has to read the
// console output of changesets or of changesets/action, which has changed between versions.
// A registry answer other than 200 or 404 is an error: better to stop than to guess.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const registry = (process.env.NPM_REGISTRY ?? "https://registry.npmjs.org").replace(/\/$/, "");

const packages = [];
for (const dir of fs.readdirSync(path.join(root, "packages")).sort()) {
  const file = path.join(root, "packages", dir, "package.json");
  if (!fs.existsSync(file)) continue;
  const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!pkg.private) packages.push(pkg);
}

async function onNpm({ name, version }) {
  const url = `${registry}/${encodeURIComponent(name)}/${encodeURIComponent(version)}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { accept: "application/json" } }).catch((err) => err);
    if (res instanceof Response && (res.status === 200 || res.status === 404)) return res.status === 200;
    if (attempt === 3) throw new Error(`${name}@${version}: the registry answered ${res instanceof Response ? res.status : res.message}`);
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}

const found = await Promise.all(packages.map(onNpm));
for (const [i, pkg] of packages.entries()) if (!found[i]) console.log(`${pkg.name}@${pkg.version}`);
