#!/usr/bin/env node
// Writes one page of release notes for the release about to be cut: docs/releases/<version>.md, from the
// changesets waiting in .changeset, each change once however many packages it names. `changeset version`
// deletes those files and splits their words over 35 package changelogs, so this runs before it.
//
//   node scripts/release-notes.mjs            writes the page for the next version and the index (docs/releases/README.md)
//   node scripts/release-notes.mjs --preview  prints the page and writes nothing
//   node scripts/release-notes.mjs --index    writes the index alone, from the pages that are there
//   node scripts/release-notes.mjs --confirm  after `changeset version`: fails unless the page for the version now in
//                                             package.json is there, so a release cannot go out without its notes
//
// `pnpm version-packages` runs the first and the third around `changeset version`. The Release workflow posts the
// page as the GitHub release `v<version>` once the packages are on npm.
import fs from "node:fs";
import path from "node:path";

const DIR = "docs/releases";
const CHANGESETS = ".changeset";
const ORDER = ["major", "minor", "patch"];
const HEADINGS = { major: "Changes that need something from you", minor: "New", patch: "Fixed and improved" };

const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const config = json(`${CHANGESETS}/config.json`);
const ignored = new Set(config.ignore ?? []);
/** Every published package shares one version (the `fixed` group), so any one of them tells it. */
const currentVersion = () => json("packages/components/package.json").version;

/** One changeset file: the packages it names with their bumps, and its words. */
export function parseChangeset(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) return undefined;
  const packages = [];
  for (const line of match[1].split(/\r?\n/)) {
    const entry = /^\s*["']?([^"':]+(?:\/[^"':]+)?)["']?\s*:\s*(major|minor|patch)\s*$/.exec(line);
    if (entry) packages.push({ name: entry[1], bump: entry[2] });
  }
  return { packages, body: match[2].trim() };
}

/** The version a release with these bumps gets, as changesets works it out for a fixed group: the largest bump wins. */
export function nextVersion(version, bumps) {
  const [major, minor, patch] = version.split(".").map(Number);
  if (bumps.includes("major")) return `${major + 1}.0.0`;
  if (bumps.includes("minor")) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

const shortName = (name) => name.replace(/^@surfaces-ui\//, "");

/** The page: each change once, the largest kind first, with the packages it touches named under it. */
export function releaseNotes(version, date, changes) {
  const lines = [`# Surfaces UI ${version}`, "", `Released ${date}. Every \`@surfaces-ui/*\` package and \`create-surfaces\` is published at this version; install them all at ${version}.`, ""];
  for (const kind of ORDER) {
    const group = changes.filter((change) => change.bump === kind);
    if (group.length === 0) continue;
    lines.push(`## ${HEADINGS[kind]}`, "");
    for (const change of group) {
      lines.push(change.body, "", `*In ${change.packages.map((name) => `\`${shortName(name)}\``).join(", ")}.*`, "");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

/** The changesets waiting for a release, in a fixed order: by kind, then by file name. */
function pending() {
  const changes = [];
  for (const file of fs.readdirSync(CHANGESETS).filter((name) => name.endsWith(".md") && name !== "README.md").sort()) {
    const parsed = parseChangeset(fs.readFileSync(path.join(CHANGESETS, file), "utf8"));
    if (!parsed) throw new Error(`${CHANGESETS}/${file} has no front matter: it should start with the packages it changes between two lines of ---.`);
    const packages = parsed.packages.filter((entry) => !ignored.has(entry.name));
    // A changeset for the apps alone, or with no words, changes nothing a reader of the notes installs.
    if (packages.length === 0 || parsed.body === "") continue;
    const bump = ORDER.find((kind) => packages.some((entry) => entry.bump === kind));
    changes.push({ file, bump, body: parsed.body, packages: packages.map((entry) => entry.name).sort() });
  }
  return changes.sort((a, b) => ORDER.indexOf(a.bump) - ORDER.indexOf(b.bump) || a.file.localeCompare(b.file));
}

const byVersion = (a, b) => {
  const [x, y] = [a, b].map((version) => version.split(".").map(Number));
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
};

/** The list of every release's page, newest first, written from the pages that are there. */
function index() {
  const versions = fs
    .readdirSync(DIR)
    .map((name) => /^(\d+\.\d+\.\d+)\.md$/.exec(name)?.[1])
    .filter(Boolean)
    .sort(byVersion);
  const lines = ["# Release notes", "", "What changed in each release of Surfaces UI, newest first. Each page is written from that release's changesets by `scripts/release-notes.mjs` and is also the text of its GitHub release.", ""];
  if (versions.length === 0) lines.push("No release has a page yet. The next one will be the first.");
  for (const version of versions) {
    const released = /^Released (\d{4}-\d{2}-\d{2})/m.exec(fs.readFileSync(path.join(DIR, `${version}.md`), "utf8"))?.[1];
    lines.push(`- [${version}](${version}.md)${released ? `, ${released}` : ""}`);
  }
  lines.push("", "Releases before these pages were kept are in each package's `CHANGELOG.md`.", "");
  return lines.join("\n");
}

function main() {
  const mode = process.argv[2];
  if (mode === "--confirm") {
    const version = currentVersion();
    if (!fs.existsSync(path.join(DIR, `${version}.md`))) {
      console.error(`${DIR}/${version}.md is missing: the packages are at ${version} and that release has no notes. Run \`pnpm version-packages\`, which writes them before the changesets are used up.`);
      process.exit(1);
    }
    console.log(`Release notes for ${version} are in ${DIR}/${version}.md.`);
    return;
  }
  if (mode === "--index") {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, "README.md"), index());
    return;
  }
  if (fs.existsSync(`${CHANGESETS}/pre.json`)) {
    console.error("A pre-release is in progress (.changeset/pre.json): this script does not work out pre-release versions.");
    process.exit(1);
  }
  const changes = pending();
  if (changes.length === 0) {
    console.log("No changesets are waiting, so there are no release notes to write.");
    return;
  }
  const version = nextVersion(
    currentVersion(),
    changes.map((change) => change.bump),
  );
  const page = releaseNotes(version, new Date().toISOString().slice(0, 10), changes);
  if (mode === "--preview") {
    process.stdout.write(page);
    return;
  }
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, `${version}.md`), page);
  fs.writeFileSync(path.join(DIR, "README.md"), index());
  console.log(`Wrote ${DIR}/${version}.md from ${changes.length} changeset${changes.length === 1 ? "" : "s"}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
