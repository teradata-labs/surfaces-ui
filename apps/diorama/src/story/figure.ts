import type { Character, Look } from "./schema.js";
import { type Mat4, type Vec3, add, alignY, chain, length, mul, rotateX, rotateY, rotateZ, scale, sub, translate } from "./math.js";

/**
 * A character as a list of unit primitives, each placed by one matrix. The stage draws exactly these and the print
 * step unions exactly these, so the figurine is the character on screen, pose and all.
 *
 * Unit primitives: a sphere of radius 1 at the origin; a cylinder and a cone of radius 1 from y = 0 to y = 1; a cube
 * of side 1 centred on the origin.
 */
export type Primitive = "sphere" | "cylinder" | "cone" | "cube";
export type PaintRole = "body" | "head" | "accent" | "eyes";

export interface Part {
  name: string;
  primitive: Primitive;
  matrix: Mat4;
  paint: PaintRole;
  /** The smallest thickness of this part in scene units, for the print checks. */
  thickness: number;
}

export interface Limb {
  /** Forward swing in radians (positive moves the hand or foot forward). */
  swing: number;
  /** Raise outwards in radians (π holds an arm straight up). */
  raise: number;
}

export interface Pose {
  x: number;
  z: number;
  lift: number;
  yaw: number;
  /** Forward tilt of the whole body in radians. */
  lean: number;
  /** Vertical squash and stretch; 1 is rest. */
  squash: number;
  armL: Limb;
  armR: Limb;
  legL: number;
  legR: number;
  headYaw: number;
  headTilt: number;
  /** 0 standing, 1 sitting. */
  sit: number;
}

export const REST_POSE: Pose = {
  x: 0, z: 0, lift: 0, yaw: 0, lean: 0, squash: 1,
  armL: { swing: 0, raise: 0.25 }, armR: { swing: 0, raise: 0.25 },
  legL: 0, legR: 0, headYaw: 0, headTilt: 0, sit: 0,
};

/** The sizes every part is derived from; exported so the print checks can explain themselves. */
export function proportions(character: Character) {
  const b = character.body;
  const H = b.height;
  const legLen = 0.24 * H * b.limbLength;
  const torsoH = 0.4 * H;
  const torsoR = 0.19 * b.width * Math.sqrt(H);
  const headR = 0.2 * b.headSize * Math.sqrt(H);
  const limbR = 0.05 * b.limbThickness * Math.sqrt(b.width * H);
  const armLen = 0.3 * H * b.limbLength;
  return { H, legLen, torsoH, torsoR, headR, limbR, armLen, hip: legLen + limbR * 0.5, neck: legLen + limbR * 0.5 + torsoH };
}

