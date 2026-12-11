import * as THREE from "three";
import { standingHeight } from "../story/figure.js";
import { hash } from "../story/math.js";
import type { Story } from "../story/schema.js";
import type { ActiveEffect, Frame } from "../story/timeline.js";

/**
 * Effects drawn over the action, and labels. Every particle's place is worked out from the effect's age alone (no
 * simulation state), so scrubbing backwards shows the same burst as playing forwards, and a still is repeatable.
 * Lights are always in the scene and only change brightness, so three.js never recompiles its shaders mid-story.
 */
const TONE_COLOR = { good: "#5ee38b", bad: "#ff5a3c", alert: "#ffc53d", info: "#4cc9f0" } as const;
const CONFETTI = ["#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#f78c6b", "#c77dff"];
/** How high a label floats over a prop, by kind, before its scale: low things (a pond, a garden) keep it close. */
const LABEL_HEIGHT: Partial<Record<Story["props"][number]["kind"], number>> = { pond: 0.4, garden: 0.7, table: 0.8, desk: 0.9, gym: 0.6, stall: 1.8, car: 1, rock: 0.8, crate: 0.9, mushroom: 1 };

interface Cloud {
  points: THREE.Points;
  positions: Float32Array;
  colors: Float32Array;
  count: number;
}

export class Effects {
  readonly group = new THREE.Group();
  private readonly glow: Cloud;
  private readonly confetti: Cloud;
  private readonly smoke: Cloud;
  private readonly lamp = new THREE.PointLight("#ffffff", 0, 7, 1.6);
  private readonly alarm = new THREE.PointLight("#ff3b30", 0, 9, 1.4);
  private readonly spot = new THREE.SpotLight("#fff4d6", 0, 30, 0.38, 0.5, 1);
  private readonly ring: THREE.Mesh;
  private labels: { sprite: THREE.Sprite; character?: string; prop?: number }[] = [];
  private readonly dot: THREE.Texture;
  private readonly color = new THREE.Color();
  private readonly reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor() {
    this.dot = dotTexture();
    this.glow = cloud(900, 0.13, this.dot, THREE.AdditiveBlending);
    this.confetti = cloud(400, 0.11, this.dot, THREE.NormalBlending);
    this.smoke = cloud(120, 0.9, this.dot, THREE.NormalBlending, 0.45);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 48), new THREE.MeshBasicMaterial({ color: "#ff3b30", transparent: true, opacity: 0.9 }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.visible = false;
    this.spot.target.position.set(0, 0, 0);
    this.group.add(this.glow.points, this.confetti.points, this.smoke.points, this.lamp, this.alarm, this.spot, this.spot.target, this.ring);
  }

  /** Labels for a story: names over characters (when the story asks for them) and labelled props. */
  build(story: Story) {
    for (const l of this.labels) {
      this.group.remove(l.sprite);
      l.sprite.material.map?.dispose();
      l.sprite.material.dispose();
    }
    this.labels = [];
    if (story.style.labels) for (const c of story.characters) this.addLabel(c.name, "#ffffff", "#1b1b24", c.id);
    story.props.forEach((p, i) => {
      if (!p.label) return;
      const sprite = this.addLabel(p.label, "#1b1b24", "#ffffff", undefined, i);
      sprite.position.set(p.at[0], (LABEL_HEIGHT[p.kind] ?? 2.4) * p.scale + 0.4, p.at[1]);
    });
  }

