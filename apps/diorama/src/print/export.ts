import { strToU8, zipSync } from "fflate";
import type { FigurineMesh, Paint } from "./figurine.js";

/** Binary STL: the format every slicer reads. Millimetres, no colour. */
export function toStl(mesh: FigurineMesh, name = "diorama figurine"): Uint8Array {
  const triangles = mesh.indices.length / 3;
  const buffer = new ArrayBuffer(84 + triangles * 50);
  const view = new DataView(buffer);
  const header = strToU8(name.slice(0, 79));
  new Uint8Array(buffer, 0, 80).set(header);
  view.setUint32(80, triangles, true);
  const p = mesh.positions;
  let at = 84;
  for (let t = 0; t < triangles; t++) {
    const a = mesh.indices[t * 3]! * 3, b = mesh.indices[t * 3 + 1]! * 3, c = mesh.indices[t * 3 + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const v of [nx, ny, nz]) { view.setFloat32(at, v, true); at += 4; }
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) { view.setFloat32(at, p[i + k]!, true); at += 4; }
    view.setUint16(at, 0, true);
    at += 2;
  }
  return new Uint8Array(buffer);
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/**
 * 3MF: a zip of XML that keeps units (millimetres) and a colour per triangle, so a multi-material printer prints each
 * part of the character in its own colour.
 */
export function to3mf(mesh: FigurineMesh, name = "Diorama figurine"): Uint8Array {
  const order: Paint[] = ["body", "head", "accent", "eyes", "base"];
  const index = new Map(order.map((p, i) => [p, i]));
  const vertices: string[] = [];
  for (let v = 0; v < mesh.positions.length; v += 3) vertices.push(`<vertex x="${num(mesh.positions[v]!)}" y="${num(mesh.positions[v + 1]!)}" z="${num(mesh.positions[v + 2]!)}"/>`);
  const triangles: string[] = [];
  for (let t = 0; t < mesh.indices.length / 3; t++)
    triangles.push(`<triangle v1="${mesh.indices[t * 3]}" v2="${mesh.indices[t * 3 + 1]}" v3="${mesh.indices[t * 3 + 2]}" pid="1" p1="${index.get(mesh.paints[t] ?? "body") ?? 0}"/>`);
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${escape(name)}</metadata>
<metadata name="Application">Diorama (Surfaces UI)</metadata>
<resources>
<basematerials id="1">${order.map((p) => `<base name="${p}" displaycolor="${mesh.colors[p].toUpperCase()}FF"/>`).join("")}</basematerials>
<object id="2" type="model" pid="1" pindex="0" name="${escape(name)}"><mesh><vertices>${vertices.join("")}</vertices><triangles>${triangles.join("")}</triangles></mesh></object>
</resources>
<build><item objectid="2"/></build>
</model>`;
  return zipSync({
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    "3D/3dmodel.model": strToU8(model),
  });
}

const num = (v: number) => (Math.round(v * 1000) / 1000).toString();