/** The parts of a character in a pose, in world space. */
export function figureParts(character: Character, pose: Pose, look: Look): Part[] {
  const b = character.body;
  const p = proportions(character);
  const parts: Part[] = [];
  const voxel = look === "voxel";
  const paper = look === "paper";

  const root = chain(
    translate([pose.x, pose.lift - pose.sit * p.legLen * 0.85, pose.z]),
    rotateY(pose.yaw),
    rotateX(pose.lean),
    scale([1, pose.squash, paper ? 0.45 : 1]),
  );
  const put = (name: string, primitive: Primitive, local: Mat4, paint: PaintRole, thickness: number) => {
    parts.push({ name, primitive: voxel && primitive !== "cube" ? "cube" : primitive, matrix: chain(root, local, voxel && primitive === "sphere" ? scale([1.7, 1.7, 1.7]) : voxel && primitive !== "cube" ? chain(translate([0, 0.5, 0]), scale([1.6, 1, 1.6])) : identityLike()), paint, thickness });
  };
  const sphere = (name: string, at: Vec3, radii: Vec3, paint: PaintRole, extra?: Mat4) =>
    put(name, "sphere", chain(translate(at), extra ?? identityLike(), scale(radii)), paint, 2 * Math.min(...radii));
  const rod = (name: string, from: Vec3, to: Vec3, r: number, paint: PaintRole, kind: "cylinder" | "cone" = "cylinder") => {
    const d = sub(to, from);
    put(name, kind, chain(translate(from), alignY(d), scale([r, length(d), r])), paint, kind === "cone" ? r * 0.8 : 2 * r);
  };
  const capsule = (name: string, from: Vec3, to: Vec3, r: number, paint: PaintRole) => {
    rod(name, from, to, r, paint);
    sphere(`${name} end`, to, [r, r, r], paint);
    sphere(`${name} joint`, from, [r, r, r], paint);
  };
  const box = (name: string, at: Vec3, size: Vec3, paint: PaintRole, extra?: Mat4) =>
    put(name, "cube", chain(translate(at), extra ?? identityLike(), scale(size)), paint, Math.min(...size));

  // Legs: from the hips, swung forward; when sitting they point straight ahead.
  const legX = p.torsoR * 0.5;
  for (const [side, swing] of [[1, pose.legL], [-1, pose.legR]] as const) {
    const angle = swing + pose.sit * 1.45;
    const hip: Vec3 = [side * legX, p.hip, 0];
    const foot = add(hip, [0, -Math.cos(angle) * (p.legLen - p.limbR * 0.5), Math.sin(angle) * (p.legLen - p.limbR * 0.5)]);
    capsule(side > 0 ? "left leg" : "right leg", hip, foot, p.limbR * 1.1, "body");
    sphere(side > 0 ? "left foot" : "right foot", add(foot, [0, -p.limbR * 0.2, p.limbR * 0.6]), [p.limbR * 1.5, p.limbR * 0.9, p.limbR * 1.9], "accent");
  }

  // Torso.
  const mid: Vec3 = [0, p.hip + p.torsoH / 2, 0];
  const w = p.torsoR;
  if (b.shape === "block") box("torso", mid, [w * 2, p.torsoH + w * 0.6, w * 1.6], "body");
  else if (b.shape === "round") sphere("torso", mid, [w * 1.25, p.torsoH * 0.62, w * 1.15], "body");
  else if (b.shape === "pear") {
    sphere("torso", add(mid, [0, -p.torsoH * 0.12, 0]), [w * 1.35, p.torsoH * 0.5, w * 1.25], "body");
    sphere("chest", add(mid, [0, p.torsoH * 0.22, 0]), [w * 0.95, p.torsoH * 0.38, w * 0.9], "body");
  } else capsule("torso", [0, p.hip + w * 0.6, 0], [0, p.neck - w * 0.5, 0], w, "body");

  // Arms: from the shoulders, raised outwards then swung forwards.
  const shoulderY = p.neck - p.limbR * 2.2;
  const shoulderX = (b.shape === "block" ? w : b.shape === "round" ? w * 1.1 : w * 0.9) + p.limbR * 0.2;
  for (const [side, limb] of [[1, pose.armL], [-1, pose.armR]] as const) {
    const shoulder: Vec3 = [side * shoulderX, shoulderY, 0];
    const dir = apply3(chain(rotateX(-limb.swing), rotateZ(side * limb.raise)), [0, -1, 0]);
    const hand = add(shoulder, mul(dir, p.armLen));
    capsule(side > 0 ? "left arm" : "right arm", shoulder, hand, p.limbR, "body");
    sphere(side > 0 ? "left hand" : "right hand", hand, [p.limbR * 1.45, p.limbR * 1.45, p.limbR * 1.45], "head");
  }

  // Accessories on the body sit against its back, wherever the shape puts it.
  const back = b.shape === "block" ? w * 0.8 : (voxel ? 0.8 : 1) * (b.shape === "round" ? w * 1.1 : b.shape === "pear" ? w * 1.2 : w);
  if (b.accessory === "scarf") rod("scarf", [0, p.neck - p.limbR * 2.5, 0], [0, p.neck + p.limbR * 0.6, 0], w * 0.95, "accent");
  if (b.accessory === "backpack") box("backpack", [0, p.hip + p.torsoH * 0.55, -back - w * 0.3], [w * 1.4, p.torsoH * 0.7, w * 0.8], "accent");
  if (b.accessory === "cape") box("cape", [0, p.hip + p.torsoH * 0.45, -back * 0.97], [w * 1.9, p.torsoH * 1.05, 0.03], "accent", rotateX(-0.12));
  if (b.tail === "short") sphere("tail", [0, p.hip + p.limbR, -back - w * 0.1], [w * 0.35, w * 0.35, w * 0.35], "accent");
  if (b.tail === "long") capsule("tail", [0, p.hip + p.limbR, -back * 0.8], [0, p.hip + p.torsoH * 0.5, -back - w * 1.1], p.limbR * 0.8, "body");

  // Head and everything on it turn about the neck.
  const r = p.headR;
  const headRoot = chain(translate([0, p.neck, 0]), rotateY(pose.headYaw), rotateX(pose.headTilt));
  const at = (v: Vec3): Vec3 => apply3(headRoot, v);
  const turn = chain(rotateY(pose.headYaw), rotateX(pose.headTilt));
  rod("neck", [0, p.neck - p.limbR * 2, 0], at([0, r * 0.3, 0]), p.limbR * 1.3, "head");
  const c: Vec3 = [0, r * 0.88, 0];
  if (b.headShape === "square") box("head", at(c), [r * 1.9, r * 1.75, r * 1.75], "head", turn);
  else if (b.headShape === "egg") sphere("head", at(c), [r * 0.9, r * 1.12, r * 0.92], "head", turn);
  else sphere("head", at(c), [r, r * 0.95, r * 0.97], "head", turn);

  const front = b.headShape === "square" ? r * 0.86 : r * 0.82;
  const eyeR = 0.13 * r * b.eyeSize * (b.eyes === "dot" ? 0.65 : 1);
  if (b.eyes === "visor") box("visor", at([0, c[1] + r * 0.12, front]), [r * 1.3, r * 0.32, r * 0.3], "eyes", turn);
  else
    for (const side of [1, -1]) {
      const squint: Vec3 = b.eyes === "sleepy" ? [eyeR, eyeR * 0.45, eyeR * 0.9] : [eyeR, eyeR * 1.15, eyeR * 0.9];
      sphere(side > 0 ? "left eye" : "right eye", at([side * r * 0.36, c[1] + r * 0.12, front]), squint, "eyes", turn);
    }

  const top = c[1] + r * 0.9;
  const ear = (side: number): Vec3 => [side * r * 0.62, top - r * 0.2, 0];
  if (b.ears === "cat") for (const s of [1, -1]) rod(s > 0 ? "left ear" : "right ear", at(ear(s)), at(add(ear(s), [s * r * 0.15, r * 0.55, 0])), r * 0.28, "head", "cone");
  if (b.ears === "pointy") for (const s of [1, -1]) rod(s > 0 ? "left ear" : "right ear", at([s * r * 0.8, c[1] + r * 0.2, 0]), at([s * r * 1.5, c[1] + r * 0.5, 0]), r * 0.2, "head", "cone");
  if (b.ears === "bear") for (const s of [1, -1]) sphere(s > 0 ? "left ear" : "right ear", at(ear(s)), [r * 0.3, r * 0.3, r * 0.2], "accent", turn);
  if (b.ears === "bunny") for (const s of [1, -1]) capsule(s > 0 ? "left ear" : "right ear", at(ear(s * 0.6)), at([s * r * 0.5, top + r * 0.95, -r * 0.1]), r * 0.15, "head");
  if (b.ears === "antenna") {
    rod("antenna", at([0, top - r * 0.1, 0]), at([0, top + r * 0.6, 0]), r * 0.06, "accent");
    sphere("antenna tip", at([0, top + r * 0.65, 0]), [r * 0.15, r * 0.15, r * 0.15], "accent");
  }

  if (b.hat === "beanie") sphere("hat", at([0, c[1] + r * 0.35, 0]), [r * 1.04, r * 0.75, r * 1.02], "accent", turn);
  if (b.hat === "helmet") sphere("hat", at([0, c[1] + r * 0.1, -r * 0.05]), [r * 1.1, r * 1.05, r * 1.06], "accent", turn);
  if (b.hat === "wizard") {
    rod("hat brim", at([0, top - r * 0.12, 0]), at([0, top - r * 0.02, 0]), r * 1.25, "accent");
    rod("hat", at([0, top - r * 0.1, 0]), at([0, top + r * 1.3, -r * 0.15]), r * 0.75, "accent", "cone");
  }
  if (b.hat === "crown") rod("hat", at([0, top - r * 0.15, 0]), at([0, top + r * 0.3, 0]), r * 0.6, "accent");
  if (b.hat === "cap") {
    sphere("hat", at([0, c[1] + r * 0.45, 0]), [r * 1.02, r * 0.55, r * 1.0], "accent", turn);
    box("hat brim", at([0, c[1] + r * 0.35, r * 0.95]), [r * 1.1, r * 0.08, r * 0.7], "accent", turn);
  }
  if (b.hat === "bow") for (const s of [1, -1]) sphere("bow", at([s * r * 0.28, top - r * 0.05, 0]), [r * 0.3, r * 0.2, r * 0.15], "accent", turn);

  return parts;
}

function identityLike(): Mat4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function apply3(m: Mat4, [x, y, z]: Vec3): Vec3 {
  return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
}

/** How tall the character stands at rest, in scene units. */
export function standingHeight(character: Character): number {
  const p = proportions(character);
  return p.neck + p.headR * 1.85;
}
