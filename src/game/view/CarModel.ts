import * as THREE from "three";
import { rideHeight, type VehicleSpec } from "../vehicle/config";
import { MOST_DENTS, type Damage } from "../vehicle/Damage";
import type { Pose, WheelState } from "../vehicle/VehicleSim";
import { DENT_HEAD, DENT_SCAR, dentUniforms, press, type DentUniforms, type Panel } from "./dents";

const NOWHERE = new THREE.Vector3();

function parts(source: THREE.Object3D): { body: THREE.Object3D; wheel: THREE.Object3D } {
  const body = source.getObjectByName("Body");
  const wheel = source.getObjectByName("Wheel");
  if (!body || !wheel) throw new Error("Model kendaraan tidak memuat objek Body dan Wheel.");
  return { body, wheel };
}

/** Lampu yang pecah mati per sisi; satu mesh memuat lampu kiri dan kanan. */
function lamp(source: THREE.MeshStandardMaterial, broken: { value: THREE.Vector2 }): THREE.MeshStandardMaterial {
  const m = source.clone();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBroken = broken;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vLamp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLamp = position.xy;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vLamp;\nuniform vec2 uBroken;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float gone = vLamp.x < 0.0 ? uBroken.x : uBroken.y;
        totalEmissiveRadiance *= 1.0 - gone;
        // Retakan bersilang di atas rumah lampu yang gelap.
        vec2 bent = vLamp + 0.02 * sin(vLamp.yx * vec2(41.0, 57.0));
        vec3 crack = abs(fract(vec3(bent.x * 6.0 + bent.y * 13.0, bent.y * 9.0 - bent.x * 11.0, bent.x * 15.0 + bent.y * 4.0) + 0.3) - 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03) + 0.4 * (1.0 - smoothstep(0.0, 0.05, min(crack.x, min(crack.y, crack.z)))), gone);`);
  };
  m.customProgramCacheKey = () => "lamp";
  return m;
}

/** Cat mobil berlapis pernis bening: warna di bawah, pantulan tajam di atasnya. */
function finish(source: THREE.MeshStandardMaterial, dents: DentUniforms): THREE.MeshStandardMaterial {
  if (source.name === "glass") {
    const glass = source.clone();
    glass.envMapIntensity = 1.5;
    glass.roughness = Math.min(glass.roughness, 0.06);
    return glass;
  }
  if (source.name === "rim") {
    // Aluminium berdebu rem: warna aslinya memantulkan langit sampai tampak seperti plastik putih.
    const rim = source.clone();
    rim.color.set("#7d8187");
    rim.roughness = Math.max(rim.roughness, 0.38);
    rim.envMapIntensity = 0.8;
    return rim;
  }
  if (source.name !== "paint") return source.clone();
  const paint = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(paint, source);
  Object.assign(paint, { metalness: 0.42, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.15 });
  paint.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, dents);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPaintPos;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPaintPos = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vPaintPos;\nuniform int uDents;\nuniform vec4 uDentSpot[${MOST_DENTS}];\nuniform vec3 uDentPush[${MOST_DENTS}];\n${DENT_HEAD}`)
      .replace("#include <roughnessmap_fragment>", PAINT_WEAR)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif (uDents > 0) normal = dentNormal(-vViewPosition, normal, sink, faceDirection);")
      .replace("#include <clearcoat_normal_fragment_begin>", "#include <clearcoat_normal_fragment_begin>\nif (uDents > 0) clearcoatNormal = normal;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - scar;");
  };
  paint.customProgramCacheKey = () => "paint";
  return paint;
}

/** Debu jalan menempel di bagian bawah bodi dan membuatnya lebih kusam. */
const PAINT_WEAR = /* glsl */ `#include <roughnessmap_fragment>
float sink = 0.0;
float scar = 0.0;
for (int i = 0; i < uDents; i++) dentAt(vPaintPos, uDentSpot[i], uDentPush[i], sink, scar);
if (uDents > 0) {${DENT_SCAR}}
{
  float dust = smoothstep(0.62, 0.2, vPaintPos.y) * (0.55 + 0.45 * sin(vPaintPos.z * 7.0) * sin(vPaintPos.x * 5.0 + vPaintPos.y * 23.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.175, 0.14), dust * 0.3);
  roughnessFactor = mix(roughnessFactor, 0.85, dust * 0.6);
}`;

