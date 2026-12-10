import type { ManifoldToplevel, Manifold as ManifoldSolid, Mat4 as ManifoldMat4 } from "manifold-3d";
import { type PaintRole, type Pose, REST_POSE, figureParts } from "../story/figure.js";
import { type Mat4, apply, chain, rotateX, scale, translate } from "../story/math.js";
import type { Character, Look } from "../story/schema.js";

/**
 * A character as a figurine: its parts (the same ones the stage draws) unioned into one watertight solid with
 * Manifold, stood on a base, turned Z-up and scaled to millimetres. Each triangle remembers which part of the
 * character it came from, so a multi-colour 3MF can paint it.
 */

export type PrintProcess = "fdm" | "resin";
export type Paint = PaintRole | "base";

export interface PrintOptions {
  /** Height of the figurine, base included, in millimetres. */
  heightMm: number;
  base: "round" | "none";
  process: PrintProcess;
  /** Build volume of the printer in millimetres (x, y, z). */
  bed: [number, number, number];
  /** Curve smoothness: segments around a full circle. */
  segments: number;
}

export const DEFAULT_PRINT: PrintOptions = { heightMm: 80, base: "round", process: "fdm", bed: [220, 220, 250], segments: 32 };

/** The thinnest wall each process can hold, in millimetres. */
export const MIN_WALL: Record<PrintProcess, number> = { fdm: 1.2, resin: 0.6 };

export interface FigurineMesh {
  /** x, y, z per vertex, millimetres, Z up, standing on z = 0. */
  positions: Float32Array;
  /** Three vertex indices per triangle. */
  indices: Uint32Array;
  /** One paint per triangle. */
  paints: Paint[];
  colors: Record<Paint, string>;
}

export type PrintLevel = "ok" | "warn" | "error";
export interface PrintCheck {
  id: string;
  level: PrintLevel;
  message: string;
}

export interface Figurine {
  mesh: FigurineMesh;
  checks: PrintCheck[];
  size: [number, number, number];
  volumeCm3: number;
  /** Millimetres per scene unit. */
  scale: number;
}

let loading: Promise<ManifoldToplevel> | undefined;

/** Loads Manifold's WebAssembly once. In a browser pass the wasm file's address; Node finds it itself. */
export function loadManifold(wasmUrl?: string): Promise<ManifoldToplevel> {
  loading ??= import("manifold-3d").then(async ({ default: Module }) => {
    const wasm = await Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
    wasm.setup();
    return wasm;
  });
  return loading;
}

const asManifold = (m: Mat4) => m as unknown as ManifoldMat4;

