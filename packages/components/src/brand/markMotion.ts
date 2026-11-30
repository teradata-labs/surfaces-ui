/**
 * The Surfaces mark in motion. The layers are plates in three dimensions, at the logo's own proportions and angle.
 * Spin: each spins on its point and lands on the last, they space out, and it runs backwards. Stack: one lands, the
 * stack sinks, the next lands, without end. Fan: they slide apart one way, close, and then the other. Wave: a ripple
 * runs up through them.
 */
export type MarkMotion = "spin" | "stack" | "fan" | "wave";
export type Layer = { color: "green" | "purple" | "blue"; x?: number; y: number; tilt: number; spin: number; opacity: number };
type Point = [number, number, number];

/** Half the plate's diagonal, its thickness and the space from one to the next, in the logo's units. */
const R = 36;
const T = 3.4;
const GAP = 12.9;
const LEVELS = [-GAP, 0, GAP];
const COLORS = ["green", "purple", "blue"] as const;
/** How far up the logo is seen from. */
const FROM = (28.4 * Math.PI) / 180;
const UP = Math.cos(FROM);
const IN = Math.sin(FROM);

/** How long each takes once through, in seconds. */
export const LOOP: Record<MarkMotion, number> = { spin: 13, stack: 6, fan: 4.4, wave: 1.8 };
/** Where in its loop each begins: with the layers as the logo has them. */
export const START: Record<MarkMotion, number> = { spin: 0.42, stack: 0, fan: 0, wave: 0 };

const ease = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
const between = (t: number, a: number, b: number) => ease((t - a) / (b - a));

function spin(u: number): Layer[] {
  const t = u < 0.5 ? u * 2 : 2 - u * 2;
  const apart = 10 * between(t, 0.86, 0.98);
  const layers: Layer[] = [];
  COLORS.forEach((color, i) => {
    const from = i ? 0.06 + i * 0.26 : 0;
    const landed = 0.06 + (i + 1) * 0.26 - (i ? 0 : 0.04);
    const opacity = i ? between(t, from - 0.02, from + 0.07) : 1;
    if (opacity <= 0) return;
    const tilt = 1 - between(t, landed - 0.12, landed);
    const a = (tilt * Math.PI) / 2;
    const falling = i ? 16 * (1 - ease((t - from) / 0.1)) : 0;
    // Its lowest corner stays on what is under it, however far it is tipped up.
    layers.push({ color, y: LEVELS[i]! - T / 2 + (T / 2) * Math.cos(a) + R * Math.sin(a) + falling + apart * (i - 1), tilt, spin: -ease((landed - t) / (landed - from)) * Math.PI * 4, opacity });
  });
  return layers;
}

const flat = (color: Layer["color"], y: number, opacity = 1, x = 0): Layer => ({ color, x, y, tilt: 0, spin: 0, opacity });

function stack(u: number): Layer[] {
  const beat = Math.floor(u * 3) % 3;
  const t = u * 3 - Math.floor(u * 3);
  const color = (i: number) => COLORS[(i + beat) % 3]!;
  const sunk = between(t, 0.45, 0.95) * GAP;
  const down = Math.min(1, t / 0.62);
  // Falls, and lands with one small bounce.
  const fallen = down < 0.72 ? (down / 0.72) ** 2 : 1 - 0.07 * Math.sin(((down - 0.72) / 0.28) * Math.PI);
  return [flat(color(0), -GAP - sunk, 1 - between(t, 0.45, 0.9)), flat(color(1), -sunk), flat(color(2), GAP - sunk), flat(color(3), 2 * GAP + 30 * (1 - fallen) - sunk, between(t, 0, 0.22))].filter((l) => l.opacity > 0);
}

const fan = (u: number) => COLORS.map((color, i) => flat(color, LEVELS[i]!, 1, 11 * (i - 1) * (between(u, 0, 0.2) - between(u, 0.28, 0.5) - between(u, 0.5, 0.7) + between(u, 0.78, 1))));

const wave = (u: number) =>
  COLORS.map((color, i) => {
    const t = (((u - i * 0.09) % 1) + 1) % 1;
    return flat(color, LEVELS[i]! + 7 * (between(t, 0, 0.25) - between(t, 0.25, 0.5)));
  });

const MOTIONS = { spin, stack, fan, wave };

/** Every layer at a point of the loop (0 to 1), the lowest first, so one that rests on another is drawn over it. */
export const layersAt = (motion: MarkMotion, u: number): Layer[] => MOTIONS[motion](u);

const FACES = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
const PAINT = { green: ["#6FBB95", "#8AD595", "#158052"], purple: ["#602B56", "#8D3F7D", "#602B56"], blue: ["#6D95D2", "#4E7EA5", "#396991"] } as const;
/** A flat face's colours, from one side to the other. */
export const TOPS = { green: ["#AAF397", "#6FBB95"], purple: ["#B14F9D", "#6B3463"], blue: ["#3A9DEF", "#3A9DEF"] } as const;

const onScreen = ([x, y, z]: Point) => [x, z * IN - y * UP] as const;
const nearness = ([, y, z]: Point) => z * UP + y * IN;
const path = (points: (readonly [number, number])[]) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;

/** One layer as SVG, its far faces first. `id` names its gradients. */
export function layerSvg(layer: Layer, id: string): string {
  const a = (layer.tilt * Math.PI) / 2;
  const [ca, sa, cs, ss] = [Math.cos(a), Math.sin(a), Math.cos(layer.spin), Math.sin(layer.spin)];
  const corners: Point[] = [];
  for (const h of [T / 2, -T / 2])
    for (const [px, pz] of [[0, R], [R, 0], [0, -R], [-R, 0]] as const) {
      const z = h * sa + pz * ca;
      corners.push([px * cs + z * ss + (layer.x ?? 0), h * ca - pz * sa + layer.y, z * cs - px * ss]);
    }
  const faces = FACES.map((face, i) => {
    const points = face.map((k) => corners[k]!);
    const middle = points.reduce<Point>((m, p) => [m[0] + p[0] / 4, m[1] + p[1] / 4, m[2] + p[2] / 4], [0, 0, 0]);
    return { flat: i < 2, points: points.map(onScreen), middle, front: nearness([middle[0] - (layer.x ?? 0), middle[1] - layer.y, middle[2]]) > 0 };
  }).sort((p, q) => nearness(p.middle) - nearness(q.middle));
  const [left, right, edge] = PAINT[layer.color];
  const drawn = faces.map(({ flat, points, middle, front }) => {
    const face = `<path d="${path(points)}" fill="${flat ? `url(#${id}-${layer.color})` : middle[0] < (layer.x ?? 0) ? left : right}" fill-opacity="${front ? (flat ? 0.78 : 0.85) : 0.22}" stroke="${edge}" stroke-width="0.6" stroke-linejoin="round"/>`;
    if (!flat || !front) return face;
    const [mx, my] = onScreen(middle);
    return `${face}<path d="${path(points.map(([x, y]) => [mx + (x - mx) * 0.955, my + (y - my) * 0.955] as const))}" fill="none" stroke="currentColor" stroke-opacity="0.4" stroke-width="0.5"/>`;
  });
  return `<g opacity="${layer.opacity.toFixed(3)}">${drawn.join("")}</g>`;
}
