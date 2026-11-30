// Writes the join drawings: two whole circles that overlap, with two lines through the part the join keeps, which read
// as shading at 16px. (Dashes for the dropped part broke into specks there, and dots and stripes closed up.) Where the
// lines meet the circles is worked out here rather than by eye.
//   node scripts/joins.mjs
import fs from "node:fs";

const R = 6.5;
const LEFT = 8.5;
const RIGHT = 15.5;
const n = (v) => String(Math.round(v * 100) / 100);
const lines = (from, to) =>
  [10, 14]
    .map((y) => {
      const half = Math.sqrt(R * R - (y - 12) ** 2);
      return `  <path d="M${n(from(half))} ${y}H${n(to(half))}"/>\n`;
    })
    .join("");
const DRAWINGS = {
  "left-join": lines((h) => LEFT - h, (h) => LEFT + h),
  "inner-join": lines((h) => RIGHT - h, (h) => LEFT + h),
  "full-join": lines((h) => LEFT - h, (h) => RIGHT + h),
  "anti-join": lines((h) => LEFT - h, (h) => RIGHT - h),
};
for (const [name, kept] of Object.entries(DRAWINGS)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">\n  <circle cx="${LEFT}" cy="12" r="${R}"/>\n  <circle cx="${RIGHT}" cy="12" r="${R}"/>\n${kept}</svg>\n`;
  fs.writeFileSync(new URL(`../drawings/${name}.svg`, import.meta.url), svg);
}