/** Builds the figurine and checks it. Frees every WebAssembly object it makes. */
export function buildFigurine(wasm: ManifoldToplevel, character: Character, look: Look, options: PrintOptions = DEFAULT_PRINT, pose: Pose = REST_POSE): Figurine {
  const { Manifold } = wasm;
  const made: ManifoldSolid[] = [];
  const keep = <T extends ManifoldSolid>(m: T): T => {
    made.push(m);
    return m;
  };
  try {
    // Stand the character where it is, facing forward, so the print does not depend on where the story left it.
    const centred: Pose = { ...pose, x: 0, z: 0, yaw: 0, lift: 0 };
    const parts = figureParts(character, centred, look);
    const segments = look === "lowpoly" ? 8 : options.segments;
    const paintOf = new Map<number, Paint>();
    const thinParts: { name: string; thickness: number }[] = [];
    const solids: ManifoldSolid[] = [];
    let minY = Infinity;
    let reach = 0;
    for (const part of parts) {
      const unit =
        part.primitive === "sphere" ? keep(Manifold.sphere(1, segments))
        : part.primitive === "cube" ? keep(Manifold.cube([1, 1, 1], true))
        : keep(Manifold.cylinder(1, 1, part.primitive === "cone" ? 0 : 1, segments).transform(asManifold(rotateX(-Math.PI / 2))));
      made.push(unit);
      const placed = keep(unit.transform(asManifold(part.matrix)).asOriginal());
      paintOf.set(placed.originalID(), part.paint);
      solids.push(placed);
      thinParts.push({ name: part.name.replace(/ (end|joint)$/, ""), thickness: part.thickness });
      for (const corner of [[-1, -1, -1], [1, 1, 1], [-1, 1, 1], [1, -1, -1]] as const) {
        const p = apply(part.matrix, [corner[0], corner[1], corner[2]]);
        if (part.primitive !== "sphere") minY = Math.min(minY, p[1]);
        reach = Math.max(reach, Math.hypot(p[0], p[2]));
      }
    }
    // The lowest point of the body proper (spheres reach below their centre by their radius).
    const body = keep(Manifold.union(solids));
    const box = body.boundingBox();
    minY = box.min[1];
    const footprint = Math.max(Math.abs(box.min[0]), Math.abs(box.max[0]), Math.abs(box.min[2]), Math.abs(box.max[2]));
    let whole = body;
    let baseThickness = 0;
    if (options.base === "round") {
      baseThickness = 0.07;
      const radius = Math.max(footprint * 0.75, 0.35);
      const disc = keep(
        keep(Manifold.cylinder(1, 1, 1, Math.max(segments, 48)).transform(asManifold(rotateX(-Math.PI / 2))))
          .transform(asManifold(chain(translate([0, minY - baseThickness + 0.015, 0]), scale([radius, baseThickness, radius]))))
          .asOriginal(),
      );
      paintOf.set(disc.originalID(), "base");
      whole = keep(Manifold.union([body, disc]));
    }
    const bottom = whole.boundingBox().min[1];
    const top = whole.boundingBox().max[1];
    const mmPerUnit = options.heightMm / (top - bottom);
    // Y-up scene to Z-up printer, standing on z = 0, in millimetres.
    const toPrinter = chain(scale([mmPerUnit, mmPerUnit, mmPerUnit]), rotateX(Math.PI / 2), translate([0, -bottom, 0]));
    const printed = keep(whole.transform(asManifold(toPrinter)));
    void reach;

    const mesh = printed.getMesh();
    const positions = new Float32Array(mesh.numVert * 3);
    for (let v = 0; v < mesh.numVert; v++) for (let k = 0; k < 3; k++) positions[v * 3 + k] = mesh.vertProperties[v * mesh.numProp + k]!;
    const indices = new Uint32Array(mesh.triVerts);
    const triangles = indices.length / 3;
    const paints: Paint[] = new Array(triangles).fill("body");
    const runIndex = mesh.runIndex;
    const runOriginalID = mesh.runOriginalID;
    if (runIndex && runOriginalID)
      for (let r = 0; r < runOriginalID.length; r++) {
        const paint = paintOf.get(runOriginalID[r]!) ?? "body";
        for (let t = runIndex[r]! / 3; t < runIndex[r + 1]! / 3; t++) paints[t] = paint;
      }

    const bb = printed.boundingBox();
    const size: [number, number, number] = [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]];
    const volumeCm3 = printed.volume() / 1000;
    const pieces = printed.decompose();
    for (const piece of pieces) made.push(piece);
    const colors: Record<Paint, string> = { ...character.colors, base: "#d8d2c4" };
    const checks = checkFigurine({ status: printed.status(), pieces: pieces.length, genus: printed.genus(), size, volumeCm3, positions, indices, thinParts, mmPerUnit, options, hasBase: options.base === "round" });
    return { mesh: { positions, indices, paints, colors }, checks, size, volumeCm3, scale: mmPerUnit };
  } finally {
    for (const m of new Set(made)) m.delete();
  }
}

interface CheckInput {
  status: string;
  pieces: number;
  genus: number;
  size: [number, number, number];
  volumeCm3: number;
  positions: Float32Array;
  indices: Uint32Array;
  thinParts: { name: string; thickness: number }[];
  mmPerUnit: number;
  options: PrintOptions;
  hasBase: boolean;
}

