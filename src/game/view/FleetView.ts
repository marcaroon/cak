import * as THREE from "three";
import { interpolate } from "../core/GameSession";
import { cargoOf, chance, FLEET, FLEET_KINDS, hasGuest, type FleetKind, type FleetSpec } from "../traffic/fleet";
import { SERVICES } from "../people/acts/Ride";
import type { Actor, Mover, Traffic } from "../traffic/Traffic";
import type { Pose } from "../vehicle/VehicleSim";
import type { Dent } from "../vehicle/Damage";
import type { Visibility } from "../world/Visibility";
import { DENT_HEAD, DENT_SCAR } from "./dents";
import { BLANK, CELL_COUNT, GLYPH_SLOTS, liveryAtlas } from "./liveries";
import { artOf, dustOf, helmetOf, jacketOf, paintOf, plateOf, shirtOf } from "./paints";

/** Batas pemakaian model rapat; sesudahnya versi ringan dengan roda sederhana. */
const NEAR = 24;
/** Muatan dan papan atap tidak digambar lebih jauh dari ini. */
const CARGO = 70;
const CAPACITY = 110;

export type FleetParts = Map<string, THREE.BufferGeometry>;

/** Salinan atribut tanpa selingan. GLB yang dikecilkan menyimpan arah permukaan dengan jarak antartitik 8 byte. */
function flat(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  if (a instanceof THREE.InterleavedBufferAttribute) return new THREE.BufferAttribute((a.data.array as Int16Array).slice(), a.data.stride, a.normalized);
  return a.clone();
}

/** Salinan geometri dari GLB yang aman diubah. */
export function ownGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setIndex(source.index && source.index.clone());
  for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, flat(a));
  return g;
}

/** Ambil geometri per nama dari GLB armada dan hadapkan ke +Z seperti fisika. */
export function fleetParts(...scenes: THREE.Object3D[]): FleetParts {
  const parts: FleetParts = new Map();
  for (const scene of scenes) {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = ownGeometry(o.geometry as THREE.BufferGeometry);
      if (!o.name.startsWith("wheel")) g.rotateY(Math.PI);
      parts.set(o.name, g);
    });
  }
  return parts;
}

const VARYINGS = /* glsl */ `
varying vec3 vPaint;
varying vec3 vExtra;
varying vec3 vSignal;
varying vec2 vPart;
varying vec3 vPlace;
varying vec4 vDent;
varying vec3 vPush;
varying vec4 vTrait;
`;
const VERTEX_HEAD = /* glsl */ `
attribute vec3 aPaint;
attribute vec3 aExtra;
attribute vec3 aSignal;
attribute vec4 aDent;
attribute vec3 aPush;
attribute vec4 aTrait;
${VARYINGS}`;

/** Gambar dan huruf pelat dari satu atlas; tata letaknya di liveries.ts. */
const PICTURE_HEAD = /* glsl */ `
uniform sampler2D uArt;
float traitChance(float salt) { return fract(sin(vTrait.x * 912.7 + salt * 78.233) * 43758.5453); }
vec4 artAt(float place, vec2 at, vec2 dx, vec2 dy) {
  float code = floor(vTrait.y + 0.5);
  float cell = place < 0.5 ? mod(code, 32.0) : place < 1.5 ? mod(floor(code / 32.0), 32.0) : floor(code / 1024.0);
  if (cell > ${(CELL_COUNT - 0.5).toFixed(1)}) return vec4(0.0);
  vec2 size = vec2(0.25, 0.125);
  vec2 corner = vec2(mod(cell, 4.0), 7.0 - floor(cell / 4.0));
  return textureGrad(uArt, (corner + at) * size, dx * size, dy * size);
}
/** Tulisan pelat: "L 1234 AB" dan bulan serta tahun berlakunya. */
float plateInk(vec2 at, vec2 dx, vec2 dy) {
  bool top = at.y > 0.32;
  vec2 grid = top ? vec2(9.4, 1.55) : vec2(17.0, 3.7);
  vec2 p = top ? vec2(at.x * 9.4 - 0.2, (at.y - 0.33) * 1.55) : vec2(at.x * 17.0 - 6.0, (at.y - 0.04) * 3.7);
  float slot = floor(p.x);
  if (p.y < 0.0 || p.y > 1.0 || slot < 0.0 || slot > (top ? 8.0 : 4.0)) return 0.0;
  float glyph;
  if (top) {
    glyph = slot == 0.0 ? 21.0 : slot == 1.0 || slot == 6.0 ? 36.0 : slot == 2.0 ? floor(vTrait.z * 0.1 + 0.01) : slot < 6.0 ? floor(traitChance(slot + 20.0) * 10.0) : 10.0 + floor(traitChance(slot + 20.0) * 26.0);
  } else {
    float month = 1.0 + floor(traitChance(31.0) * 12.0);
    glyph = slot == 0.0 ? floor(month / 10.0) : slot == 1.0 ? mod(month, 10.0) : slot == 2.0 ? 37.0 : slot == 3.0 ? 2.0 : 7.0 + floor(traitChance(32.0) * 3.0);
  }
  vec2 size = vec2(${(1 / GLYPH_SLOTS).toFixed(5)}, 0.125);
  return textureGrad(uArt, vec2(glyph + fract(p.x), p.y) * size, dx * grid * size, dy * grid * size).a;
}
`;

