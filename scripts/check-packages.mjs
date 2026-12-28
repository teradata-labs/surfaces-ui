#!/usr/bin/env node
// Runs publint over every package that is published (each folder of packages/ whose package.json is not private, as
// check-release.mjs finds them): `exports`, `main`, `types`, `bin` and `files` must name files that are in the
// package and of the kind they claim. Run after `pnpm build`, since the files it looks for are in `dist`.
// An error or a warning fails; a suggestion is printed and does not.
import fs from "node:fs";
import path from "node:path";
import { publint } from "publint";
import { formatMessage } from "publint/utils";

const root = path.resolve(import.meta.dirname, "..");
const problems = [];
const suggestions = [];
let checked = 0;

for (const dir of fs.readdirSync(path.join(root, "packages")).sort()) {
  const pkgDir = path.join(root, "packages", dir);
  const file = path.join(pkgDir, "package.json");
  if (!fs.existsSync(file)) continue;
  const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
  if (pkg.private) continue;
  const at = `packages/${dir}`;
  if (!fs.existsSync(path.join(pkgDir, "dist"))) {
    problems.push(`${at}: not built (run pnpm build)`);
    continue;
  }
  checked++;
  // The files are the ones `pnpm pack` would put in the package, so nothing outside `files` is read.
  const { messages } = await publint({ pkgDir, level: "suggestion", strict: false, pack: "pnpm" });
  for (const message of messages) {
    const line = `${at}: ${formatMessage(message, pkg, { color: false }) ?? message.code}`;
    (message.type === "suggestion" ? suggestions : problems).push(line);
  }
}

if (suggestions.length > 0) console.log(`Suggestions (these do not fail):\n${suggestions.map((s) => `  - ${s}`).join("\n")}`);
if (problems.length > 0) {
  console.error(`Package shape (publint):\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`${checked} published packages have the shape their package.json says.`);