/** What a slicer would complain about, said before the file is made. */
function checkFigurine(input: CheckInput): PrintCheck[] {
  const checks: PrintCheck[] = [];
  const { options } = input;
  checks.push(input.status === "NoError" ? { id: "manifold", level: "ok", message: "Watertight: every edge joins exactly two faces." } : { id: "manifold", level: "error", message: `The solid is not valid (${input.status}).` });
  checks.push(input.pieces === 1 ? { id: "pieces", level: "ok", message: "One piece: every part is joined to the body." } : { id: "pieces", level: "error", message: `${input.pieces} loose pieces: some parts do not touch the body and would print on their own.` });

  const min = MIN_WALL[options.process];
  const thin = new Map<string, number>();
  for (const part of input.thinParts) {
    const mm = part.thickness * input.mmPerUnit;
    if (mm < min) thin.set(part.name, Math.min(mm, thin.get(part.name) ?? Infinity));
  }
  if (thin.size === 0) checks.push({ id: "walls", level: "ok", message: `Every part is at least ${min} mm thick for ${options.process === "fdm" ? "a filament printer" : "a resin printer"}.` });
  else
    checks.push({
      id: "walls",
      level: "warn",
      message: `Thinner than ${min} mm: ${[...thin].map(([n, mm]) => `${n} (${mm.toFixed(1)} mm)`).join(", ")}. Print larger, thicken the limbs, or use resin.`,
    });

  const [bx, by, bz] = options.bed;
  const fits = input.size[0] <= bx && input.size[1] <= by && input.size[2] <= bz;
  checks.push(fits ? { id: "bed", level: "ok", message: `Fits the build volume (${input.size.map((v) => v.toFixed(0)).join(" × ")} mm).` } : { id: "bed", level: "error", message: `${input.size.map((v) => v.toFixed(0)).join(" × ")} mm does not fit a ${bx} × ${by} × ${bz} mm printer.` });

  // Overhangs: area facing down more steeply than 45°, not counting the bottom face.
  const { positions: p, indices: ix } = input;
  let down = 0;
  let total = 0;
  let cx = 0, cy = 0, vol = 0;
  let footMinX = Infinity, footMaxX = -Infinity, footMinY = Infinity, footMaxY = -Infinity;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t]! * 3, b = ix[t + 1]! * 3, c = ix[t + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const area = Math.hypot(nx, ny, nz) / 2;
    total += area;
    const zMax = Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!);
    if (area > 0 && nz / (2 * area) < -Math.SQRT1_2 && zMax > 0.4) down += area;
    // Centre of mass from signed tetrahedra.
    const v6 = p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
    vol += v6;
    cx += v6 * (p[a]! + p[b]! + p[c]!) / 4;
    cy += v6 * (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 4;
    for (const i of [a, b, c])
      if (p[i + 2]! < 0.3) {
        footMinX = Math.min(footMinX, p[i]!);
        footMaxX = Math.max(footMaxX, p[i]!);
        footMinY = Math.min(footMinY, p[i + 1]!);
        footMaxY = Math.max(footMaxY, p[i + 1]!);
      }
  }
  const share = total > 0 ? down / total : 0;
  checks.push(share < 0.04 ? { id: "overhang", level: "ok", message: "Prints without supports: almost nothing overhangs past 45°." } : { id: "overhang", level: "warn", message: `${Math.round(share * 100)}% of the surface overhangs past 45° (raised arms, chin, hat brim): turn on supports, or lower the arms.` });

  const comX = vol ? cx / vol : 0, comY = vol ? cy / vol : 0;
  const stands = comX >= footMinX && comX <= footMaxX && comY >= footMinY && comY <= footMaxY;
  checks.push(stands ? { id: "stands", level: "ok", message: input.hasBase ? "Stands up: its weight is over the base." : "Stands up on its own feet." } : { id: "stands", level: input.hasBase ? "warn" : "error", message: input.hasBase ? "Top-heavy: its weight is past the edge of the base." : "Will tip over: its weight is not over its feet. Add a base." });

  const grams = input.volumeCm3 * 1.24 * (options.process === "fdm" ? 0.35 : 1);
  checks.push({ id: "material", level: "ok", message: `${input.volumeCm3.toFixed(1)} cm³ solid; about ${grams.toFixed(0)} g of ${options.process === "fdm" ? "PLA at 15% infill" : "resin"}.` });
  void input.genus;
  return checks;
}
