import type { Primitive } from "./figure.js";
import { type Mat4, type Vec3, alignY, chain, length, rotateY, scale, sub, translate } from "./math.js";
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
  const base = chain(translate([prop.at[0], 0, prop.at[1]]), rotateY(hash(prop.kind, index + 9) * Math.PI * 2), scale([s, s, s]));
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
  }
  return out;
}

/** Props in the voxel look become blocks the size of what they replace (figures already are, in `figureParts`). */
export function voxelFix(primitive: Primitive, look: Look, m: Mat4): Mat4 {
  if (look !== "voxel" || primitive === "cube") return m;
  const fix = primitive === "sphere" ? [1.7, 0, 0, 0, 0, 1.7, 0, 0, 0, 0, 1.7, 0, 0, 0, 0, 1] : [1.6, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1.6, 0, 0, 0.5, 0, 1];
  return chain(m, fix);
}
