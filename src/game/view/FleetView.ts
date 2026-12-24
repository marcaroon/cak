import * as THREE from "three";
import { interpolate } from "../core/GameSession";
import type { Actor, Traffic } from "../traffic/Traffic";
import { SPECS } from "../vehicle/config";
import type { Pose } from "../vehicle/VehicleSim";
import type { Dent } from "../vehicle/Damage";
import type { Visibility } from "../world/Visibility";
import { DENT_HEAD, DENT_SCAR } from "./dents";
import { helmetOf, jacketOf, paintOf } from "./paints";

/** Batas pemakaian model rapat; sesudahnya versi ringan dengan roda sederhana. */
const NEAR = 24;
const CAPACITY = 110;

export type FleetParts = Map<string, THREE.BufferGeometry>;

/** Ambil geometri per nama dari GLB armada dan hadapkan ke +Z seperti fisika. */
export function fleetParts(...scenes: THREE.Object3D[]): FleetParts {
  const parts: FleetParts = new Map();
  for (const scene of scenes) {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = (o.geometry as THREE.BufferGeometry).clone();
      const wheel = o.name.includes("wheel");
      if (!wheel) g.rotateY(Math.PI);
      parts.set(o.name, g);
    });
  }
  return parts;
}

const VERTEX_HEAD = /* glsl */ `
attribute vec3 aPaint;
attribute vec3 aExtra;
attribute vec3 aSignal;
attribute vec4 aDent;
attribute vec3 aPush;
varying vec3 vPaint;
varying vec3 vExtra;
varying vec3 vSignal;
varying vec2 vPart;
varying vec3 vPlace;
varying vec4 vDent;
varying vec3 vPush;
`;
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vPaint;
varying vec3 vExtra;
varying vec3 vSignal;
varying vec2 vPart;
varying vec3 vPlace;
varying vec4 vDent;
varying vec3 vPush;
`;

/**
 * Satu material untuk semua kendaraan warga. Koordinat UV membawa kelas
 * permukaan. `uNight` disediakan CityLight, jadi material ini harus melewati `CityLight.apply`.
 * Kelas: (0 cat, 1 biasa, 2 kaca, 3 lampu depan, 4 lampu belakang, 5 sein,
 * 6 papan menyala, 7 helm) dan kekasaran; ditulis oleh carkit.py.
 */
function fleetMaterial(): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = (VERTEX_HEAD + shader.vertexShader).replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vPaint = aPaint; vExtra = aExtra; vSignal = aSignal; vPart = vec2(uv.x, 1.0 - uv.y); vPlace = position; vDent = aDent; vPush = aPush;
      if (aDent.w > 0.0 && vPart.x < 0.5) {
        float far = distance(position, aDent.xyz) / aDent.w;
        transformed.xz += aPush.xy * aPush.z * 0.5 * pow(max(0.0, 1.0 - far * far), 2.0);
      }`,
    );
    shader.fragmentShader = (FRAGMENT_HEAD + DENT_HEAD + shader.fragmentShader)
      .replace(
        "#include <color_fragment>",
        `float part = floor(vPart.x + 0.5);
        diffuseColor.rgb *= vColor.rgb;
        if (part == 0.0) diffuseColor.rgb *= vPaint;
        if (part == 7.0) diffuseColor.rgb = vExtra;
        bool sheen = part == 2.0;
        float sink = 0.0;
        float scar = 0.0;
        if (vDent.w > 0.0) dentAt(vPlace, vDent, vPush, sink, scar);`,
      )
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = sheen ? 0.09 : clamp(vPart.y, 0.05, 1.0);
        if (sink > 0.0 && part == 0.0) {${DENT_SCAR}}`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = sheen ? 0.35 : (part == 0.0 && vPart.y < 0.5 ? 0.38 : 0.0);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif (vDent.w > 0.0) normal = dentNormal(-vViewPosition, normal, sink, faceDirection);")
      // Hanya cat bodi dan helm yang berpernis; kain, karet, dan plastik tetap kusam.
      .replace("#include <clearcoat_normal_fragment_begin>", "#include <clearcoat_normal_fragment_begin>\nfloat lacquer = part == 0.0 && vPart.y < 0.5 || part == 7.0 ? 1.0 - scar : 0.0;\nif (vDent.w > 0.0) clearcoatNormal = normal;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= lacquer;")
      .replace(
        "#include <emissivemap_fragment>",
        `float awake = step(-0.5, vSignal.x) * step(sink, 0.012);
        if (part == 3.0) totalEmissiveRadiance += vec3(1.0, 0.93, 0.78) * awake * (0.3 + uNight * 6.0);
        else if (part == 4.0) totalEmissiveRadiance += vec3(1.0, 0.05, 0.025) * awake * (0.08 + uNight * 1.3 + vSignal.x * 3.2);
        else if (part == 5.0) totalEmissiveRadiance += vec3(1.0, 0.42, 0.04) * step(sink, 0.012) * (vPlace.x > 0.0 ? vSignal.y : vSignal.z) * 3.4;
        else if (part == 6.0) totalEmissiveRadiance += vec3(1.0, 0.62, 0.22) * awake * (0.35 + uNight * 2.2);`,
      );
  };
  material.customProgramCacheKey = () => "fleet";
  return material;
}

/** Sekumpulan instance satu geometri; diisi ulang tiap frame. */
class Batch {
  readonly mesh: THREE.InstancedMesh;
  private readonly paint: THREE.InstancedBufferAttribute;
  private readonly extra: THREE.InstancedBufferAttribute;
  private readonly signal: THREE.InstancedBufferAttribute;
  private readonly dent: THREE.InstancedBufferAttribute;
  private readonly push: THREE.InstancedBufferAttribute;
  /** Banyaknya kendaraan penyok di daftar ini, sekarang dan pada frame sebelumnya. */
  private hurt = 0;
  private wasHurt = 0;

  constructor(source: THREE.BufferGeometry, material: THREE.Material, capacity: number, shadow: boolean) {
    const g = source.clone();
    this.paint = instanced(capacity);
    this.extra = instanced(capacity);
    this.signal = instanced(capacity);
    g.setAttribute("aPaint", this.paint);
    g.setAttribute("aExtra", this.extra);
    g.setAttribute("aSignal", this.signal);
    this.dent = instanced(capacity, 4);
    this.push = instanced(capacity);
    g.setAttribute("aDent", this.dent);
    g.setAttribute("aPush", this.push);
    this.mesh = new THREE.InstancedMesh(g, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
  }

  begin(): void {
    this.mesh.count = 0;
    this.wasHurt = this.hurt;
    this.hurt = 0;
  }

  add(matrix: THREE.Matrix4, paint: THREE.Color, extra: THREE.Color, brake: number, left: number, right: number, dent: Dent | null = null): void {
    const i = this.mesh.count;
    if (i >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(i, matrix);
    paint.toArray(this.paint.array, i * 3);
    extra.toArray(this.extra.array, i * 3);
    this.signal.setXYZ(i, brake, left, right);
    if (dent) {
      this.dent.setXYZW(i, dent.x, dent.y, dent.z, dent.radius);
      this.push.setXYZ(i, dent.nx, dent.nz, dent.depth);
      this.hurt++;
    } else this.dent.setW(i, 0);
    this.mesh.count = i + 1;
  }

  end(): void {
    const n = this.mesh.count;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const [a, size] of [[this.mesh.instanceMatrix, 16], [this.paint, 3], [this.extra, 3], [this.signal, 3], [this.dent, 4], [this.push, 3]] as const) {
      // Penyok jarang ada; datanya hanya dikirim selama ada yang penyok dan sekali sesudahnya.
      if ((a === this.dent || a === this.push) && !this.hurt && !this.wasHurt) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * size);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

const instanced = (capacity: number, size = 3) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);

/** Roda sangat sederhana untuk jarak jauh: ban hitam dan pelek abu-abu. */
function plainWheel(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 0.6, 9, 1).rotateZ(Math.PI / 2).toNonIndexed();
  const count = g.getAttribute("position").count;
  const color = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const normal = g.getAttribute("normal");
  const position = g.getAttribute("position");
  for (let i = 0; i < count; i++) {
    const cap = Math.abs(normal.getX(i)) > 0.9 && Math.hypot(position.getY(i), position.getZ(i)) < 0.5;
    color.fill(cap ? 0.5 : 0.008, i * 3, i * 3 + 3);
    uv.set([1, 0.2], i * 2);
  }
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Menggambar semua kendaraan warga dan kendaraan parkir dengan instancing. */
export class FleetView {
  readonly group = new THREE.Group();
  private readonly material = fleetMaterial();
  private readonly batches = new Map<string, Batch>();
  private readonly shades: Shades;
  private readonly colors = new Map<number, { paint: THREE.Color; jacket: THREE.Color; helmet: THREE.Color }>();
  private readonly pose: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly base = new THREE.Matrix4();
  private readonly part = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly spin = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly white = new THREE.Color(1, 1, 1);

  constructor(parts: FleetParts) {
    const make = (name: string, source: THREE.BufferGeometry | undefined, capacity: number, shadow: boolean) => {
      if (!source) throw new Error(`Model armada tidak memuat ${name}.`);
      const batch = new Batch(source, this.material, capacity, shadow);
      this.batches.set(name, batch);
      this.group.add(batch.mesh);
    };
    for (const kind of Object.keys(SPECS)) {
      make(kind, parts.get(kind), 48, true);
      make(`${kind}_far`, parts.get(`${kind}_far`), CAPACITY, false);
    }
    for (const name of ["rider_m", "rider_f"]) {
      make(name, parts.get(name), 32, true);
      make(`${name}_far`, parts.get(`${name}_far`), CAPACITY / 2, false);
    }
    make("wheel", parts.get("wheel"), 100, true);
    make("motorwheel", parts.get("motorwheel"), 100, true);
    const plain = plainWheel();
    make("wheel_far", plain, CAPACITY * 3, false);
    plain.dispose();
    this.shades = new Shades(CAPACITY * 2);
    this.group.add(this.shades.mesh);
  }

  set shadows(on: boolean) {
    for (const [name, b] of this.batches) b.mesh.castShadow = on && !name.endsWith("_far");
    this.shades.strength = on ? 0.5 : 0.8;
  }

  private look(a: Actor) {
    let c = this.colors.get(a.id);
    if (!c) {
      if (this.colors.size > 600) this.colors.clear();
      c = { paint: new THREE.Color(paintOf(a.kind, a.seed)), jacket: new THREE.Color(jacketOf(a.seed)), helmet: new THREE.Color(helmetOf(a.seed)) };
      this.colors.set(a.id, c);
    }
    return c;
  }

  /** `alpha` adalah posisi waktu di antara dua langkah fisika. `ridden`: pengendaranya sudah digambar RiderView. */
  update(traffic: Traffic, alpha: number, camera: THREE.Camera, view: Visibility, clock: number, ridden: (a: Actor) => boolean): void {
    for (const b of this.batches.values()) b.begin();
    this.shades.begin();
    const flash = clock % 0.8 < 0.42 ? 1 : 0;
    const eye = camera.position;
    for (const list of [traffic.movers, traffic.parked]) {
      for (const a of list) {
        interpolate(a.previous, a.current, alpha, this.pose);
        const { pose } = this;
        const dx = pose.x - eye.x;
        const dz = pose.z - eye.z;
        const d = Math.hypot(dx, dz);
        const { size } = SPECS[a.kind];
        // Yang dekat selalu digambar karena bayangannya bisa jatuh ke layar.
        if (d > NEAR + size.l / 2 && !view.disc(pose.x, pose.z, size.l / 2 + 0.6, pose.y + size.h + 0.6)) continue;
        this.draw(a, d < NEAR + size.l / 2, flash, ridden);
      }
    }
    for (const b of this.batches.values()) b.end();
    this.shades.end();
  }

  private draw(a: Actor, near: boolean, flash: number, ridden: (a: Actor) => boolean): void {
    const { pose, base, at, turn, one } = this;
    const { wheel, size, bike } = SPECS[a.kind];
    const c = this.look(a);
    base.compose(at.set(pose.x, pose.y, pose.z), turn.set(pose.qx, pose.qy, pose.qz, pose.qw), one);
    const suffix = near ? "" : "_far";
    // Nilai negatif mematikan semua lampu kendaraan yang parkir.
    const brake = a.state === "parked" ? -1 : a.braking ? 1 : 0;
    this.batches.get(a.kind + suffix)!.add(base, c.paint, c.helmet, brake, a.blink > 0 ? flash : 0, a.blink < 0 ? flash : 0, a.dent);
    if (a.rider && !ridden(a)) this.batches.get((a.rider === 1 ? "rider_m" : "rider_f") + suffix)!.add(base, c.jacket, c.helmet, 0, 0, 0);
    const wheels = this.batches.get(near ? (bike ? "motorwheel" : "wheel") : "wheel_far")!;
    const thick = near ? 1 : bike ? 0.55 : 1;
    for (const front of [true, false]) {
      for (const side of bike ? [0] : [1, -1]) {
        this.euler.set(a.spin % (Math.PI * 2), (front ? a.steer : 0) + (side < 0 ? Math.PI : 0), 0, "YXZ");
        if (side < 0) this.euler.x *= -1;
        this.local.compose(
          at.set(side * (front ? wheel.trackFront : wheel.trackRear), wheel.radius, front ? wheel.frontZ : wheel.rearZ),
          this.spin.setFromEuler(this.euler),
          this.scale(wheel.radius * thick, wheel.radius),
        );
        wheels.add(this.part.multiplyMatrices(base, this.local), this.white, this.white, 0, 0, 0);
      }
    }
    if (pose.y < 0.6 && 1 - 2 * (pose.qx * pose.qx + pose.qz * pose.qz) > 0.7) this.shades.add(pose, size);
  }

  private readonly size = new THREE.Vector3();
  private scale(width: number, radius: number): THREE.Vector3 {
    return this.size.set(width, radius, radius);
  }

  dispose(): void {
    for (const b of this.batches.values()) b.dispose();
    this.material.dispose();
    this.shades.dispose();
  }
}

/** Bayangan sentuh di kolong kendaraan, satu draw call. */
class Shades {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(capacity: number) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      uniforms: { uStrength: { value: 0.5 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform float uStrength; varying vec2 vUv;
        void main() {
          vec2 d = max(abs(vUv - 0.5) - vec2(0.24, 0.36), 0.0) / vec2(0.26, 0.14);
          gl_FragColor = vec4(0.0, 0.0, 0.0, uStrength * pow(1.0 - min(1.0, length(d)), 1.6));
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, this.material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
  }

  set strength(v: number) {
    this.material.uniforms.uStrength.value = v;
  }

  begin(): void {
    this.mesh.count = 0;
  }

  add(pose: Pose, size: { w: number; l: number; z: number }): void {
    if (this.mesh.count >= this.mesh.instanceMatrix.count) return;
    const yaw = Math.atan2(2 * (pose.qx * pose.qz + pose.qw * pose.qy), 1 - 2 * (pose.qx * pose.qx + pose.qy * pose.qy));
    this.m.compose(
      this.p.set(pose.x + Math.sin(yaw) * size.z, Math.max(0.02, pose.y + 0.02), pose.z + Math.cos(yaw) * size.z),
      this.q.setFromAxisAngle(this.up, yaw),
      this.s.set(size.w * 1.42, 1, size.l * 1.26),
    );
    this.mesh.setMatrixAt(this.mesh.count++, this.m);
  }

  end(): void {
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.material.dispose();
  }
}
