import type { Primitive } from "./figure.js";
import { type Mat4, type Vec3, alignY, chain, identity, length, rotateX, rotateY, rotateZ, scale, sub, translate } from "./math.js";
import { hash } from "./math.js";
import type { Look, Prop } from "./schema.js";

/** A prop's parts: unit primitives like a character's, each with a colour of its own. */
export interface SetPart {
  primitive: Primitive;
  matrix: Mat4;
  color: string;
  /** Lit from inside (a lamp, a fire, a crystal). */
  glow?: boolean;
}

const TRUNK = "#8a5a3b";
const LEAF = "#5f9e4a";

export function propParts(prop: Prop, palette: string[], index: number): SetPart[] {
  const s = prop.scale;
  const tint = prop.color ?? palette[Math.floor(hash(prop.kind, index) * palette.length)] ?? "#cccccc";
  // Places people use face the front, where the cast stands; the rest of the set turns any way.
  const facing = FACES_FRONT.has(prop.kind) ? 0 : hash(prop.kind, index + 9) * Math.PI * 2;
  const base = chain(translate([prop.at[0], 0, prop.at[1]]), rotateY(facing), scale([s, s, s]));
  return partsOf(prop.kind, base, tint, prop.color);
}

/** A car or a boat that carries a character, facing +z (the way a character walks at yaw 0), at the origin. */
export function rideParts(kind: "car" | "boat", color: string): SetPart[] {
  return partsOf(kind === "car" ? "ride-car" : "ride-boat", identity(), color, color);
}

const FACES_FRONT = new Set<Prop["kind"]>(["garden", "table", "stall", "desk", "gym", "car", "roadwork", "fountain", "roads"]);

