#!/usr/bin/env node
// Holds component CSS to rule 4 of AGENTS.md: colours and sizes come from --sf-* variables. It reads every
// stylesheet under packages/components/src and fails on
//   - a hex colour in a declaration's value;
//   - a px length on a spacing or radius property: margin, padding, gap, inset, border-radius and their longhands.
// The narrow reading, so that it never cries wolf: 0px and 1px pass (a hairline, as a 1px border is), and so does
// anything inside var(), env() or url(), which is where a fallback or an address goes. Custom properties, selectors,
// @media and @container conditions and every other property (a border's width, an outline, a size) are not read.
//
// What broke the rule before this check existed is listed in check-tokens.allow.json, by selector and declaration
// with a count, so the same declaration written once more still fails. An entry that no longer matches anything
// fails too: take it out, so the list only gets shorter.
//
//   node scripts/check-tokens.mjs              check
//   node scripts/check-tokens.mjs --self-test  prove it catches planted violations
//   node scripts/check-tokens.mjs --update     rewrite the allow-list from what is there now (review the diff)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const SCANNED = "packages/components/src";
const ALLOW = path.join(root, "scripts", "check-tokens.allow.json");

const SIDE = "(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?";
const SPACING = new RegExp(`^(?:(?:margin|padding|inset)${SIDE}|(?:row-|column-|grid-|grid-row-|grid-column-)?gap|border-radius|border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius)$`);
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-z_-])/i;
const PX = /(-?(?:\d+\.?\d*|\.\d+))px\b/gi;

/** `css` with comments (and, unless `strings` is kept, the insides of strings) blanked, every character in its place. */
function blanked(css, keepStrings = false) {
  let out = "";
  for (let i = 0; i < css.length; ) {
    if (css.startsWith("/*", i)) {
      const end = css.indexOf("*/", i + 2);
      const stop = end < 0 ? css.length : end + 2;
      out += css.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop;
    } else if (css[i] === '"' || css[i] === "'") {
      const quote = css[i];
      let j = i + 1;
      while (j < css.length && css[j] !== quote) j += css[j] === "\\" ? 2 : 1;
      out += quote + (keepStrings ? css.slice(i + 1, j) : css.slice(i + 1, j).replace(/[^\n]/g, " ")) + (j < css.length ? quote : "");
      i = j + 1;
    } else out += css[i++];
  }
  return out;
}

/** `value` without its var(), env() and url() calls, whatever they hold. */
function withoutCalls(value) {
  let out = "";
  for (let i = 0; i < value.length; ) {
    const call = /^(?:var|env|url)\(/i.exec(value.slice(i));
    if (call && !/[\w-]/.test(value[i - 1] ?? "")) {
      let depth = 1;
      let j = i + call[0].length;
      while (j < value.length && depth > 0) depth += value[j] === "(" ? 1 : value[j] === ")" ? -1 : 0, j++;
      out += " ";
      i = j;
    } else out += value[i++];
  }
  return out;
}

const tidy = (text) => text.replace(/\s+/g, " ").trim();

/** Every declaration of a stylesheet: its property, value, the selector it is under and its line. */
export function declarations(css) {
  // Read for structure with strings blanked, so a brace or a colour inside one is never taken for CSS; selectors are
  // named from the copy that keeps them.
  const text = blanked(css);
  const named = blanked(css, true);
  const found = [];
  const under = [];
  let start = 0;
  let parens = 0;
  const declared = (end) => {
    const piece = text.slice(start, end);
    const colon = piece.indexOf(":");
    if (colon < 0 || !piece.trim()) return;
    const lead = piece.length - piece.trimStart().length;
    found.push({ property: piece.slice(0, colon).trim().toLowerCase(), value: tidy(piece.slice(colon + 1)), selector: under.at(-1) ?? "", line: text.slice(0, start + lead).split("\n").length });
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") parens++;
    else if (c === ")") parens = Math.max(0, parens - 1);
    else if (parens > 0) continue;
    else if (c === "{") under.push(tidy(named.slice(start, i))), (start = i + 1);
    else if (c === ";") declared(i), (start = i + 1);
    else if (c === "}") declared(i), under.pop(), (start = i + 1);
  }
  return found;
}

/** What in `css` breaks the rule: `{ line, key, why }`, the key being what an allow-list entry names. */
export function violations(css) {
  const out = [];
  for (const { property, value, selector, line } of declarations(css)) {
    if (property.startsWith("--")) continue;
    const plain = withoutCalls(value);
    const reasons = [];
    const hex = HEX.exec(plain);
    if (hex) reasons.push(`the hex colour ${hex[0]}: use a --sf-color-* variable`);
    if (SPACING.test(property)) {
      const fixed = [...plain.matchAll(PX)].filter((match) => Math.abs(Number(match[1])) > 1).map((match) => match[0]);
      if (fixed.length > 0) reasons.push(`${fixed.join(", ")} on ${property}: use a --sf-space-* or --sf-radius* variable`);
    }
    if (reasons.length > 0) out.push({ line, key: `${selector} { ${property}: ${value} }`, why: reasons.join("; ") });
  }
  return out;
}

function stylesheets(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" || entry.name === "dist" ? [] : stylesheets(full);
    return entry.name.endsWith(".css") ? [full] : [];
  });
}

