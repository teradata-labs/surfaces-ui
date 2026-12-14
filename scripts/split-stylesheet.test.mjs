// Run by `pnpm check:plugins` (node --test). The parts must join back to the stylesheet byte for byte, be cut only
// between top-level rules, and each stay under the 256 KiB a plugin file may have.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { CARRIED_PARTS, ruleEnds, splitStylesheet } from "./split-stylesheet.mjs";

const LIMIT = 256 * 1024;
const carried = CARRIED_PARTS.map((name) => `plugins/surfaces-analytics/skills/artifact-pages/assets/${name}`);

test("cuts only between top-level rules, never in a block, a string or a comment", () => {
  const css = `@layer a,b;.x{content:"}{;"}/* } ; */@media (width>1px){.y{color:red}.z{color:blue}}@keyframes k{0%{opacity:0}to{opacity:1}}.w{top:0}`;
  const parts = splitStylesheet(css, 2);
  assert.equal(parts.join(""), css);
  const ends = ruleEnds(css);
  assert.ok(ends.includes(parts[0].length));
  for (const part of parts) assert.doesNotThrow(() => ruleEnds(part));
  // Every block opened in a part is closed in it.
  assert.deepEqual(ruleEnds(".a{x:1}@media print{.b{y:2}}"), [7, 28]);
});

test("refuses a stylesheet it cannot read", () => {
  assert.throws(() => ruleEnds(".a{x:1"), /block open/);
  assert.throws(() => ruleEnds(".a{content:'x}"), /string/);
});

test("the parts the skill carries are about equal, each under 256 KiB, and still one stylesheet", () => {
  const parts = carried.map((file) => fs.readFileSync(file, "utf8"));
  const whole = parts.join("");
  assert.deepEqual(splitStylesheet(whole, parts.length), parts);
  for (const [index, part] of parts.entries()) {
    assert.ok(Buffer.byteLength(part) < LIMIT, `${carried[index]} is over 256 KiB`);
    assert.doesNotThrow(() => ruleEnds(part), `${carried[index]} is not whole rules`);
  }
});

test("the page package's own build splits under the limit too, when it is built", { skip: !fs.existsSync("packages/page/dist/surfaces-page.css") }, () => {
  const css = fs.readFileSync("packages/page/dist/surfaces-page.css", "utf8");
  const parts = splitStylesheet(css, CARRIED_PARTS.length);
  assert.equal(parts.join(""), css);
  for (const part of parts) assert.ok(Buffer.byteLength(part) < LIMIT);
});
