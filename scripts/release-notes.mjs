#!/usr/bin/env node
// Writes one page of release notes for the release about to be cut: docs/releases/<version>.md, from the
// changesets waiting in .changeset, each change once however many packages it names. `changeset version`
// deletes those files and splits their words over 35 package changelogs, so this runs before it.
//
//   node scripts/release-notes.mjs            writes the page for the next version, the index (docs/releases/README.md)
//                                             and CHANGELOG.md at the root, which is every page in one file
//   node scripts/release-notes.mjs --preview  prints the page and writes nothing
//   node scripts/release-notes.mjs --index    writes the index and CHANGELOG.md alone, from the pages that are there
//   node scripts/release-notes.mjs --backfill writes a page for every past release that has none, from the packages'
//                                             own CHANGELOG.md files (where changesets left each release's words)
//   node scripts/release-notes.mjs --confirm  after `changeset version`: fails unless the page for the version now in
//                                             package.json is there, so a release cannot go out without its notes
//
// `pnpm version-packages` runs the first and the last around `changeset version`. The Release workflow posts the
// page as the GitHub release `v<version>` once the packages are on npm.
//
// A page is written before anything is published, so its opening line says only what is true then: the version and
// the day it was written. Whether that version is on npm is npm's to say: `node scripts/npm-unpublished.mjs --check`.
import { execFileSync } from "node:child_process";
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

/**
 * The line under a page's title, in either form it has had: "Version 0.14.0, written 2026-12-27. ..." from 0.14.0 on,
 * and "Released 2026-12-25. ..." before, when the line claimed a publish that had not happened yet.
 */
const OPENING = /^(?:Version \d+\.\d+\.\d+, written|Released) (\d{4}-\d{2}-\d{2}).*$/m;

/** The day a page was written, read from its opening line. */
export const writtenOn = (page) => OPENING.exec(page)?.[1];

