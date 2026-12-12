import * as THREE from "three";
import { type Part, type Primitive, figureParts } from "../story/figure.js";
import { Effects } from "./fx.js";
import { chain, hash, scale, translate } from "../story/math.js";
import { LIGHT_INFO, THEME_INFO } from "../story/presets.js";
import { type Look, RIDES, type Story } from "../story/schema.js";
import { propParts, rideParts, voxelFix } from "../story/setParts.js";
import { type Frame, boilAt, frameAt, steppedTime } from "../story/timeline.js";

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
  /** Cars and boats, one per character and kind the story uses, shown while a ride is under way. */
  private rides = new Map<string, THREE.Group>();
  /** Props that come or go during the story, by index. */
  private growing = new Map<number, THREE.Group>();
  private cast = new Map<string, { meshes: THREE.Mesh[]; outlines: THREE.Mesh[] }>();
  private story: Story | undefined;
  private geometries = new Map<string, THREE.BufferGeometry>();
  private materials: THREE.Material[] = [];
  private gradient: THREE.DataTexture | undefined;
  private clayBump: THREE.CanvasTexture | undefined;
  private readonly fx = new Effects();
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
    this.scene.add(this.hemi, this.sun, this.sun.target, this.set, this.fx.group);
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
    this.fx.build(story);
    const look = story.style.look;
    const theme = THEME_INFO[story.theme];
    this.scene.background = skyTexture(theme.sky[0], theme.sky[1]);
    this.scene.fog = new THREE.FogExp2(theme.sky[1], story.style.fog ?? theme.fog);

    const ground = new THREE.Mesh(new THREE.CylinderGeometry(11, 11.4, 0.4, look === "lowpoly" ? 9 : look === "voxel" ? 4 : 64), this.material(theme.ground, look));
    ground.position.y = -0.2;
    if (look === "voxel") ground.rotation.y = Math.PI / 4;
    ground.receiveShadow = true;
    this.set.add(ground);

    story.props.forEach((prop, i) => {
      // A prop that comes or goes during the story is a group the draw scales about its foot.
      const comes = prop.from !== undefined || prop.until !== undefined;
      const holder = comes ? new THREE.Group() : this.set;
      for (const part of propParts(prop, story.style.palette, i)) {
        const primitive: Primitive = look === "voxel" ? "cube" : part.primitive;
        const mesh = new THREE.Mesh(this.geometry(primitive, look), part.glow ? this.glow(part.color) : this.material(part.color, look));
        mesh.matrixAutoUpdate = false;
        mesh.matrix.fromArray(voxelFix(part.primitive, look, part.matrix));
        mesh.castShadow = mesh.receiveShadow = true;
        holder.add(mesh);
        if (story.style.outline) holder.add(this.outlineOf(mesh, 0.025));
      }
      if (holder !== this.set) {
        (holder as THREE.Group).matrixAutoUpdate = false;
        this.set.add(holder);
        this.growing.set(i, holder as THREE.Group);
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

    // A car or a boat for each character that drives or rows, in the character's accent colour.
    for (const character of story.characters) {
      const kinds = new Set(story.shots.flatMap((shot) => shot.actions.filter((a) => a.character === character.id && a.action in RIDES).map((a) => RIDES[a.action as keyof typeof RIDES])));
      for (const kind of kinds) {
        const group = new THREE.Group();
        group.visible = false;
        for (const part of rideParts(kind, character.colors.accent)) {
          const primitive: Primitive = look === "voxel" ? "cube" : part.primitive;
          const mesh = new THREE.Mesh(this.geometry(primitive, look), part.glow ? this.glow(part.color) : this.material(part.color, look));
          mesh.matrixAutoUpdate = false;
          mesh.matrix.fromArray(voxelFix(part.primitive, look, part.matrix));
          mesh.castShadow = mesh.receiveShadow = true;
          group.add(mesh);
          if (story.style.outline) group.add(this.outlineOf(mesh, 0.025));
        }
        this.rides.set(`${character.id}:${kind}`, group);
        this.scene.add(group);
      }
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
      const boil = boilAt(character.id, step);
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
    for (const [i, group] of this.growing) {
      const g = frame.props[i] ?? 1;
      const at = story.props[i]!.at;
      group.visible = g > 0.001;
      group.matrix.fromArray(chain(translate([at[0], 0, at[1]]), scale([g, g, g]), translate([-at[0], 0, -at[1]])));
    }
    for (const group of this.rides.values()) group.visible = false;
    for (const ride of frame.rides) {
      const group = this.rides.get(`${ride.character}:${ride.kind}`);
      if (!group) continue;
      group.visible = ride.grow > 0.01;
      group.position.set(ride.x, ride.bob, ride.z);
      group.rotation.y = ride.yaw;
      group.scale.setScalar(Math.max(0.01, ride.grow));
    }
    const light = LIGHT_INFO[frame.light];
    this.hemi.color.set(light.ambient);
    this.hemi.groundColor.set(THEME_INFO[story.theme].ground);
    this.hemi.intensity = look === "toon" || look === "paper" ? 1.7 : 1.5;
    this.sun.color.set(light.sun);
    this.sun.intensity = light.intensity;
    this.sun.position.set(Math.cos(light.elevation) * 8, Math.sin(light.elevation) * 12 + 1, 6);
    const { dim, shake } = this.fx.update(frame, story);
    this.hemi.intensity *= dim;
    this.sun.intensity *= dim;
    if (this.followShot) {
      const [x, y, z] = frame.camera.position;
      this.camera.position.set(x + shake[0], y + shake[1], z + shake[2]);
      this.camera.fov = frame.camera.fov;
      this.camera.updateProjectionMatrix();
      const [tx, ty, tz] = frame.camera.target;
      this.camera.lookAt(tx + shake[0] * 0.5, ty + shake[1] * 0.5, tz + shake[2] * 0.5);
    }
    this.renderer.render(this.scene, this.camera);
    return frame;
  }

  dispose() {
    this.clear();
    this.fx.dispose();
    for (const g of this.geometries.values()) g.dispose();
    this.gradient?.dispose();
    this.clayBump?.dispose();
    this.renderer.dispose();
  }

  private clear() {
    this.set.clear();
    for (const { meshes, outlines } of this.cast.values()) for (const m of [...meshes, ...outlines]) this.scene.remove(m);
    this.cast.clear();
    for (const group of this.rides.values()) this.scene.remove(group);
    this.rides.clear();
    this.growing.clear();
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