/** Rakitan kendaraan detail dari satu GLB. Depan model menghadap -Z, fisika memakai +Z. */
export class CarModel {
  /** Mengikuti pose sasis. */
  readonly root = new THREE.Group();
  /** Koordinat kendaraan dengan y = 0 di permukaan jalan; motor miring di sini. */
  readonly frame = new THREE.Group();
  /** Helm pengendara motor, dipasang ke kepala oleh PlayerView. */
  readonly helmet: THREE.Object3D | null;
  private readonly steering: THREE.Group[] = [];
  private readonly spinning: THREE.Group[] = [];
  private readonly tail: THREE.MeshStandardMaterial[] = [];
  private readonly lamps: THREE.MeshStandardMaterial[] = [];
  private readonly paintwork: THREE.MeshStandardMaterial[] = [];
  private color = "";
  private readonly owned: THREE.Material[] = [];
  /** Bodi dan pintu, berikut bentuk aslinya. */
  private readonly panels: (Panel & { source: THREE.BufferGeometry })[] = [];
  /** 1 bila lampunya pecah: x sisi kiri, y sisi kanan. */
  private readonly broken = { front: { value: new THREE.Vector2() }, rear: { value: new THREE.Vector2() } };
  private damaged = 0;
  private readonly door: THREE.Object3D | null;
  private readonly helm: THREE.Object3D | null;
  private readonly ride: number;
  private helmTurn = 0;
  private lit = 0;
  private readonly hand = new THREE.Vector3();