function selfTest() {
  const keys = (css) => violations(css).map((v) => v.key);
  // Planted violations are caught.
  assert.deepEqual(keys(".a { color: #fff; }"), [".a { color: #fff }"]);
  assert.deepEqual(keys(".a { background: linear-gradient(#12345678, red); }").length, 1);
  assert.deepEqual(keys(".a { padding: 2px var(--sf-space-2); }").length, 1);
  assert.deepEqual(keys(".a{margin-inline-start:-4px}.b{gap:.5rem}.c{border-start-end-radius:6px}.d{inset:0 auto auto 8px}.e{row-gap:3px}").length, 4);
  assert.deepEqual(keys("@container sf (width < 30rem) { .a { padding-block: calc(var(--sf-space-2) + 14px); } }"), [".a { padding-block: calc(var(--sf-space-2) + 14px) }"]);
  assert.equal(violations("\n\n.a {\n  color: red;\n  gap: 3px;\n}")[0].line, 5);
  // What the rule lets through is let through.
  const fine = `
    #main .a, a[href="#fff"] { color: var(--sf-color-text, #000); border: 2px solid var(--sf-color-border); outline-offset: 2px; }
    /* padding: 9px; color: #abc; */
    .b { margin: -1px; padding: 0px 1px; border-radius: var(--sf-radius-sm, 4px); inset-block-end: env(safe-area-inset-bottom, 12px); }
    .c { --_gap: 6px; width: 320px; top: 4px; background: url(#grad); content: "#fff 9px"; grid-template-columns: 24px 1fr; }
    @media (min-width: 600px) { .d { padding: var(--sf-space-2); } }
    @container sf (width < 480px) { .e { gap: var(--sf-space-1); } }
  `;
  assert.deepEqual(keys(fine), []);
  console.log("check-tokens catches planted hex colours and px spacing, and passes what the rule allows.");
}

function main() {
  const counted = {};
  const seen = [];
  for (const file of stylesheets(path.join(root, SCANNED))) {
    const at = path.relative(root, file).split(path.sep).join("/");
    for (const found of violations(fs.readFileSync(file, "utf8"))) {
      seen.push({ at, ...found });
      counted[at] ??= {};
      counted[at][found.key] = (counted[at][found.key] ?? 0) + 1;
    }
  }
  if (process.argv.includes("--update")) {
    const sorted = Object.fromEntries(Object.keys(counted).sort().map((at) => [at, Object.fromEntries(Object.entries(counted[at]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))]));
    fs.writeFileSync(ALLOW, `${JSON.stringify(sorted, null, 2)}\n`);
    console.log(`Wrote ${seen.length} existing violations to ${path.relative(root, ALLOW)}.`);
    return;
  }
  const allowed = fs.existsSync(ALLOW) ? JSON.parse(fs.readFileSync(ALLOW, "utf8")) : {};
  const problems = [];
  const left = structuredClone(allowed);
  for (const found of seen) {
    if ((left[found.at]?.[found.key] ?? 0) > 0) left[found.at][found.key]--;
    else problems.push(`${found.at}:${found.line}: ${found.why}\n      ${found.key}`);
  }
  const stale = Object.entries(left).flatMap(([at, keys]) => Object.entries(keys).filter(([, count]) => count > 0).map(([key, count]) => `${at}: ${key}${count > 1 ? ` (${count} times)` : ""}`));
  if (problems.length > 0) console.error(`Component CSS takes colours and spacing from --sf-* variables (AGENTS.md, rule 4):\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  if (stale.length > 0) console.error(`No longer in the stylesheet, so take ${stale.length === 1 ? "it" : "them"} out of scripts/check-tokens.allow.json:\n${stale.map((s) => `  - ${s}`).join("\n")}`);
  if (problems.length > 0 || stale.length > 0) process.exit(1);
  const known = seen.length;
  console.log(`Component CSS uses --sf-* variables for colours and spacing${known > 0 ? ` (${known} older declarations are on the allow-list)` : ""}.`);
}

if (process.argv.includes("--self-test")) selfTest();
else main();