type Finish = "near" | "plain" | "glass";

/**
 * Satu shader untuk semua kendaraan warga. Koordinat UV membawa kelas permukaan; ditulis oleh
 * carkit.py. `uNight` disediakan CityLight, jadi material ini harus melewati `CityLight.apply`.
 * Kelas: 0 cat, 1 biasa, 2 kaca, 3 lampu depan, 4 lampu belakang, 5 sein, 6 papan menyala, 7 helm,
 * 8 hitam mengilap, 9 pelat nomor; mulai 10 bidang bergambar: 10 stiker di atas cat, 20 stiker di
 * atas warna sendiri, 30 huruf pelat, 40 papan bertulisan menyala. Kelas di bawah 10 memakai UV.y
 * untuk kekasaran.
 */
function fleetMaterial(finish: Finish, art: THREE.Texture): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  if (finish === "near") {
    // Bagian dalam bodi terlihat lewat kaca. Bayangan tetap dari sisi belakang seperti benda pejal lain.
    material.side = THREE.DoubleSide;
    material.shadowSide = THREE.BackSide;
  }
  if (finish === "glass") Object.assign(material, { transparent: true, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uArt = { value: art };
    shader.vertexShader = (VERTEX_HEAD + shader.vertexShader).replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vPaint = aPaint; vExtra = aExtra; vSignal = aSignal; vPart = vec2(uv.x, 1.0 - uv.y); vPlace = position; vDent = aDent; vPush = aPush; vTrait = aTrait;
      if (aDent.w > 0.0 && vPart.x < 0.5) {
        float far = distance(position, aDent.xyz) / aDent.w;
        transformed.xz += aPush.xy * aPush.z * 0.5 * pow(max(0.0, 1.0 - far * far), 2.0);
      }`,
    );
    shader.fragmentShader = (VARYINGS + DENT_HEAD + PICTURE_HEAD + shader.fragmentShader)
      .replace(
        "#include <color_fragment>",
        `vec2 partX = vec2(dFdx(vPart.x), dFdx(vPart.y));
        vec2 partY = vec2(dFdy(vPart.x), dFdy(vPart.y));
        float family = floor(vPart.x * 0.1 + 0.001);
        float part = family > 0.5 ? family * 10.0 : floor(vPart.x + 0.5);
        float grain = family > 0.5 ? 0.45 : clamp(vPart.y, 0.05, 1.0);
        diffuseColor.rgb *= vColor.rgb;
        vec3 shine = vec3(0.0);
        vec3 plate = vec3(0.86);
        float style = mod(floor(vTrait.z + 0.5), 10.0);
        if (style == 2.0) plate = vec3(0.86, 0.56, 0.03);
        if (part == 0.0 || part == 10.0) diffuseColor.rgb *= vPaint;
        else if (part == 7.0) diffuseColor.rgb = vExtra;
        else if (part == 9.0) diffuseColor.rgb = plate;
        else if (part == 30.0) {
          vec2 at = vec2(vPart.x - 30.0, vPart.y);
          diffuseColor.rgb = mix(plate, vec3(0.012), plateInk(at, partX, partY));
          // Garis biru penanda kendaraan listrik.
          if (style == 3.0 && at.y < 0.07) diffuseColor.rgb = vec3(0.02, 0.16, 0.5);
        }
        if (part == 10.0 || part == 20.0 || part == 40.0) {
          float place = floor(vPart.x - part);
          vec4 print = artAt(place, vec2(fract(vPart.x), vPart.y), partX, partY);
          if (part == 40.0) shine = print.rgb;
          else diffuseColor.rgb = diffuseColor.rgb * (1.0 - print.a) + print.rgb;
        }
        bool sheen = part == 2.0 || part == 8.0;
        float inside = 0.0;
        #ifdef DOUBLE_SIDED
        if (!gl_FrontFacing) {
          inside = 1.0;
          diffuseColor.rgb = vec3(0.022, 0.023, 0.025);
          grain = 0.9;
          sheen = false;
        }
        #endif
        // Debu jalan mengendap di bagian bawah badan.
        float dust = vTrait.w * smoothstep(0.85, 0.12, vPlace.y) * (0.6 + 0.4 * sin(vPlace.z * 7.0 + vTrait.x * 40.0) * sin(vPlace.x * 5.0 + vPlace.y * 21.0));
        if (part == 2.0) dust = 0.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.13), dust * 0.42);
        grain = mix(grain, 0.85, dust * 0.7);
        float sink = 0.0;
        float scar = 0.0;
        if (vDent.w > 0.0) dentAt(vPlace, vDent, vPush, sink, scar);`,
      )
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = sheen ? 0.09 : grain;
        if (sink > 0.0 && part == 0.0) {${DENT_SCAR}}`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = sheen ? 0.35 : (part == 0.0 && vPart.y < 0.5 && inside < 0.5 ? 0.38 * (1.0 - dust) : 0.0);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif (vDent.w > 0.0) normal = dentNormal(-vViewPosition, normal, sink, faceDirection);")
      // Hanya cat bodi dan helm yang berpernis; kain, karet, dan plastik tetap kusam.
      .replace("#include <clearcoat_normal_fragment_begin>", "#include <clearcoat_normal_fragment_begin>\nfloat lacquer = inside < 0.5 && (part == 0.0 && vPart.y < 0.5 || part == 10.0 || part == 7.0) ? (1.0 - scar) * (1.0 - dust) : 0.0;\nif (vDent.w > 0.0) clearcoatNormal = normal;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= lacquer;")
      .replace(
        "#include <emissivemap_fragment>",
        `float awake = step(-0.5, vSignal.x) * step(sink, 0.012) * (1.0 - inside);
        if (part == 3.0) totalEmissiveRadiance += vec3(1.0, 0.93, 0.78) * awake * (0.3 + uNight * 6.0);
        else if (part == 4.0) totalEmissiveRadiance += vec3(1.0, 0.05, 0.025) * awake * (0.08 + uNight * 1.3 + vSignal.x * 3.2);
        else if (part == 5.0) totalEmissiveRadiance += vec3(1.0, 0.42, 0.04) * step(sink, 0.012) * (1.0 - inside) * (vPlace.x > 0.0 ? vSignal.y : vSignal.z) * 3.4;
        else if (part == 6.0) totalEmissiveRadiance += vec3(1.0, 0.62, 0.22) * awake * (0.35 + uNight * 2.2);
        else if (part == 40.0) totalEmissiveRadiance += shine * awake * (0.75 + uNight * 1.6);`,
      );
    if (finish === "glass") {
      // Kaca film: gelap dari samping, dan makin memantul bila dilihat serong.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        "diffuseColor.a = mix(0.5, 0.96, pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.5));\n#include <opaque_fragment>",
      );
    }
  };
  material.customProgramCacheKey = () => `fleet-${finish}`;
  return material;
}

