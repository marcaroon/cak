import * as THREE from "three";
import type { Visibility } from "./Visibility";

const FIELDS = 16;

/** Benda sejenis di satu chunk: matriks dunia tiap benda dan nomor urut globalnya. */
export interface Planting {
  matrices: Float32Array;
  scales: Float32Array;
  first: number;
}

let serial = 1;

/** Data peta: x, y, z, putaran, skala per benda, relatif terhadap titik asal chunk. */
export function planting(data: Float32Array, ox: number, oz: number): Planting {
  const count = data.length / 5;
  const matrices = new Float32Array(count * FIELDS);
  const scales = new Float32Array(count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const [x, y, z, angle, scale] = data.subarray(i * 5, i * 5 + 5);
    // Sudut peta diukur dari +X ke +Z, berlawanan dengan putaran Y Three.js.
    q.setFromAxisAngle(up, -angle);
    m.compose(new THREE.Vector3(x + ox, y, z + oz), q, new THREE.Vector3(scale, scale, scale)).toArray(matrices, i * FIELDS);
    scales[i] = scale;
  }
  const first = serial;
  serial += count;
  return { matrices, scales, first };
}

/** Satu geometri yang digambar di banyak tempat; isinya hanya benda yang terlihat. */
class Pool {
  readonly mesh: THREE.InstancedMesh;
  private readonly shown: Uint32Array;
  private count = 0;
  private changed = false;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, cast: boolean) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = cast;
    this.mesh.count = 0;
    this.shown = new Uint32Array(capacity);
  }

  begin(): void {
    this.count = 0;
    this.changed = false;
  }

  add(p: Planting, i: number): void {
    if (this.count >= this.shown.length) return;
    const slot = this.count++;
    const id = p.first + i;
    if (this.shown[slot] === id) return;
    this.shown[slot] = id;
    this.mesh.instanceMatrix.array.set(p.matrices.subarray(i * FIELDS, (i + 1) * FIELDS), slot * FIELDS);
    this.changed = true;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.changed) return;
    const { instanceMatrix } = this.mesh;
    instanceMatrix.clearUpdateRanges();
    instanceMatrix.addUpdateRange(0, this.count * FIELDS);
    instanceMatrix.needsUpdate = true;
  }
}

/** Pohon atau lampu satu jenis di seluruh kota, dengan versi ringan untuk yang jauh. */
export class Scatter {
  readonly group = new THREE.Group();
  private readonly near: Pool;
  private readonly far: Pool | null;
  private readonly radius: number;
  private readonly height: number;

  constructor(near: THREE.BufferGeometry, far: THREE.BufferGeometry | null, material: THREE.Material, capacity: number, private readonly lod: number) {
    near.computeBoundingBox();
    const { min, max } = near.boundingBox!;
    this.radius = Math.max(Math.hypot(min.x, min.z), Math.hypot(max.x, max.z)) + 0.3;
    this.height = max.y + 0.3;
    this.near = new Pool(near, material, capacity, true);
    this.far = far && new Pool(far, material, capacity, false);
    this.group.add(this.near.mesh);
    if (this.far) this.group.add(this.far.mesh);
  }

  set shadows(on: boolean) {
    this.near.mesh.castShadow = on;
  }

  begin(): void {
    this.near.begin();
    this.far?.begin();
  }

  /** `shade` adalah jarak yang bayangannya masih jatuh ke layar walau bendanya sendiri tidak terlihat. */
  add(p: Planting, view: Visibility, x: number, z: number, shade: number): void {
    for (let i = 0; i < p.scales.length; i++) {
      const o = i * FIELDS;
      const [px, py, pz] = [p.matrices[o + 12], p.matrices[o + 13], p.matrices[o + 14]];
      const d = Math.hypot(px - x, pz - z);
      if (d > shade && !view.disc(px, pz, this.radius * p.scales[i], py + this.height * p.scales[i])) continue;
      (this.far && d > this.lod ? this.far : this.near).add(p, i);
    }
  }

  end(): void {
    this.near.end();
    this.far?.end();
  }

  dispose(): void {
    this.near.mesh.dispose();
    this.far?.mesh.dispose();
  }
}
