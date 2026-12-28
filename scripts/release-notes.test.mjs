// node --test scripts/release-notes.test.mjs (run by `pnpm check:release`), from the root of the repository.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { nextVersion, parseChangeset, releaseNotes, unpublished, writtenOn } from "./release-notes.mjs";

const changes = [
  { bump: "patch", body: "A fix.", packages: ["@surfaces-ui/data"] },
  { bump: "minor", body: "A new thing.", packages: ["@surfaces-ui/components", "create-surfaces"] },
];

test("a new page does not say anything is published", () => {
  const page = releaseNotes("0.14.0", "2026-12-27", changes);
  const lines = page.split("\n");
  assert.equal(lines[0], "# Surfaces UI 0.14.0");
  assert.equal(lines[2], "Version 0.14.0, written 2026-12-27. Every `@surfaces-ui/*` package and `create-surfaces` is released together at this version.");
  assert.doesNotMatch(page, /published/);
  // The sections start on the fifth line: CHANGELOG.md and the GitHub release both count on it.
  assert.equal(lines[4], "## New");
  assert.ok(page.indexOf("## New") < page.indexOf("## Fixed and improved"));
  assert.match(page, /\*In `components`, `create-surfaces`\.\*/);
});

test("the day is read from a new page and from an older one", () => {
  assert.equal(writtenOn(releaseNotes("0.14.0", "2026-12-27", changes)), "2026-12-27");
  assert.equal(writtenOn("# Surfaces UI 0.13.0\n\nReleased 2026-12-25. Every package is published at this version.\n"), "2026-12-25");
  assert.equal(writtenOn("# Surfaces UI 0.13.0\n\nSomething else.\n"), undefined);
});

test("a page that says it never reached npm is read as such, in either form", () => {
  assert.equal(unpublished(releaseNotes("0.14.0", "2026-12-27", changes)), undefined);
  assert.deepEqual(unpublished("# Surfaces UI 0.12.0\n\nReleased 2026-12-24 in this repository only. No package was published to npm at 0.12.0; what is described here first reached npm in 0.13.0, so install that.\n"), { firstOn: "0.13.0" });
  assert.deepEqual(unpublished("# Surfaces UI 0.14.0\n\nVersion 0.14.0, written 2026-12-27. No package was published to npm at 0.14.0; what is described here first reached npm in 0.14.1.\n"), { firstOn: "0.14.1" });
  // Only the opening line counts: the words further down a page are a change's own.
  assert.equal(unpublished("# Surfaces UI 0.14.0\n\nVersion 0.14.0, written 2026-12-27. Every package is released together.\n\n## New\n\nNo package was published to npm by mistake.\n"), undefined);
});

test("every page in docs/releases has a day the index can read", () => {
  for (const name of fs.readdirSync("docs/releases").filter((file) => /^\d+\.\d+\.\d+\.md$/.test(file))) {
    assert.match(writtenOn(fs.readFileSync(`docs/releases/${name}`, "utf8")) ?? "", /^\d{4}-\d{2}-\d{2}$/, name);
  }
});

test("a changeset's packages and words, and the version they lead to", () => {
  assert.deepEqual(parseChangeset('---\n"@surfaces-ui/data": patch\n"create-surfaces": minor\n---\n\nWords.\n'), {
    packages: [
      { name: "@surfaces-ui/data", bump: "patch" },
      { name: "create-surfaces", bump: "minor" },
    ],
    body: "Words.",
  });
  assert.equal(parseChangeset("no front matter"), undefined);
  assert.equal(nextVersion("0.13.0", ["patch", "minor"]), "0.14.0");
  assert.equal(nextVersion("0.13.0", ["patch"]), "0.13.1");
  assert.equal(nextVersion("0.13.0", ["major"]), "1.0.0");
});
