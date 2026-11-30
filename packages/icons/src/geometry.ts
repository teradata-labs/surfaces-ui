// Where a drawing's lines go, for the tests that hold every icon to the grid. Not exported from the package.
import type { IconNode } from "./drawing.js";

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

type Point = [x: number, y: number];

/** The points along an SVG arc, from its two ends (the conversion in the SVG specification, appendix B.2.4). */
function arc([x1, y1]: Point, rx: number, ry: number, turn: number, large: boolean, sweep: boolean, [x2, y2]: Point): Point[] {
  if (rx === 0 || ry === 0) return [[x2, y2]];
  if (x1 === x2 && y1 === y2) return [];
  const phi = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
  const [px, py] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  let [a, b] = [Math.abs(rx), Math.abs(ry)];
  const scale = (px * px) / (a * a) + (py * py) / (b * b);
  if (scale > 1) [a, b] = [a * Math.sqrt(scale), b * Math.sqrt(scale)];
  const under = Math.max(0, (a * a * b * b - a * a * py * py - b * b * px * px) / (a * a * py * py + b * b * px * px));
  const k = (large === sweep ? -1 : 1) * Math.sqrt(under);
  const [cx, cy] = [(k * a * py) / b, (-k * b * px) / a];
  const start = Math.atan2((py - cy) / b, (px - cx) / a);
  let span = Math.atan2((-py - cy) / b, (-px - cx) / a) - start;
  if (sweep && span < 0) span += 2 * Math.PI;
  if (!sweep && span > 0) span -= 2 * Math.PI;
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  return Array.from({ length: 64 }, (_, i): Point => {
    const t = start + (span * (i + 1)) / 64;
    const [ex, ey] = [a * Math.cos(t) + cx, b * Math.sin(t) + cy];
    return [cos * ex - sin * ey + mx, sin * ex + cos * ey + my];
  });
}

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** The points along a path, close enough together to know its edges to a hundredth of a unit. */
export function pathPoints(d: string): Point[] {
  const out: Point[] = [];
  let at: Point = [0, 0];
  let from: Point = [0, 0];
  let control: Point | undefined;
  let last = "";
  for (const [, letter, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    let upper = letter!.toUpperCase();
    const relative = letter !== upper;
    const size = ARGS[upper];
    if (size === undefined) throw new Error(`path command ${letter} in ${d}`);
    // Arc flags may be written with nothing between them and the next number ("a1 1 0 011 1").
    const numbers: number[] = [];
    let text = rest!;
    while ((text = text.replace(/^[\s,]+/, "")) !== "") {
      const flag = upper === "A" && (numbers.length % 7 === 3 || numbers.length % 7 === 4);
      const match = (flag ? /^[01]/ : /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i).exec(text);
      if (!match) throw new Error(`number at "${text}" in ${d}`);
      numbers.push(Number(match[0]));
      text = text.slice(match[0].length);
    }
    if (size > 0 && (numbers.length === 0 || numbers.length % size !== 0)) throw new Error(`arguments of ${letter} in ${d}`);
    for (let i = 0; i === 0 || i < numbers.length; i += size || 1) {
      const n = numbers.slice(i, i + size);
      const [ox, oy] = relative ? at : [0, 0];
      const p = (k: number): Point => [n[k]! + ox, n[k + 1]! + oy];
      const start = at;
      let next: Point | undefined;
      const curve = (...c: Point[]) => {
        for (let s = 1; s <= 64; s++) {
          let level = [start, ...c];
          while (level.length > 1) level = level.slice(1).map((q, j): Point => [level[j]![0] + ((q[0] - level[j]![0]) * s) / 64, level[j]![1] + ((q[1] - level[j]![1]) * s) / 64]);
          out.push(level[0]!);
        }
        next = c[c.length - 1]!;
        control = c[c.length - 2];
      };
      const mirrored = (kinds: string): Point => (control && kinds.includes(last) ? [2 * start[0] - control[0], 2 * start[1] - control[1]] : start);
      if (upper === "Z") next = from;
      else if (upper === "H") next = [n[0]! + ox, start[1]];
      else if (upper === "V") next = [start[0], n[0]! + oy];
      else if (upper === "M" || upper === "L") next = p(0);
      else if (upper === "C") curve(p(0), p(2), p(4));
      else if (upper === "S") curve(mirrored("CS"), p(0), p(2));
      else if (upper === "Q") curve(p(0), p(2));
      else if (upper === "T") curve(mirrored("QT"), p(0));
      else {
        out.push(...arc(start, n[0]!, n[1]!, n[2]!, n[3] === 1, n[4] === 1, p(5)));
        next = p(5);
      }
      at = next!;
      out.push(at);
      if (upper === "M") {
        from = at;
        last = "M";
        upper = "L"; // what follows a move with no letter of its own is a line
      } else last = upper;
      if (!"CSQT".includes(last)) control = undefined;
    }
  }
  return out;
}

/** The edges of the lines themselves, without their thickness. */
export function bounds(nodes: readonly IconNode[]): Box {
  const points = nodes.flatMap(([tag, a]): Point[] => {
    const n = (key: string) => Number(a[key] ?? 0);
    if (tag === "path") return pathPoints(a.d ?? "");
    if (tag === "circle") return [[n("cx") - n("r"), n("cy") - n("r")], [n("cx") + n("r"), n("cy") + n("r")]];
    if (tag === "ellipse") return [[n("cx") - n("rx"), n("cy") - n("ry")], [n("cx") + n("rx"), n("cy") + n("ry")]];
    if (tag === "rect") return [[n("x"), n("y")], [n("x") + n("width"), n("y") + n("height")]];
    if (tag === "line") return [[n("x1"), n("y1")], [n("x2"), n("y2")]];
    const list = (a.points ?? "").trim().split(/[\s,]+/).map(Number);
    return list.flatMap((x, i): Point[] => (i % 2 === 0 ? [[x, list[i + 1]!]] : []));
  });
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
