import * as THREE from "three";
import type { WheelState } from "../vehicle/VehicleSim";

const MAX_QUADS = 900;
const MIN_STEP = 0.22;

/** Jejak ban di aspal: pita tipis dalam satu buffer melingkar. */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly position = new Float32Array(MAX_QUADS * 12);
  private readonly alpha = new Float32Array(MAX_QUADS * 4);
  private cursor = 0;
  private last: ({ x: number; z: number; lx: number; lz: number; rx: number; rz: number; a: number } | null)[] = [null, null, null, null];

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("fade", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const index = new Uint16Array(MAX_QUADS * 6);
    for (let i = 0; i < MAX_QUADS; i++) index.set([0, 2, 1, 1, 2, 3].map((k) => k + i * 4), i * 6);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: "attribute float fade; varying float vFade; void main() { vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying float vFade; void main() { gl_FragColor = vec4(0.03, 0.03, 0.035, vFade * 0.55); }",
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** Putuskan jejak, misalnya setelah mobil dipindahkan. */
  lift(): void {
    this.last = [null, null, null, null];
  }

  update(wheels: readonly WheelState[], width: number): void {
    let dirty = false;
    wheels.forEach((w, i) => {
      if (!w.grounded || w.slip < 0.12) {
        this.last[i] = null;
        return;
      }
      const { x, y, z } = w.contact;
      const prev = this.last[i];
      if (!prev) {
        this.last[i] = { x, z, lx: x, lz: z, rx: x, rz: z, a: 0 };
        return;
      }
      const dx = x - prev.x;
      const dz = z - prev.z;
      const d = Math.hypot(dx, dz);
      if (d < MIN_STEP) return;
      if (d > 3) {
        this.last[i] = null;
        return;
      }
      const nx = (-dz / d) * width * 0.5;
      const nz = (dx / d) * width * 0.5;
      const a = Math.min(1, w.slip * 1.3);
      const next = { x, z, lx: x + nx, lz: z + nz, rx: x - nx, rz: z - nz, a };
      const o = this.cursor * 12;
      const h = y + 0.012;
      this.position.set([prev.lx, h, prev.lz, prev.rx, h, prev.rz, next.lx, h, next.lz, next.rx, h, next.rz], o);
      this.alpha.set([prev.a, prev.a, a, a], this.cursor * 4);
      this.cursor = (this.cursor + 1) % MAX_QUADS;
      this.last[i] = next;
      dirty = true;
    });
    if (!dirty) return;
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.fade.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