/** The page: each change once, the largest kind first, with the packages it touches named under it. */
export function releaseNotes(version, date, changes) {
  const lines = [`# Surfaces UI ${version}`, "", `Version ${version}, written ${date}. Every \`@surfaces-ui/*\` package and \`create-surfaces\` is released together at this version.`, ""];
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

/** The versions that have a page, newest first. */
const pages = () =>
  (fs.existsSync(DIR) ? fs.readdirSync(DIR) : [])
    .map((name) => /^(\d+\.\d+\.\d+)\.md$/.exec(name)?.[1])
    .filter(Boolean)
    .sort(byVersion);

/**
 * A release that was versioned in this repository and never reached npm says so in the line under its title, and
 * names the version its changes were first published in. Nothing here asks npm: the page is where it is written down.
 */
export function unpublished(page) {
  const line = OPENING.exec(page)?.[0] ?? "";
  if (!/No package was published to npm/.test(line)) return undefined;
  return { firstOn: /first reached npm in (\d+\.\d+\.\d+)/.exec(line)?.[1] };
}

const unpublishedNote = (missing) => `not published to npm${missing.firstOn ? `; its changes are in ${missing.firstOn}` : ""}`;

/** The list of every release's page, newest first, written from the pages that are there. */
function index() {
  const versions = pages();
  const lines = [
    "# Release notes",
    "",
    "What changed in each release of Surfaces UI, newest first. Each page is written from that release's changesets by `scripts/release-notes.mjs`. From 0.11.0 on, a page is also posted as the GitHub release `v<version>` once its packages are on npm. A release marked \"not published to npm\" was versioned in this repository only: install the version named beside it.",
    "",
  ];
  if (versions.length === 0) lines.push("No release has a page yet. The next one will be the first.");
  for (const version of versions) {
    const page = fs.readFileSync(path.join(DIR, `${version}.md`), "utf8");
    const released = writtenOn(page);
    const missing = unpublished(page);
    lines.push(`- [${version}](${version}.md)${released ? `, ${released}` : ""}${missing ? `, ${unpublishedNote(missing)}` : ""}`);
  }
  lines.push("", "[CHANGELOG.md](../../CHANGELOG.md) at the root of the repository is all of them in one file. Each package's own `CHANGELOG.md` holds the same words split by package.", "");
  return lines.join("\n");
}

/** Every page in one file, newest first, for a reader who looks for CHANGELOG.md: a page's title becomes its version's heading. */
function changelog() {
  const versions = pages();
  const lines = ["# Changelog", "", "Every release of Surfaces UI, newest first. All `@surfaces-ui/*` packages and `create-surfaces` share one version. This file is written by `scripts/release-notes.mjs` from the pages in [docs/releases](docs/releases/README.md); change those, not this.", ""];
  for (const version of versions) {
    const page = fs.readFileSync(path.join(DIR, `${version}.md`), "utf8");
    const released = writtenOn(page);
    const missing = unpublished(page);
    // Below the title and the line that says when: the page's sections, one level down. A heading inside a fenced block is left as it is.
    let fenced = false;
    const body = page
      .split("\n")
      .slice(4)
      .map((line) => {
        if (/^\s*```/.test(line)) fenced = !fenced;
        return !fenced && /^#{1,5} /.test(line) ? `#${line}` : line;
      })
      .join("\n")
      .trim();
    const when = [released, missing && "not published to npm"].filter(Boolean).join(", ");
    lines.push(`## ${version}${when ? ` (${when})` : ""}`, "");
    // The line under the title is left out of this file, so what it says about npm is said again here.
    if (missing) lines.push(`No package was published to npm at ${version}${missing.firstOn ? `; these changes first reached npm in ${missing.firstOn}` : ""}.`, "");
    lines.push(body, "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function writeLists() {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, "README.md"), index());
  fs.writeFileSync("CHANGELOG.md", changelog());
}

/**
 * The releases cut before these pages were kept, read back out of the packages' changelogs: `changeset version`
 * wrote each changeset's words into the changelog of every package it named, under the commit that added it.
 * An entry is one change wherever it has the same commit and the same words; its kind is the largest any package gave it.
 */
function past() {
  const releases = new Map();
  for (const dir of fs.readdirSync("packages").sort()) {
    const file = path.join("packages", dir, "CHANGELOG.md");
    if (!fs.existsSync(file)) continue;
    const name = json(path.join("packages", dir, "package.json")).name;
    let version;
    let kind;
    let entry;
    const close = () => {
      if (!entry) return;
      const body = entry.lines.join("\n").trim();
      const changes = releases.get(version) ?? releases.set(version, new Map()).get(version);
      const key = `${entry.commit} ${body}`;
      const known = changes.get(key) ?? changes.set(key, { commit: entry.commit, body, bump: entry.bump, packages: [] }).get(key);
      if (ORDER.indexOf(entry.bump) < ORDER.indexOf(known.bump)) known.bump = entry.bump;
      known.packages.push(name);
      entry = undefined;
    };
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const release = /^## (\d+\.\d+\.\d+)\s*$/.exec(line);
      const section = /^### (Major|Minor|Patch) Changes\s*$/.exec(line);
      const start = /^- ([0-9a-f]{7,}): (.*)$/.exec(line);
      if (release || section || /^- /.test(line)) close();
      if (release) version = release[1];
      else if (section) kind = section[1].toLowerCase();
      else if (start && version && kind) entry = { commit: start[1], bump: kind, lines: [start[2]] };
      // What follows a change, indented under it, is more of the same change. "Updated dependencies" and its list are not changes.
      else if (entry && (line.startsWith("  ") || line.trim() === "")) entry.lines.push(line.replace(/^ {2}/, ""));
    }
    close();
  }
  return releases;
}

/** The day a version was written into the packages, from this repository's history; nothing when the history does not reach it. */
function versionedOn(version) {
  try {
    const out = execFileSync("git", ["log", "--format=%ad", "--date=short", `-S"version": "${version}"`, "--", "packages/tokens/package.json"], { encoding: "utf8" });
    return out.trim().split("\n").filter(Boolean).at(-1);
  } catch {
    return undefined;
  }
}

function backfill() {
  fs.mkdirSync(DIR, { recursive: true });
  const written = [];
  for (const [version, found] of past()) {
    const file = path.join(DIR, `${version}.md`);
    if (fs.existsSync(file)) continue;
    const date = versionedOn(version);
    if (!date) throw new Error(`No date found for ${version}: this checkout's history does not reach it (a shallow clone? run git fetch --unshallow).`);
    const changes = [...found.values()].map((change) => ({ ...change, packages: change.packages.sort() })).sort((a, b) => ORDER.indexOf(a.bump) - ORDER.indexOf(b.bump));
    fs.writeFileSync(file, releaseNotes(version, date, changes));
    written.push(version);
  }
  writeLists();
  console.log(written.length > 0 ? `Wrote pages for ${written.sort(byVersion).join(", ")}.` : "Every past release already has a page.");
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
  if (mode === "--index") return writeLists();
  if (mode === "--backfill") return backfill();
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
  writeLists();
  console.log(`Wrote ${DIR}/${version}.md from ${changes.length} changeset${changes.length === 1 ? "" : "s"}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