  private addLabel(text: string, fg: string, bg: string, character?: string, prop?: number): THREE.Sprite {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(text, fg, bg), depthTest: false, transparent: true, sizeAttenuation: false }));
    const aspect = (sprite.material.map!.image as HTMLCanvasElement).width / (sprite.material.map!.image as HTMLCanvasElement).height;
    // The same size on screen however near the camera is, so a close shot does not fill the frame with a name.
    sprite.scale.set(0.045 * aspect, 0.045, 1);
    sprite.renderOrder = 10;
    this.group.add(sprite);
    this.labels.push({ sprite, ...(character ? { character } : {}), ...(prop !== undefined ? { prop } : {}) });
    return sprite;
  }

  /** Places everything for a frame. Returns how much to dim the scene's own light and how far to shake the camera. */
  update(frame: Frame, story: Story): { dim: number; shake: [number, number, number] } {
    for (const l of this.labels) {
      if (l.prop !== undefined) l.sprite.visible = (frame.props[l.prop] ?? 1) > 0.5;
      if (!l.character) continue;
      const pose = frame.poses.get(l.character);
      const c = story.characters.find((x) => x.id === l.character);
      if (pose && c) l.sprite.position.set(pose.x, pose.lift + standingHeight(c) * 1.12 + 0.45, pose.z);
    }
    for (const c of [this.glow, this.confetti, this.smoke]) c.count = 0;
    this.lamp.intensity = 0;
    this.alarm.intensity = 0;
    this.spot.intensity = 0;
    this.ring.visible = false;
    let dim = 1;
    const shake: [number, number, number] = [0, 0, 0];

    for (const a of frame.effects) {
      const tone = TONE_COLOR[a.effect.tone];
      switch (a.effect.kind) {
        case "sparks":
          this.sparks(a, tone);
          break;
        case "smoke":
          this.puffs(a);
          break;
        case "confetti":
          this.fall(a);
          break;
        case "beam":
          this.beam(a, tone);
          break;
        case "thinking":
          this.thinking(a, tone);
          break;
        case "glow": {
          this.lamp.color.set(tone);
          this.lamp.position.set(a.at[0], a.at[1] + 0.6, a.at[2]);
          this.lamp.intensity = 6 + Math.sin(a.age * 5) * 2.5;
          break;
        }
        case "alarm": {
          const on = this.reduced ? 0.7 : 0.5 + 0.5 * Math.sin(a.age * 9);
          this.alarm.position.set(a.at[0], a.at[1] + 0.8, a.at[2]);
          this.alarm.intensity = 14 * on;
          this.ring.visible = true;
          this.ring.position.set(a.at[0], 0.05, a.at[2]);
          const grow = this.reduced ? 1.3 : 0.8 + ((a.age * 0.9) % 1) * 1.6;
          this.ring.scale.set(grow, grow, grow);
          (this.ring.material as THREE.MeshBasicMaterial).opacity = this.reduced ? 0.8 : 1 - ((a.age * 0.9) % 1) * 0.8;
          break;
        }
        case "spotlight": {
          // Fades the world down and lights the one that matters.
          const fade = Math.min(1, a.age / 0.4, (a.effect.duration - a.age) / 0.4);
          dim = Math.min(dim, 1 - 0.6 * fade);
          this.spot.position.set(a.at[0] + 1.2, a.at[1] + 6, a.at[2] + 2.2);
          this.spot.target.position.set(a.at[0], 0, a.at[2]);
          this.spot.intensity = 80 * fade;
          break;
        }
        case "shake": {
          if (this.reduced) break;
          const amount = 0.09 * (1 - a.k);
          shake[0] += Math.sin(a.age * 47) * amount;
          shake[1] += Math.sin(a.age * 61 + 1) * amount * 0.6;
          shake[2] += Math.sin(a.age * 53 + 2) * amount;
          break;
        }
        case "banner":
          break; // drawn by the page, over the canvas
      }
    }
    for (const c of [this.glow, this.confetti, this.smoke]) {
      c.points.geometry.setDrawRange(0, c.count);
      c.points.geometry.attributes.position!.needsUpdate = true;
      c.points.geometry.attributes.color!.needsUpdate = true;
    }
    return { dim, shake };
  }

  private put(c: Cloud, x: number, y: number, z: number, color: string, brightness = 1) {
    if (c.count >= c.positions.length / 3) return;
    const i = c.count * 3;
    c.positions[i] = x;
    c.positions[i + 1] = y;
    c.positions[i + 2] = z;
    this.color.set(color).multiplyScalar(brightness);
    c.colors[i] = this.color.r;
    c.colors[i + 1] = this.color.g;
    c.colors[i + 2] = this.color.b;
    c.count++;
  }

  private sparks(a: ActiveEffect, tone: string) {
    const n = this.reduced ? 20 : 90;
    const key = `s${a.seed}`;
    for (let i = 0; i < n; i++) {
      // Two bursts, the second a beat after the first, so a failure reads as more than one flash.
      const t = a.age - (i % 2) * 0.35;
      if (t < 0) continue;
      const theta = hash(key, i) * Math.PI * 2;
      const up = 0.3 + hash(key, i + 500) * 0.9;
      const speed = 1.6 + hash(key, i + 900) * 2.6;
      const x = a.at[0] + Math.cos(theta) * speed * t * (1 - up * 0.4);
      const z = a.at[2] + Math.sin(theta) * speed * t * (1 - up * 0.4);
      const y = a.at[1] + up * speed * t - 4.9 * t * t;
      if (y < 0) continue;
      this.put(this.glow, x, y, z, i % 3 === 0 ? "#ffe08a" : tone, Math.max(0, 1 - t / 1.1) * 1.4);
    }
  }

  private puffs(a: ActiveEffect) {
    const key = `p${a.seed}`;
    for (let i = 0; i < 40; i++) {
      const born = hash(key, i) * a.effect.duration * 0.7;
      const t = a.age - born;
      if (t < 0 || t > 2.2) continue;
      const x = a.at[0] + (hash(key, i + 100) - 0.5) * 0.8 + Math.sin(t * 1.3 + i) * 0.15 * t;
      const z = a.at[2] + (hash(key, i + 200) - 0.5) * 0.8;
      const y = a.at[1] - 0.4 + t * (0.6 + hash(key, i + 300) * 0.5);
      const shade = a.effect.tone === "bad" ? "#3d3a40" : "#9a9aa3";
      this.put(this.smoke, x, y, z, shade, 1 - t / 2.4);
    }
  }

  private fall(a: ActiveEffect) {
    const key = `c${a.seed}`;
    const n = this.reduced ? 60 : 260;
    for (let i = 0; i < n; i++) {
      const born = hash(key, i) * Math.min(1.2, a.effect.duration * 0.5);
      const t = a.age - born;
      if (t < 0) continue;
      const r = 0.4 + hash(key, i + 400) * 3.2;
      const theta = hash(key, i + 800) * Math.PI * 2;
      const x = a.at[0] + Math.cos(theta) * r + Math.sin(t * 3 + i) * 0.2;
      const z = a.at[2] + Math.sin(theta) * r + Math.cos(t * 2.5 + i) * 0.2;
      const y = a.at[1] + 3.2 + hash(key, i + 1200) * 1.2 - t * (1.1 + hash(key, i + 1600) * 0.6);
      if (y < 0.02) continue;
      this.put(this.confetti, x, y, z, CONFETTI[i % CONFETTI.length]!);
    }
  }

  private beam(a: ActiveEffect, tone: string) {
    if (!a.to) return;
    const [x0, y0, z0] = a.at;
    const [x1, y1, z1] = a.to;
    const packets = 18;
    for (let i = 0; i < packets; i++) {
      // Packets go out along an arc and, past the middle of the effect, come back: a request and its answer.
      const back = a.k > 0.55;
      let u = (a.age * 0.9 + i / packets) % 1;
      if (back) u = 1 - u;
      const x = x0 + (x1 - x0) * u;
      const z = z0 + (z1 - z0) * u;
      const y = y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * 1.4;
      this.put(this.glow, x, y, z, tone, 1.5);
      // A faint trail behind each packet.
      for (let j = 1; j <= 3; j++) {
        const v = Math.max(0, Math.min(1, back ? u + j * 0.015 : u - j * 0.015));
        this.put(this.glow, x0 + (x1 - x0) * v, y0 + (y1 - y0) * v + Math.sin(v * Math.PI) * 1.4, z0 + (z1 - z0) * v, tone, 0.9 - j * 0.25);
      }
    }
  }

  private thinking(a: ActiveEffect, tone: string) {
    for (let i = 0; i < 6; i++) {
      const theta = a.age * 3 + (i / 6) * Math.PI * 2;
      this.put(this.glow, a.at[0] + Math.cos(theta) * 0.32, a.at[1] + 0.3 + Math.sin(a.age * 4 + i) * 0.06, a.at[2] + Math.sin(theta) * 0.32, tone, 0.6 + 0.4 * Math.sin(a.age * 6 + i));
    }
  }

  dispose() {
    for (const c of [this.glow, this.confetti, this.smoke]) {
      c.points.geometry.dispose();
      (c.points.material as THREE.Material).dispose();
    }
    this.ring.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
    this.dot.dispose();
    for (const l of this.labels) {
      l.sprite.material.map?.dispose();
      l.sprite.material.dispose();
    }
  }
}

function cloud(max: number, size: number, map: THREE.Texture, blending: THREE.Blending, opacity = 1): Cloud {
  const positions = new Float32Array(max * 3);
  const colors = new Float32Array(max * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setDrawRange(0, 0);
  const material = new THREE.PointsMaterial({ size, map, vertexColors: true, transparent: true, opacity, depthWrite: false, blending, alphaTest: 0.01 });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, positions, colors, count: 0 };
}

function dotTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.8)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function labelTexture(text: string, fg: string, bg: string): THREE.Texture {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = "600 44px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 48;
  canvas.width = w;
  canvas.height = 72;
  ctx.font = font;
  ctx.fillStyle = bg;
  ctx.globalAlpha = 0.88;
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, 68, 34);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, 24, 38);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