function partsOf(kind: Prop["kind"] | "ride-car" | "ride-boat", base: Mat4, tint: string, own: string | undefined): SetPart[] {
  const prop = { kind, color: own };
  const out: SetPart[] = [];
  const sphere = (at: Vec3, r: Vec3, color: string, glow?: boolean) => out.push({ primitive: "sphere", matrix: chain(base, translate(at), scale(r)), color, ...(glow ? { glow } : {}) });
  const box = (at: Vec3, size: Vec3, color: string, extra?: Mat4) => out.push({ primitive: "cube", matrix: chain(base, translate(at), extra ?? scale([1, 1, 1]), scale(size)), color });
  const rod = (from: Vec3, to: Vec3, r: number, color: string, kind: "cylinder" | "cone" = "cylinder", glow?: boolean) => {
    const d = sub(to, from);
    out.push({ primitive: kind, matrix: chain(base, translate(from), alignY(d), scale([r, length(d), r])), color, ...(glow ? { glow } : {}) });
  };
  switch (prop.kind) {
    case "tree":
      rod([0, 0, 0], [0, 1.1, 0], 0.12, TRUNK);
      sphere([0, 1.45, 0], [0.62, 0.55, 0.62], prop.color ?? LEAF);
      sphere([0.3, 1.2, 0.1], [0.38, 0.34, 0.38], prop.color ?? LEAF);
      break;
    case "pine":
      rod([0, 0, 0], [0, 0.5, 0], 0.1, TRUNK);
      for (const [y, r] of [[0.35, 0.65], [0.85, 0.5], [1.3, 0.35]] as const) rod([0, y, 0], [0, y + 0.75, 0], r, prop.color ?? "#3f7d4f", "cone");
      break;
    case "rock":
      sphere([0, 0.15, 0], [0.5, 0.32, 0.42], prop.color ?? "#9a9a9a");
      break;
    case "house":
      box([0, 0.45, 0], [1.1, 0.9, 0.9], prop.color ?? "#f1e3c8");
      out.push({ primitive: "cone", matrix: chain(base, translate([0, 0.9, 0]), rotateY(Math.PI / 4), scale([0.95, 0.6, 0.95])), color: tint });
      box([0, 0.25, 0.46], [0.25, 0.45, 0.04], "#6b4f3a");
      break;
    case "lamp":
      rod([0, 0, 0], [0, 1.5, 0], 0.04, "#3a3a46");
      sphere([0, 1.58, 0], [0.13, 0.13, 0.13], "#ffe08a", true);
      break;
    case "mushroom":
      rod([0, 0, 0], [0, 0.35, 0], 0.09, "#f4ead5");
      sphere([0, 0.38, 0], [0.32, 0.2, 0.32], prop.color ?? "#d64545");
      break;
    case "cactus":
      rod([0, 0, 0], [0, 1, 0], 0.18, prop.color ?? "#4f8f4a");
      sphere([0, 1, 0], [0.18, 0.18, 0.18], prop.color ?? "#4f8f4a");
      rod([0, 0.5, 0], [0.38, 0.75, 0], 0.11, prop.color ?? "#4f8f4a");
      break;
    case "crystal":
      rod([0, 0, 0], [0, 0.9, 0], 0.22, prop.color ?? "#a78bfa", "cone", true);
      rod([0.22, 0, 0.05], [0.4, 0.5, 0.1], 0.12, prop.color ?? "#a78bfa", "cone", true);
      break;
    case "cloud":
      for (const [x, r] of [[-0.45, 0.35], [0, 0.48], [0.45, 0.33]] as const) sphere([x, 3.4, 0], [r, r * 0.8, r], "#ffffff");
      break;
    case "fence":
      for (const x of [-0.6, 0, 0.6]) box([x, 0.3, 0], [0.08, 0.6, 0.08], prop.color ?? "#c8a27a");
      box([0, 0.42, 0], [1.3, 0.08, 0.05], prop.color ?? "#c8a27a");
      box([0, 0.2, 0], [1.3, 0.08, 0.05], prop.color ?? "#c8a27a");
      break;
    case "tent":
      out.push({ primitive: "cone", matrix: chain(base, rotateY(Math.PI / 4), scale([0.8, 0.9, 0.8])), color: tint });
      break;
    case "campfire":
      rod([-0.25, 0.05, 0], [0.25, 0.05, 0], 0.06, TRUNK);
      rod([0, 0.05, -0.25], [0, 0.05, 0.25], 0.06, TRUNK);
      rod([0, 0.05, 0], [0, 0.5, 0], 0.16, "#ff8c42", "cone", true);
      break;
    case "planet":
      sphere([0, 3, 0], [0.6, 0.6, 0.6], tint);
      out.push({ primitive: "cylinder", matrix: chain(base, translate([0, 3, 0]), rotateY(0.4), chain(alignY([0.3, 1, 0.1])), scale([1, 0.02, 1])), color: "#f2e9e4" });
      break;
    case "coral":
      for (const [x, z, h] of [[0, 0, 0.7], [0.2, 0.1, 0.5], [-0.18, 0.05, 0.45]] as const) rod([x, 0, z], [x * 1.6, h, z], 0.07, prop.color ?? "#ff7f7f");
      break;
    case "pumpkin":
      sphere([0, 0.22, 0], [0.34, 0.24, 0.34], prop.color ?? "#f28c28");
      rod([0, 0.42, 0], [0.03, 0.55, 0], 0.035, "#4f6d3a");
      break;
    case "crate":
      box([0, 0.25, 0], [0.5, 0.5, 0.5], prop.color ?? "#b98b5e");
      break;
    case "flower":
      rod([0, 0, 0], [0, 0.35, 0], 0.02, LEAF);
      sphere([0, 0.38, 0], [0.08, 0.08, 0.08], tint);
      break;
    case "snowman":
      sphere([0, 0.3, 0], [0.32, 0.3, 0.32], "#ffffff");
      sphere([0, 0.72, 0], [0.22, 0.21, 0.22], "#ffffff");
      rod([0, 0.73, 0.18], [0, 0.73, 0.38], 0.04, "#f28c28", "cone");
      break;
    case "tower":
      rod([0, 0, 0], [0, 2.2, 0], 0.35, prop.color ?? "#d8d2c4");
      rod([0, 2.2, 0], [0, 2.9, 0], 0.45, tint, "cone");
      break;
    case "boat":
      box([0, 0.15, 0], [1, 0.3, 0.45], prop.color ?? "#a0522d");
      rod([0, 0.3, 0], [0, 1.2, 0], 0.03, "#5a3a22");
      out.push({ primitive: "cone", matrix: chain(base, translate([0.15, 0.4, 0]), scale([0.35, 0.75, 0.02])), color: "#f8f5ec" });
      break;
    case "garden":
      // A raised bed of soil with rows of sprouts and two flowers.
      box([0, 0.12, 0], [1.5, 0.24, 0.8], "#8a5a3b");
      box([0, 0.25, 0], [1.38, 0.04, 0.68], "#5b3b26");
      for (const x of [-0.5, -0.17, 0.17, 0.5]) for (const z of [-0.18, 0.18]) sphere([x, 0.33, z], [0.09, 0.1, 0.09], LEAF);
      sphere([-0.55, 0.45, 0.2], [0.07, 0.07, 0.07], own ?? "#ff6b9a");
      sphere([0.55, 0.45, -0.2], [0.07, 0.07, 0.07], "#ffd166");
      break;
    case "table":
      // A picnic table with plates.
      box([0, 0.42, 0], [1.4, 0.06, 0.7], own ?? "#c8a27a");
      for (const x of [-0.55, 0.55]) for (const z of [-0.25, 0.25]) box([x, 0.2, z], [0.07, 0.4, 0.07], "#8a5a3b");
      for (const x of [-0.35, 0.35]) sphere([x, 0.47, 0], [0.16, 0.025, 0.16], "#f8f5ec");
      sphere([0, 0.52, 0], [0.11, 0.09, 0.11], "#ff8c42");
      break;
    case "stall":
      // A market stall: a counter, two posts, a striped awning, crates of goods.
      box([0, 0.35, 0], [1.4, 0.7, 0.5], own ?? "#e9d8a6");
      for (const x of [-0.65, 0.65]) rod([x, 0.7, -0.2], [x, 1.5, -0.2], 0.04, "#6b4f3a");
      for (const [i, x] of [-0.52, -0.17, 0.17, 0.52].entries()) box([x, 1.52, 0], [0.35, 0.06, 0.8], i % 2 ? "#ffffff" : tint);
      for (const [x, c] of [[-0.4, "#ef476f"], [0, "#ffd166"], [0.4, "#06d6a0"]] as const) sphere([x, 0.78, 0.05], [0.13, 0.1, 0.13], c);
      break;
    case "desk":
      // A low desk with a laptop open on it.
      box([0, 0.3, 0], [1.1, 0.06, 0.55], own ?? "#b98b5e");
      for (const x of [-0.48, 0.48]) box([x, 0.15, 0], [0.06, 0.3, 0.5], "#8a5a3b");
      box([0, 0.35, 0.05], [0.42, 0.02, 0.28], "#3a3a46");
      out.push({ primitive: "cube", matrix: chain(base, translate([0, 0.48, -0.1]), rotateX(-0.25), scale([0.42, 0.28, 0.02])), color: "#4cc9f0", glow: true });
      break;
    case "gym":
      // A mat, a bar with weights, and a ball.
      box([0, 0.02, 0], [1.3, 0.04, 0.75], own ?? "#4cc9f0");
      rod([-0.55, 0.12, 0.25], [0.55, 0.12, 0.25], 0.03, "#5a5a66");
      for (const x of [-0.5, 0.5]) rod([x, 0.12, 0.25], [x + (x > 0 ? 0.08 : -0.08), 0.12, 0.25], 0.12, "#2b2d42");
      sphere([0.45, 0.2, -0.2], [0.2, 0.2, 0.2], "#ef476f");
      break;
    case "fountain":
      // A stone basin with water, a column and a bowl that spills over.
      rod([0, 0, 0], [0, 0.3, 0], 0.9, "#c9c2b5");
      rod([0, 0.3, 0], [0, 0.32, 0], 0.78, own ?? "#6fb7d9");
      rod([0, 0.3, 0], [0, 0.95, 0], 0.1, "#c9c2b5");
      sphere([0, 0.98, 0], [0.38, 0.1, 0.38], "#c9c2b5");
      sphere([0, 1.06, 0], [0.3, 0.05, 0.3], own ?? "#6fb7d9");
      sphere([0, 1.2, 0], [0.08, 0.16, 0.08], "#bfe9ff", true);
      for (const [x, z] of [[0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]] as const) sphere([x * 1.3, 0.55, z * 1.3], [0.05, 0.22, 0.05], "#bfe9ff");
      break;
    case "roads": {
      // Laid flat on the ground, a hair above it. Local z 0 is the main street; the side street runs back to a square.
      const asphalt = "#5a5c63";
      box([0, 0.012, 0], [15.4, 0.024, 1.3], asphalt);
      for (const z of [-0.9, 0.9]) box([0, 0.018, z], [15.4, 0.036, 0.5], "#d6cfc1");
      for (let x = -7; x <= 7; x += 1) if (Math.abs(x) > 0.6) box([x, 0.027, 0], [0.5, 0.006, 0.08], "#f4f1e8");
      box([0, 0.012, -2.9], [0.9, 0.024, 3.3], asphalt);
      rod([0, 0, -4.5], [0, 0.03, -4.5], 1.75, "#ddd5c6");
      rod([0, 0, -4.5], [0, 0.034, -4.5], 1.2, "#cdc3b1");
      // A zebra crossing where the agents cross to the places across the street.
      for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) box([x, 0.028, 0], [0.14, 0.006, 1.1], "#f4f1e8");
      break;
    }
    case "roadwork":
      // Something is broken here: a striped barrier, two cones and a sign, until an agent gets it working again.
      for (const x of [-0.45, 0.45]) rod([x, 0, 0], [x, 0.55, 0], 0.035, "#3a3a46");
      for (const [i, x] of [-0.36, -0.12, 0.12, 0.36].entries()) box([x, 0.45, 0], [0.24, 0.14, 0.05], i % 2 ? "#ffffff" : "#ff7a1a");
      for (const x of [-0.75, 0.75]) {
        rod([x, 0, 0.15], [x, 0.4, 0.15], 0.13, "#ff7a1a", "cone");
        rod([x, 0.17, 0.15], [x, 0.23, 0.15], 0.085, "#ffffff");
        box([x, 0.02, 0.15], [0.3, 0.04, 0.3], "#ff7a1a");
      }
      rod([0, 0, -0.25], [0, 0.7, -0.25], 0.03, "#3a3a46");
      out.push({ primitive: "cube", matrix: chain(base, translate([0, 0.82, -0.25]), rotateZ(Math.PI / 4), scale([0.26, 0.26, 0.03])), color: "#ffd23f" });
      break;
    case "pond":
      // Still water with reeds at its edge.
      out.push({ primitive: "cylinder", matrix: chain(base, translate([0, 0.02, 0]), scale([2.1, 0.04, 1.5])), color: own ?? "#6fb7d9" });
      for (const [x, z] of [[-1.8, 0.6], [-1.7, 0.85], [1.9, -0.4]] as const) rod([x, 0, z], [x * 1.02, 0.6, z], 0.025, "#6a8f3a");
      break;
    case "car":
    case "ride-car":
      // A small round car, long along z.
      box([0, 0.28, 0], [0.75, 0.3, 1.35], tint);
      box([0, 0.5, -0.12], [0.62, 0.26, 0.65], tint);
      box([0, 0.52, 0.2], [0.56, 0.18, 0.02], "#cfe8ff");
      for (const x of [-0.38, 0.38]) for (const z of [-0.42, 0.42]) out.push({ primitive: "cylinder", matrix: chain(base, translate([x, 0.16, z]), rotateZ(Math.PI / 2), scale([0.17, 0.1, 0.17])), color: "#2b2d42" });
      for (const x of [-0.24, 0.24]) sphere([x, 0.32, 0.68], [0.07, 0.07, 0.03], "#ffe08a", true);
      break;
    case "ride-boat":
      // A rowing boat with two oars, long along z.
      box([0, 0.12, 0], [0.6, 0.24, 1.25], tint);
      box([0, 0.22, 0], [0.48, 0.04, 1.1], "#8a5a3b");
      for (const x of [-1, 1]) rod([x * 0.25, 0.3, 0], [x * 0.75, 0.02, 0.1], 0.025, "#c8a27a");
      break;
  }
  return out;
}

/** Props in the voxel look become blocks the size of what they replace (figures already are, in `figureParts`). */
export function voxelFix(primitive: Primitive, look: Look, m: Mat4): Mat4 {
  if (look !== "voxel" || primitive === "cube") return m;
  const fix = primitive === "sphere" ? [1.7, 0, 0, 0, 0, 1.7, 0, 0, 0, 0, 1.7, 0, 0, 0, 0, 1] : [1.6, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1.6, 0, 0, 0.5, 0, 1];
  return chain(m, fix);
}
