#!/usr/bin/env node
// Counts the colours and typefaces written in a PowerPoint file's slides, their masters and charts, and how many of the colour
// uses are a brand's exact values. Reads the one file named; writes and sends nothing.
//   node count-pptx.mjs <file.pptx> [brand colour ...]
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const [file, ...given] = process.argv.slice(2);
if (!file) {
  console.error('Give a PowerPoint file, then the brand\'s colours: node count-pptx.mjs deck.pptx "#FFFFFF" "#10302B"');
  process.exit(2);
}
const brand = new Set(given.map((colour) => colour.replace("#", "").toUpperCase()));

/** The files inside a zip, by name, read from its central directory. */
function unzip(bytes) {
  const files = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("That is not a PowerPoint file (no zip directory in it).");
  let at = bytes.readUInt32LE(end + 16);
  for (let n = bytes.readUInt16LE(end + 10); n > 0; n--) {
    const method = bytes.readUInt16LE(at + 10);
    const size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.toString("utf8", at + 46, at + 46 + nameLength);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(start, start + size);
    files.set(name, () => (method === 0 ? data : inflateRawSync(data)).toString("utf8"));
    at += 46 + nameLength + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return files;
}

const count = (into, key) => into.set(key, (into.get(key) ?? 0) + 1);
const colours = new Map();
const faces = new Map();
let slides = 0;
for (const [name, read] of unzip(readFileSync(file))) {
  if (!/^ppt\/(slides|charts|slideMasters|slideLayouts)\/[^/]+\.xml$/.test(name)) continue;
  if (name.startsWith("ppt/slides/")) slides++;
  const xml = read();
  for (const match of xml.matchAll(/srgbClr val="([0-9A-Fa-f]{6})"/g)) count(colours, match[1].toUpperCase());
  for (const match of xml.matchAll(/<a:latin typeface="([^"]+)"/g)) count(faces, match[1]);
}

const byUse = (map) => [...map].sort((a, b) => b[1] - a[1]);
const total = [...colours.values()].reduce((sum, uses) => sum + uses, 0);
console.log(`${file}: ${slides} slides, ${colours.size} colours, ${total} colour uses`);
for (const [colour, uses] of byUse(colours)) console.log(`  #${colour}  ${String(uses).padStart(5)}${brand.size && !brand.has(colour) ? "  not brand" : ""}`);
if (brand.size) {
  const own = byUse(colours).reduce((sum, [colour, uses]) => sum + (brand.has(colour) ? uses : 0), 0);
  console.log(`Brand colours: ${own} of ${total} uses (${total ? Math.round((100 * own) / total) : 0}%)`);
  for (const colour of brand) if (!colours.has(colour)) console.log(`  #${colour} is not in the file`);
}
console.log(`Typefaces: ${byUse(faces).map(([face, uses]) => `${face} (${uses})`).join(", ") || "none named"}`);