interface Look {
  paint: THREE.Color;
  extra: THREE.Color;
  /** Benih, petak gambar, pelat, dan debu; dikirim apa adanya ke shader. */
  trait: readonly [seed: number, art: number, plate: number, dust: number];
}

/** Pisahkan segitiga kaca supaya bisa digambar tembus pandang sesudah bagian lain. */
function splitGlass(g: THREE.BufferGeometry): { solid: number[]; glass: number[] } {
  const uv = g.getAttribute("uv");
  const index = g.getIndex()!;
  const [solid, glass]: number[][] = [[], []];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    (Math.round(uv.getX(a)) === 2 ? glass : solid).push(a, index.getX(i + 1), index.getX(i + 2));
  }
  return { solid, glass };
}

/** Sekumpulan instance satu geometri; diisi ulang tiap frame. */
class Batch {
  readonly mesh: THREE.InstancedMesh;
  /** Kacanya, memakai data instance yang sama. */
  readonly pane: THREE.InstancedMesh | null = null;
  private readonly data: Record<"aPaint" | "aExtra" | "aSignal" | "aDent" | "aPush" | "aTrait", THREE.InstancedBufferAttribute>;
  /** Banyaknya kendaraan penyok di daftar ini, sekarang dan pada frame sebelumnya. */
  private hurt = 0;
  private wasHurt = 0;