  constructor(source: THREE.Object3D, readonly spec: VehicleSpec, paint: string, override?: THREE.Material) {
    this.ride = rideHeight(spec);
    this.frame.position.y = -this.ride;
    this.root.add(this.frame);
    const { body, wheel } = parts(source);
    const shell = body.clone();
    shell.rotation.y = Math.PI;
    this.frame.add(shell);
    this.door = this.attach(source, "Door");
    this.helm = this.attach(source, "Helm");
    this.helmet = source.getObjectByName("Helmet")?.clone() ?? null;
    const bodywork = new Set<THREE.Object3D>();
    for (const part of [shell, this.door]) part?.traverse((o) => bodywork.add(o));
    const W = spec.wheel;
    const corners: [boolean, number][] = spec.bike ? [[true, 0], [false, 0]] : [[true, 1], [true, -1], [false, 1], [false, -1]];
    for (const [front, side] of corners) {
      const steer = new THREE.Group();
      const spin = new THREE.Group();
      const mesh = wheel.clone();
      if (side < 0) mesh.rotation.y = Math.PI;
      spin.add(mesh);
      steer.add(spin);
      steer.position.set(side * (front ? W.trackFront : W.trackRear), W.radius, front ? W.frontZ : W.rearZ);
      this.frame.add(steer);
      this.steering.push(steer);
      this.spinning.push(spin);
    }
    for (const part of [this.root, this.helmet]) {
      part?.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        if (override) {
          o.material = override;
          return;
        }
        o.castShadow = true;
        o.receiveShadow = true;
        const original = o.material as THREE.MeshStandardMaterial;
        const dents = dentUniforms();
        const m = original.name === "headlight" ? lamp(original, this.broken.front) : original.name === "taillight" ? lamp(original, this.broken.rear) : finish(original, dents);
        if (bodywork.has(o)) {
          const hinged = this.door !== null && (o === this.door || o.parent === this.door);
          this.panels.push({ mesh: o, source: o.geometry, origin: hinged ? this.door!.position : NOWHERE, uniforms: m.name === "paint" ? dents : null });
        }
        this.owned.push(m);
        o.material = m;
        if (m.name === "paint") this.paintwork.push(m);
        if (m.name === "taillight") {
          m.emissive.set("#ff1a0d");
          this.tail.push(m);
        }
        if (m.name === "headlight") {
          m.emissive.set("#fff1d6");
          this.lamps.push(m);
        }
      });
    }
    this.setPaint(paint);
    this.setBrake(false);
  }

  setPaint(color: string): void {
    if (this.color === color) return;
    this.color = color;
    for (const m of this.paintwork) m.color.set(color);
  }

  /** Bagian bergerak dari GLB; titik putarnya adalah origin objek di Blender. */
  private attach(source: THREE.Object3D, name: string): THREE.Object3D | null {
    const part = source.getObjectByName(name)?.clone() ?? null;
    if (!part) return null;
    const holder = new THREE.Group();
    holder.rotation.y = Math.PI;
    holder.add(part);
    this.frame.add(holder);
    return part;
  }

  /** Samakan bodi dengan bekas tabrakannya; hanya bekerja bila ada yang berubah. */
  setDamage(damage: Damage): void {
    if (this.damaged === damage.version) return;
    this.damaged = damage.version;
    for (const panel of this.panels) press(panel, panel.source, damage.dents);
    this.broken.front.value.set(+damage.broken(1, 1), +damage.broken(1, -1));
    this.broken.rear.value.set(+damage.broken(-1, 1), +damage.broken(-1, -1));
  }

  /** 0 tertutup, 1 terbuka lebar. Engsel berada di depan pintu kanan. */
  setDoor(open: number): void {
    if (this.door) this.door.rotation.y = open * 1.12;
  }

  setHelm(steer: number): void {
    if (this.spec.bike) {
      // Stang berputar terhadap komstir yang miring ke belakang.
      this.helmTurn = steer * 0.75;
      if (this.helm) this.helm.rotation.set(0, this.helmTurn, 0);
      return;
    }
    this.helmTurn = steer * 3.2;
    if (this.helm) this.helm.rotation.z = this.helmTurn;
  }

  /** Titik genggam tangan di koordinat `frame`. `side` 1 untuk tangan kiri. */
  grip(side: 1 | -1): THREE.Vector3 {
    const { helm: h, bike } = this.spec;
    if (bike) {
      const head = 0.4;
      const [s, c] = [Math.sin(this.helmTurn), Math.cos(this.helmTurn)];
      const x = side * h.radius;
      const z = h.z - 0.085 - head;
      return this.hand.set(c * x + s * z, h.y + 0.035, head - s * x + c * z);
    }
    // Tangan ikut berputar sedikit saja; sisanya setir menggeser di telapak.
    const a = side * 1.25 + Math.max(-0.7, Math.min(0.7, this.helmTurn));
    const lift = Math.cos(a) * h.radius;
    const tilt = Math.hypot(1, h.lean);
    return this.hand.set(h.x + Math.sin(a) * h.radius, h.y + (lift * 1.05) / tilt, h.z - 0.05 + (lift * h.lean) / tilt);
  }

  setPose(p: Pose, lean = 0): void {
    this.root.position.set(p.x, p.y, p.z);
    this.root.quaternion.set(p.qx, p.qy, p.qz, p.qw);
    this.frame.rotation.z = -lean;
  }

  setWheels(wheels: readonly WheelState[], dt: number): void {
    wheels.forEach((w, i) => {
      const y = this.ride + w.mount.y - w.suspension;
      const g = this.steering[i];
      // Haluskan lompatan suspensi satu langkah agar roda tidak bergetar.
      g.position.y += (y - g.position.y) * Math.min(1, dt * 28);
      g.rotation.y = this.spec.bike && w.front ? this.helmTurn : w.steer;
      this.spinning[i].rotation.x = w.spin % (Math.PI * 2);
    });
  }

  /** `night` 0 siang sampai 1 malam; lampu depan dan belakang ikut menyala. */
  setLights(night: number): void {
    this.lit = night;
    for (const m of this.lamps) m.emissiveIntensity = 0.5 + night * 5;
  }

  setBrake(on: boolean): void {
    for (const m of this.tail) m.emissiveIntensity = on ? 2.6 + this.lit * 1.6 : 0.22 + this.lit * 1.1;
  }

  dispose(): void {
    for (const m of this.owned) m.dispose();
    for (const { mesh, source } of this.panels) if (mesh.geometry !== source) mesh.geometry.dispose();
    this.root.removeFromParent();
    this.helmet?.removeFromParent();
  }
}
