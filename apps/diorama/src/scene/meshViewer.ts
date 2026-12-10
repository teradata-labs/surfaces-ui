import * as THREE from "three";
import type { FigurineMesh } from "../print/figurine.js";

/** Shows a figurine as it will print: the real mesh, each triangle in its part's colour, turning slowly on a plate. */
export class MeshViewer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  private readonly holder = new THREE.Group();
  private mesh: THREE.Mesh | undefined;
  private frame = 0;
  private angle = 0;
  private height = 80;

  constructor(canvas: HTMLCanvasElement, private readonly spin = !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#8a8578", 1.6));
    const key = new THREE.DirectionalLight("#ffffff", 2.2);
    key.position.set(1, 2, 1.5);
    this.scene.add(key, this.holder);
    // Printer Z-up to scene Y-up.
    this.holder.rotation.x = -Math.PI / 2;
    const loop = () => {
      this.frame = requestAnimationFrame(loop);
      if (this.spin) this.angle += 0.006;
      this.holder.rotation.z = this.angle;
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  show(figure: FigurineMesh, bedMm: number) {
    this.clear();
    const { positions, indices, paints, colors } = figure;
    const flat = new Float32Array(indices.length * 3);
    const tint = new Float32Array(indices.length * 3);
    const color = new THREE.Color();
    let top = 0;
    for (let i = 0; i < indices.length; i++) {
      const v = indices[i]! * 3;
      flat.set([positions[v]!, positions[v + 1]!, positions[v + 2]!], i * 3);
      top = Math.max(top, positions[v + 2]!);
      color.set(colors[paints[Math.floor(i / 3)] ?? "body"]);
      tint.set([color.r, color.g, color.b], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(flat, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(tint, 3));
    geometry.computeVertexNormals();
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, flatShading: true }));
    this.holder.add(this.mesh);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(bedMm * 0.5, bedMm * 0.5, 1, 64), new THREE.MeshStandardMaterial({ color: "#3b3a40", roughness: 0.9 }));
    plate.rotation.x = Math.PI / 2;
    plate.position.z = -0.6;
    this.holder.add(plate);
    this.height = top;
    const d = Math.max(60, top * 2.3);
    this.camera.position.set(0, top * 0.75, d);
    this.camera.lookAt(0, top * 0.42, 0);
  }

  private clear() {
    for (const child of [...this.holder.children]) {
      this.holder.remove(child);
      const m = child as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    }
    this.mesh = undefined;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.clear();
    this.renderer.dispose();
    void this.height;
  }
}