  constructor(readonly near: boolean, source: THREE.BufferGeometry, materials: Record<Finish, THREE.Material>, capacity: number, shadow: boolean) {
    this.data = { aPaint: instanced(capacity), aExtra: instanced(capacity), aSignal: instanced(capacity), aDent: instanced(capacity, 4), aPush: instanced(capacity), aTrait: instanced(capacity, 4) };
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries({ ...source.attributes, ...this.data })) g.setAttribute(name, a);
    g.setIndex(source.index);
    const { solid, glass } = near && source.index ? splitGlass(source) : { solid: [], glass: [] };
    const clear = glass.length > 0;
    if (clear) g.setIndex(solid);
    this.mesh = this.build(g, clear ? materials.near : materials.plain, capacity);
    this.mesh.castShadow = shadow;
    if (!clear) return;
    const panes = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) panes.setAttribute(name, a);
    panes.setIndex(glass);
    this.pane = this.build(panes, materials.glass, capacity);
    this.pane.instanceMatrix = this.mesh.instanceMatrix;
  }

  private build(g: THREE.BufferGeometry, material: THREE.Material, capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(g, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    return mesh;
  }

  begin(): void {
    this.mesh.count = 0;
    this.wasHurt = this.hurt;
    this.hurt = 0;
  }

  add(matrix: THREE.Matrix4, { paint, extra, trait }: Look, brake = 0, left = 0, right = 0, dent: Dent | null = null): void {
    const i = this.mesh.count;
    if (i >= this.mesh.instanceMatrix.count) return;
    const { aPaint, aExtra, aSignal, aDent, aPush, aTrait } = this.data;
    this.mesh.setMatrixAt(i, matrix);
    paint.toArray(aPaint.array, i * 3);
    extra.toArray(aExtra.array, i * 3);
    aSignal.setXYZ(i, brake, left, right);
    aTrait.setXYZW(i, trait[0], trait[1], trait[2], trait[3]);
    if (dent) {
      aDent.setXYZW(i, dent.x, dent.y, dent.z, dent.radius);
      aPush.setXYZ(i, dent.nx, dent.nz, dent.depth);
      this.hurt++;
    } else aDent.setW(i, 0);
    this.mesh.count = i + 1;
  }

  end(): void {
    const n = this.mesh.count;
    this.mesh.visible = n > 0;
    if (this.pane) {
      this.pane.count = n;
      this.pane.visible = n > 0;
    }
    if (!n) return;
    const { aDent, aPush } = this.data;
    for (const a of [this.mesh.instanceMatrix, ...Object.values(this.data)]) {
      // Penyok jarang ada; datanya hanya dikirim selama ada yang penyok dan sekali sesudahnya.
      if ((a === aDent || a === aPush) && !this.hurt && !this.wasHurt) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const m of [this.mesh, this.pane]) {
      m?.geometry.dispose();
      m?.dispose();
    }
  }
}

const instanced = (capacity: number, size = 3) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);

/** Roda sangat sederhana untuk jarak jauh: ban hitam dan pelek abu-abu. */
function plainWheel(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 0.6, 9, 1).rotateZ(Math.PI / 2).toNonIndexed();
  const count = g.getAttribute("position").count;
  const color = new Float32Array(count * 4);
  const uv = new Float32Array(count * 2);
  const normal = g.getAttribute("normal");
  const position = g.getAttribute("position");
  for (let i = 0; i < count; i++) {
    const cap = Math.abs(normal.getX(i)) > 0.9 && Math.hypot(position.getY(i), position.getZ(i)) < 0.5;
    const tone = cap ? 0.5 : 0.008;
    color.set([tone, tone, tone, 1], i * 4);
    uv.set([1, 0.2], i * 2);
  }
  // Empat komponen seperti warna dari GLB, supaya shadernya sama.
  g.setAttribute("color", new THREE.BufferAttribute(color, 4));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

const BLANKS = BLANK * (1 + 32 + 1024);
const TURN = Math.PI * 2;
/** Jenis yang sering muncul bersamaan mendapat daftar lebih panjang. */
const CROWDED = new Set(["motor", "bebek", "mpv", "hatchback", "wheel_cast", "wheel_wire", "rider_m", "rider_f"]);

