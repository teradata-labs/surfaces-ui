// Writes the four join drawings: two circles that overlap, what the join keeps as a line and what it drops as dashes.
// The arcs need exact crossing points and even dashes, so they are worked out here rather than by eye.
//   node scripts/joins.mjs
import fs from "node:fs";

const R = 6.5;
const L = { x: 8.5, y: 12 };
const RIGHT = { x: 15.5, y: 12 };
const half = Math.sqrt(R * R - 3.5 * 3.5);
const n = (v) => String(Math.round(v * 100) / 100);
const top = `12 ${n(12 - half)}`;
const bottom = `12 ${n(12 + half)}`;
/** The outer edge of a circle in dashes, kept clear of where the circles cross. */
function dashes(center, side, count = 3, dash = 32) {
  const cut = (Math.atan2(half, 3.5) * 180) / Math.PI; // where the circles cross, from the middle line
  const from = cut - 180;
  const span = 2 * (180 - cut);
  const step = span / (count + 0.4);
  const at = (deg) => {
    const a = (deg * Math.PI) / 180;
    return `${n(center.x + side * R * Math.cos(a))} ${n(center.y + R * Math.sin(a))}`;
  };
  return Array.from({ length: count }, (_, i) => {
    const mid = from + step * (i + 0.7);
    return `M${at(mid - dash / 2)}A${R} ${R} 0 0 ${side > 0 ? 1 : 0} ${at(mid + dash / 2)}`;
  });
}
const circle = (c) => `<circle cx="${c.x}" cy="${c.y}" r="${R}"/>`;
const path = (d) => `<path d="${d}"/>`;
const drops = (c, side) => dashes(c, side).map(path).join("");
const lens = path(`M${top}A${R} ${R} 0 0 1 ${bottom}A${R} ${R} 0 0 1 ${top}Z`);
const crescent = path(`M${top}A${R} ${R} 0 1 0 ${bottom}A${R} ${R} 0 0 1 ${top}Z`);

const DRAWINGS = {
  "left-join": circle(L) + drops(RIGHT, 1),
  "inner-join": lens + drops(L, -1) + drops(RIGHT, 1),
  "full-join": circle(L) + circle(RIGHT),
  "anti-join": crescent + drops(RIGHT, 1),
};
for (const [name, body] of Object.entries(DRAWINGS)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">\n  ${body.replaceAll("/><", "/>\n  <")}\n</svg>\n`;
  fs.writeFileSync(new URL(`../drawings/${name}.svg`, import.meta.url), svg);
}
