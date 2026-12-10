import * as THREE from "three";
import { type Part, type Primitive, figureParts } from "../story/figure.js";
import { type Mat4, chain, hash, rotateY, translate } from "../story/math.js";
import { LIGHT_INFO, THEME_INFO } from "../story/presets.js";
import type { Look, Story } from "../story/schema.js";
import { propParts } from "../story/setParts.js";
import { type Frame, frameAt, steppedTime } from "../story/timeline.js";

/**
 * The stage: draws a story at any moment with three.js. It holds no story state of its own: `show(story)` builds the
 * set and cast, `draw(time)` poses them from `frameAt`. Each look is a choice of geometry detail and material, plus an
 * outline drawn as an inverted hull pushed out along the normal in world space (so thin and thick parts get one width).
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
  private readonly hemi = new THREE.HemisphereLight("#ffffff", "#888888", 1);
  private readonly sun = new THREE.DirectionalLight("#ffffff", 2);
  private set = new THREE.Group();
  private cast = new Map<string, { meshes: THREE.Mesh[]; outlines: THREE.Mesh[] }>();
  private story: Story | undefined;
  private geometries = new Map<string, THREE.BufferGeometry>();
  private materials: THREE.Material[] = [];
  private gradient: THREE.DataTexture | undefined;
  private clayBump: THREE.CanvasTexture | undefined;
  /** Set the camera from the story; false while a person orbits it by hand. */
  followShot = true;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -10;
    cam.right = cam.top = 10;
    cam.near = 1;
    cam.far = 40;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.set);
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Builds the set and the cast for a story. Cheap enough to call on every change. */
  show(story: Story) {
    this.clear();
    this.story = story;
    const look = story.style.look;
    const theme = THEME_INFO[story.theme];
    this.scene.background = skyTexture(theme.sky[0], theme.sky[1]);
    this.scene.fog = new THREE.FogExp2(theme.sky[1], theme.fog);

    const ground = new THREE.Mesh(new THREE.CylinderGeometry(11, 11.4, 0.4, look === "lowpoly" ? 9 : look === "voxel" ? 4 : 64), this.material(theme.ground, look));
    ground.position.y = -0.2;
    if (look === "voxel") ground.rotation.y = Math.PI / 4;
    ground.receiveShadow = true;
    this.set.add(ground);

    story.props.forEach((prop, i) => {
      for (const part of propParts(prop, story.style.palette, i)) {
        const primitive: Primitive = look === "voxel" ? "cube" : part.primitive;
        const mesh = new THREE.Mesh(this.geometry(primitive, look), part.glow ? this.glow(part.color) : this.material(part.color, look));
        mesh.matrixAutoUpdate = false;
        mesh.matrix.fromArray(voxelFix(part.primitive, look, part.matrix));
        mesh.castShadow = mesh.receiveShadow = true;
        this.set.add(mesh);
        if (story.style.outline) this.set.add(this.outlineOf(mesh, 0.025));
      }
    });

    for (const character of story.characters) {
      const parts = figureParts(character, frameAt(story, 0).poses.get(character.id)!, look);
      const meshes: THREE.Mesh[] = [];
      const outlines: THREE.Mesh[] = [];
      for (const part of parts) {
        const mesh = new THREE.Mesh(this.geometry(part.primitive, look), this.material(character.colors[part.paint], look, part.paint === "eyes"));
        mesh.matrixAutoUpdate = false;
        mesh.castShadow = true;
        mesh.receiveShadow = part.paint !== "eyes";
        meshes.push(mesh);
        this.scene.add(mesh);
        if (story.style.outline && part.paint !== "eyes") {
          const outline = this.outlineOf(mesh, look === "paper" ? 0.03 : 0.018);
          outlines.push(outline);
          this.scene.add(outline);
        }
      }
      this.cast.set(character.id, { meshes, outlines });
    }
  }

  /** Draws the story at a time; returns the frame drawn (for captions and the timeline). */
  draw(time: number): Frame | undefined {
    const story = this.story;
    if (!story) return undefined;
    const t = steppedTime(time, story.style.stepFps);
    const frame = frameAt(story, t);
    const look = story.style.look;
    // Stop-motion looks "boil": each held frame nudges every figure a hair, as hands on clay do.
    const step = story.style.stepFps > 0 ? Math.floor(t * story.style.stepFps) : -1;
    for (const character of story.characters) {
      const entry = this.cast.get(character.id);
      const pose = frame.poses.get(character.id);
      if (!entry || !pose) continue;
      const parts: Part[] = figureParts(character, pose, look);
      const boil: Mat4 = step >= 0 ? chain(translate([(hash(character.id, step) - 0.5) * 0.008, 0, (hash(character.id, step + 1) - 0.5) * 0.008]), rotateY((hash(character.id, step + 2) - 0.5) * 0.012)) : IDENTITY;
      parts.forEach((part, i) => {
        const mesh = entry.meshes[i];
        if (!mesh) return;
        mesh.matrix.fromArray(chain(boil, part.matrix));
        mesh.matrixWorldNeedsUpdate = true;
      });
      entry.outlines.forEach((o) => {
        o.matrix.copy((o.userData.of as THREE.Mesh).matrix);
        o.matrixWorldNeedsUpdate = true;
      });
    }
    const light = LIGHT_INFO[frame.light];
    this.hemi.color.set(light.ambient);
    this.hemi.groundColor.set(THEME_INFO[story.theme].ground);
    this.hemi.intensity = look === "toon" || look === "paper" ? 1.7 : 1.5;
    this.sun.color.set(light.sun);
    this.sun.intensity = light.intensity;
    this.sun.position.set(Math.cos(light.elevation) * 8, Math.sin(light.elevation) * 12 + 1, 6);
    if (this.followShot) {
      this.camera.position.set(...frame.camera.position);
      this.camera.fov = frame.camera.fov;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(...frame.camera.target);
    }
    this.renderer.render(this.scene, this.camera);
    return frame;
  }

  dispose() {
    this.clear();
    for (const g of this.geometries.values()) g.dispose();
    this.gradient?.dispose();
    this.clayBump?.dispose();
    this.renderer.dispose();
  }

  private clear() {
    this.set.clear();
    for (const { meshes, outlines } of this.cast.values()) for (const m of [...meshes, ...outlines]) this.scene.remove(m);
    this.cast.clear();
    for (const m of this.materials) m.dispose();
    this.materials = [];
    (this.scene.background as THREE.Texture | null)?.dispose?.();
  }

  private geometry(primitive: Primitive, look: Look): THREE.BufferGeometry {
    const key = `${primitive}:${look}`;
    let g = this.geometries.get(key);
    if (g) return g;
    const seg = look === "lowpoly" ? 7 : look === "paper" ? 20 : 32;
    if (primitive === "sphere") g = look === "lowpoly" ? new THREE.IcosahedronGeometry(1, 1) : new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
    else if (primitive === "cube") g = look === "clay" ? roundedCube() : new THREE.BoxGeometry(1, 1, 1);
    else if (primitive === "cone") g = new THREE.ConeGeometry(1, 1, seg).translate(0, 0.5, 0);
    else g = new THREE.CylinderGeometry(1, 1, 1, seg).translate(0, 0.5, 0);
    if (look === "lowpoly") g = g.toNonIndexed();
    g.computeVertexNormals();
    this.geometries.set(key, g);
    return g;
  }

  private material(color: string, look: Look, shiny = false): THREE.Material {
    let m: THREE.Material;
    if (look === "toon" || look === "paper") {
      this.gradient ??= toonGradient(look === "paper" ? [0.55, 1] : [0.45, 0.75, 1]);
      m = new THREE.MeshToonMaterial({ color, gradientMap: this.gradient });
    } else if (look === "clay") {
      this.clayBump ??= clayTexture();
      m = new THREE.MeshStandardMaterial({ color, roughness: shiny ? 0.25 : 0.88, metalness: 0, bumpMap: this.clayBump, bumpScale: 1.2 });
    } else m = new THREE.MeshStandardMaterial({ color, roughness: shiny ? 0.3 : 0.75, flatShading: look === "lowpoly" || look === "voxel" });
    this.materials.push(m);
    return m;
  }

  private glow(color: string): THREE.Material {
    const m = new THREE.MeshBasicMaterial({ color });
    this.materials.push(m);
    return m;
  }

  private outlineOf(mesh: THREE.Mesh, width: number): THREE.Mesh {
    const m = new THREE.ShaderMaterial({
      uniforms: { width: { value: width }, color: { value: new THREE.Color("#1b1b24") } },
      vertexShader: `uniform float width;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(transpose(inverse(modelMatrix))) * normal);
          world.xyz += n * width;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: "uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }",
      side: THREE.BackSide,
    });
    this.materials.push(m);
    const outline = new THREE.Mesh(mesh.geometry, m);
    outline.matrixAutoUpdate = false;
    outline.matrix.copy(mesh.matrix);
    outline.userData.of = mesh;
    return outline;
  }
}

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Props in the voxel look become blocks the size of what they replace (figures already are, in `figureParts`). */
function voxelFix(primitive: Primitive, look: Look, m: Mat4): Mat4 {
  if (look !== "voxel" || primitive === "cube") return m;
  const fix = primitive === "sphere" ? [1.7, 0, 0, 0, 0, 1.7, 0, 0, 0, 0, 1.7, 0, 0, 0, 0, 1] : [1.6, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1.6, 0, 0, 0.5, 0, 1];
  return chain(m, fix);
}

function toonGradient(steps: number[]): THREE.DataTexture {
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((s, i) => data.set([s * 255, s * 255, s * 255, 255], i * 4));
  const t = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function skyTexture(top: string, bottom: string): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Thumb-pressed clay: soft blotches of noise for the bump map. */
function clayTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const x = hash("clay", i) * size, y = hash("clay", i + 999) * size, r = 4 + hash("clay", i + 3) * 14;
    const shade = Math.round(100 + hash("clay", i + 7) * 60);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${shade},${shade},${shade},0.55)`);
    g.addColorStop(1, "rgba(128,128,128,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A cube with softened edges, for clay. */
function roundedCube(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 6, 6, 6);
  const p = g.attributes.position!;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const inner = v.clone().clampScalar(-0.38, 0.38);
    const out = v.clone().sub(inner);
    if (out.lengthSq() > 0) out.setLength(Math.min(out.length(), 0.12));
    v.copy(inner.add(out));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