/** Menggambar semua kendaraan warga dan kendaraan parkir dengan instancing. */
export class FleetView {
  readonly group = new THREE.Group();
  private readonly art: THREE.Texture;
  private readonly materials: Record<Finish, THREE.Material>;
  private readonly batches = new Map<string, Batch>();
  private readonly shades: Shades;
  private readonly looks = new Map<number, { body: Look; rider: Look; people: Look[]; spec: FleetSpec; rim: string; cargo: ReturnType<typeof cargoOf>; load: THREE.Matrix4 | null }>();
  private readonly pose: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly base = new THREE.Matrix4();
  private readonly part = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly spin = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly bare: Look = { paint: new THREE.Color(1, 1, 1), extra: new THREE.Color(1, 1, 1), trait: [0, BLANKS, 0, 0] };
  private cast = true;

  constructor(parts: FleetParts, anisotropy = 4) {
    this.art = liveryAtlas(anisotropy);
    this.materials = { near: fleetMaterial("near", this.art), plain: fleetMaterial("plain", this.art), glass: fleetMaterial("glass", this.art) };
    const plain = plainWheel();
    this.make("wheel_far", plain, CAPACITY * 3, false);
    this.shades = new Shades(CAPACITY * 2);
    this.group.add(this.shades.mesh);
    this.add(parts);
  }

  private make(name: string, source: THREE.BufferGeometry, capacity: number, near: boolean): THREE.Object3D[] {
    const batch = new Batch(near, source, this.materials, capacity, near && this.cast);
    this.batches.set(name, batch);
    const made = batch.pane ? [batch.mesh, batch.pane] : [batch.mesh];
    this.group.add(...made);
    return made;
  }

  /** Tambahkan jenis yang modelnya baru datang. Mengembalikan benda barunya. */
  add(parts: FleetParts): THREE.Object3D[] {
    const made: THREE.Object3D[] = [];
    for (const [name, source] of parts) {
      if (this.batches.has(name)) continue;
      const near = !name.endsWith("_far");
      const crowded = CROWDED.has(near ? name : name.slice(0, -4));
      made.push(...this.make(name, source, name.startsWith("wheel") ? 100 : near ? (crowded ? 48 : 20) : crowded ? CAPACITY : 44, near));
    }
    return made;
  }

  /** Model badan dan pelengkap wajib jenis ini sudah ada. */
  has(kind: FleetKind): boolean {
    const { model, extras } = FLEET[kind];
    return this.batches.has(model) && this.batches.has(`${model}_far`) && extras.every((e) => e.share < 1 || this.batches.has(e.part));
  }

  /** Jenis yang sudah siap digambar. */
  get kinds(): FleetKind[] {
    return FLEET_KINDS.filter((k) => this.has(k));
  }

  set shadows(on: boolean) {
    this.cast = on;
    for (const b of this.batches.values()) b.mesh.castShadow = on && b.near;
    this.shades.strength = on ? 0.5 : 0.8;
  }

  private look(a: Actor) {
    let c = this.looks.get(a.id);
    if (!c) {
      if (this.looks.size > 600) this.looks.clear();
      const { kind, seed } = a;
      const spec = FLEET[kind];
      const helmet = new THREE.Color(helmetOf(seed));
      const people = Array.from({ length: 1 + spec.guests.length }, (_, i): Look => ({ ...this.bare, paint: new THREE.Color(shirtOf(seed, i)) }));
      const cargo = cargoOf(spec, seed);
      const load = cargo && new THREE.Matrix4().compose(new THREE.Vector3(...cargo.at), new THREE.Quaternion(), new THREE.Vector3(...(cargo.scale ?? [1, 1, 1])));
      c = {
        body: { paint: new THREE.Color(paintOf(kind, seed)), extra: helmet, trait: [seed, artOf(kind, seed), plateOf(kind, seed), dustOf(kind, seed)] },
        rider: { paint: new THREE.Color(kind === "ojek" ? "#1c8a3f" : jacketOf(seed)), extra: helmet, trait: this.bare.trait },
        people, spec, rim: spec.rims[Math.floor(chance(seed, 3) * spec.rims.length)], cargo, load,
      };
      this.looks.set(a.id, c);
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
        const { size } = FLEET[a.kind];
        // Yang dekat selalu digambar karena bayangannya bisa jatuh ke layar.
        if (d > NEAR + size.l / 2 && !view.disc(pose.x, pose.z, size.l / 2 + 0.6, pose.y + size.h + 0.6)) continue;
        this.draw(a, d, flash, ridden);
      }
    }
    for (const b of this.batches.values()) b.end();
    this.shades.end();
  }

  private draw(a: Actor, distance: number, flash: number, ridden: (a: Actor) => boolean): void {
    const { pose, base, at, turn, one, part, local } = this;
    const { body, rider, people, spec, rim, cargo, load } = this.look(a);
    const { wheel, size, posture } = spec;
    const near = distance < NEAR + size.l / 2;
    base.compose(at.set(pose.x, pose.y, pose.z), turn.set(pose.qx, pose.qy, pose.qz, pose.qw), one);
    const suffix = near ? "" : "_far";
    // Nilai negatif mematikan semua lampu kendaraan yang parkir.
    const brake = a.state === "parked" ? -1 : a.braking ? 1 : 0;
    const [left, right] = [a.blink > 0 ? flash : 0, a.blink < 0 ? flash : 0];
    this.batches.get(spec.model + suffix)?.add(base, body, brake, left, right, a.dent);
    if (cargo && load && distance < CARGO) this.batches.get(cargo.part)?.add(part.multiplyMatrices(base, load), body, brake);
    if (posture && a.rider && !ridden(a)) {
      const [x, y, z] = posture.shift ?? [0, 0, 0];
      const name = posture.body + (posture.body === "sport" || posture.body === "pedal" || a.rider === 1 ? "_m" : "_f");
      this.batches.get(name + suffix)?.add(part.multiplyMatrices(base, local.makeTranslation(x, y, z)), rider);
    }
    if (near) this.seat(a, spec, people);
    const single = !wheel.trackFront;
    const wheels = this.batches.get(near ? rim : "wheel_far") ?? this.batches.get("wheel_far")!;
    const thick = near ? 1 : spec.bike ? 0.5 : 1;
    for (const front of [true, false]) {
      const track = front ? wheel.trackFront : wheel.trackRear;
      for (const side of track ? [1, -1] : [0]) {
        this.euler.set(a.spin % TURN, (front && (single || !spec.bike) ? a.steer : 0) + (side < 0 ? Math.PI : 0), 0, "YXZ");
        if (side < 0) this.euler.x *= -1;
        local.compose(at.set(side * track, wheel.radius, front ? wheel.frontZ : wheel.rearZ), this.spin.setFromEuler(this.euler), this.scale.set(wheel.radius * thick, wheel.radius, wheel.radius));
        wheels.add(part.multiplyMatrices(base, local), this.bare);
      }
    }
    if (near && posture?.crank) {
      const { y, z, ratio } = posture.crank;
      local.makeRotationX((a.spin * ratio) % TURN).setPosition(0, y, z);
      this.batches.get("crank")?.add(part.multiplyMatrices(base, local), this.bare);
    }
    if (pose.y < 0.6 && 1 - 2 * (pose.qx * pose.qx + pose.qz * pose.qz) > 0.7) this.shades.add(pose, size);
  }

  /** Sopir dan penumpang di balik kaca. Kendaraan parkir kosong, dan sopir yang turun tidak ikut digambar. */
  private seat(a: Actor, { driver, guests }: FleetSpec, people: Look[]): void {
    if (a.state === "parked" || a.id < 0) return;
    const { base, part, local } = this;
    if (driver && !a.vacant) this.batches.get(chance(a.seed, 11) < 0.76 ? "driver_m" : "driver_f")?.add(part.multiplyMatrices(base, local.makeTranslation(...driver)), people[0]);
    // Kursi yang akan dipakai pemain dikosongkan sejak kendaraannya dicegat.
    const taken = (a as Mover).hail ? SERVICES[a.kind]?.seat : null;
    guests.forEach((spot, i) => {
      if (!hasGuest(a.seed, i) || (taken && Math.hypot(spot[0] - taken.x, spot[2] - taken.z) < 0.45)) return;
      this.batches.get(chance(a.seed, 40 + i) < 0.5 ? "guest_m" : "guest_f")?.add(part.multiplyMatrices(base, local.makeTranslation(...spot)), people[i + 1]);
    });
  }

  private readonly scale = new THREE.Vector3();

  dispose(): void {
    for (const b of this.batches.values()) b.dispose();
    for (const m of Object.values(this.materials)) m.dispose();
    this.art.dispose();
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
