import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { MapManifest } from "../geo/mapTypes";
import type { ChunkRequest, ChunkResponse } from "./chunk.worker";
import { readCells, type Cell } from "./cells";
import { createChunkSurfaces, createPole } from "./chunkColliders";
import type { FixedLights } from "./CityLight";
import type { ChunkGeometry } from "./chunkGeometry";
import { chunkDistance, planChunks, type ChunkRect, type Focus } from "./chunkPlan";
import type { WorldMaterials } from "./materials";
import { SPOT, SPOT_FIELDS, type Spot } from "../people/acts/spots";
import type { Post } from "../people/Pedestrians";
import { roleAt } from "../people/workplaces";
import type { MeshArrays } from "./meshBuilder";
import { LooseProps, type Plot } from "./LooseProps";
import { PARK_PLATE, PLATE } from "./layers";
import { LOOSE } from "./looseKinds";
import { meshAttributes, uploadOnce } from "./meshAttributes";
import type { PropGeometries } from "./propGeometry";
import type { SkyShade } from "./SkyShade";
import { planting, Scatter, type Planting } from "./Scatter";
import type { Visibility } from "./Visibility";

type Rapier = typeof RAPIER;

const COLLIDER_IN = 110;
const COLLIDER_OUT = 230;
/**
 * Satu chunk punya sampai 1.600 tiang, dan setiap tiang menambah kerja fisika di tiap
 * langkah. Cukup yang ada di dekat pemain: warga paling jauh berjarak 92 m.
 */
const POLE_IN = 100;
const POLE_OUT = 120;
/** Pindah sejauh ini di antara dua rencana berarti dipindahkan, bukan berkendara. */
const JUMP = 25;
/** Pohon lebih jauh dari ini memakai versi ringan. */
const TREE_LOD = 110;
/** Gedung sampai jarak ini masuk peta bayangan yang rinci; yang lebih jauh dibayangi SkyShade. */
const SHADOW_RANGE = 105;
const MAX_PROPS = 1500;
const REPLAN_MS = 200;
const RETRY_MS = 6000;
const MAX_IN_FLIGHT = 4;
/** Pot, jeruji, kursi, dan benda kecil lain digambar sampai sejauh bagian jarak pandang ini. */
const FINE_SHARE = 0.25;
/** Satu titik peta bayangan sekitar 10 cm, jadi bayangan benda kecil hanya digambar di sekitar pemain. */
const FINE_SHADOW = 16;
const NONE = { index: new Uint32Array(0), uv: new Float32Array(0), tint: new Uint8Array(0) };

/** Satu petak 64 m: mesh sendiri di atas buffer chunk yang sama. */
interface Patch {
  mesh: THREE.Mesh;
  /** Bagian indeks milik petak ini; `coarse` bila benda kecilnya ditinggalkan. */
  start: number;
  count: number;
  coarse: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  top: number;
  casts: boolean;
  /** Tidak terlihat, tetapi bayangannya mungkin terlihat. */
  shadowOnly: boolean;
  /** Cukup dekat sehingga benda kecilnya ikut membuat bayangan. */
  close: boolean;
}

interface LiveChunk {
  rect: ChunkRect;
  geometry: ChunkGeometry;
  group: THREE.Group;
  colliders: RAPIER.Collider[] | null;
  /** Collider tiang yang dekat, dan nomor tiang yang bendanya sudah roboh. */
  posts: Map<number, RAPIER.Collider>;
  gone: Set<number>;
  plot: Plot;
  patches: Patch[];
  /** Kotak pembatas seluruh petak. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  top: number;
  /** Benda rebah seperti air dan pelat nama; tampil bersama chunk. */
  extras: THREE.Object3D[];
  trees: (Planting | null)[];
  lamps: (Planting | null)[];
  disposables: { dispose(): void }[];
}

export interface StreamerOptions {
  rapier: Rapier;
  world: RAPIER.World;
  manifest: MapManifest;
  baseUrl: string;
  materials: WorldMaterials;
  props: PropGeometries;
  shade: SkyShade;
  viewDistance: number;
}

/**
 * Memuat dan melepas chunk 256 m di sekitar mobil. Parsing dan triangulasi
 * berjalan di worker; thread utama hanya mengunggah paling banyak satu chunk
 * per frame supaya tidak tersendat.
 */
export class ChunkStreamer {
  readonly group = new THREE.Group();
  viewDistance: number;
  failed: string | null = null;
  /** Bertambah setiap kali ada chunk masuk atau keluar. */
  version = 0;
  /**
   * Layar pemuatan: minta semua chunk awal sekaligus. Saat itu thread utama sibuk
   * menyusun shader, jadi permintaan yang menunggu giliran membuat worker menganggur.
   */
  loading = true;

  /** Gerobak, kursi, pot, dan benda lain yang roboh saat ditabrak. */
  readonly loose: LooseProps;

  private readonly rects: ChunkRect[];
  private readonly live = new Map<string, LiveChunk>();
  private readonly pending = new Set<string>();
  private readonly retryAt = new Map<string, number>();
  private readonly arrived: ChunkGeometry[] = [];
  private readonly workers: Worker[];
  private nextWorker = 0;
  private wanted: string[] = [];
  private planAt = -Infinity;
  private planned = { x: Infinity, z: Infinity };
  private readonly trees: Scatter[];
  private readonly lamps: Scatter[];
  private drawn = 0;
  private total = 0;

  constructor(private readonly options: StreamerOptions) {
    const size = options.manifest.chunkSize;
    this.loose = new LooseProps(options.rapier, options.world);
    this.viewDistance = options.viewDistance;
    this.rects = options.manifest.chunks.map((id) => {
      const [cx, cz] = id.split("_").map(Number);
      return { id, x0: cx * size, z0: cz * size, x1: (cx + 1) * size, z1: (cz + 1) * size };
    });
    const { props, materials } = options;
    this.trees = props.trees.map(({ near, far }, i) => new Scatter(near, far, materials.trees[i], MAX_PROPS, TREE_LOD));
    this.lamps = props.lamps.map((g) => new Scatter(g, null, materials.lamp, MAX_PROPS, Infinity));
    this.group.add(...[...this.trees, ...this.lamps].map((s) => s.group));
    this.workers = [0, 1].map(() => {
      const worker = new Worker(new URL("./chunk.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<ChunkResponse>) => this.receive(e.data);
      return worker;
    });
  }

  dispose(): void {
    for (const w of this.workers) w.terminate();
    for (const id of [...this.live.keys()]) this.unload(id);
    for (const s of [...this.trees, ...this.lamps]) s.dispose();
  }

  /** `drawn` dari `total` petak kota digambar pada frame terakhir. */
  get stats(): { live: number; pending: number; colliders: number; drawn: number; total: number } {
    let colliders = 0;
    for (const c of this.live.values()) colliders += (c.colliders?.length ?? 0) + c.posts.size;
    return { live: this.live.size, pending: this.pending.size + this.arrived.length, colliders, drawn: this.drawn, total: this.total };
  }

  /** Lampu jalan dan muka toko di semua chunk yang tampil. */
  *fixedLights(): Generator<FixedLights> {
    for (const { geometry } of this.live.values()) yield geometry;
  }

  /** Pohon dalam `reach` meter; jenisnya sesuai urutan di berkas chunk. */
  treesNear(x: number, z: number, reach: number): { x: number; z: number; scale: number; type: number }[] {
    const found: { x: number; z: number; scale: number; type: number }[] = [];
    for (const { rect, geometry: { origin, trees } } of this.live.values()) {
      if (chunkDistance(rect, x, z) > reach) continue;
      trees.forEach((rows, type) => {
        for (let i = 0; i < rows.length; i += 5) {
          const at = { x: rows[i] + origin[0], z: rows[i + 2] + origin[1], scale: rows[i + 4], type };
          if (Math.hypot(at.x - x, at.z - z) < reach) found.push(at);
        }
      });
    }
    return found;
  }

  /** Gerobak makanan terdekat dalam `range` meter. */
  vendorNear(x: number, z: number, range: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let least = range;
    for (const { geometry: { origin, vendors } } of this.live.values()) {
      for (let i = 0; i < vendors.length; i += 2) {
        const at = { x: vendors[i] + origin[0], z: vendors[i + 1] + origin[1] };
        const d = Math.hypot(at.x - x, at.z - z);
        if (d >= least) continue;
        least = d;
        best = at;
      }
    }
    return best;
  }

  /** Penjual dan pembeli kaki lima dalam `range` meter, yang terdekat dulu. */
  postsNear(x: number, z: number, range: number, count: { trade: number; idle: number }, raining: boolean): Post[] {
    const found: { post: Post; d: number }[] = [];
    for (const { geometry: { id, origin, posts, vendors } } of this.live.values()) {
      const carts = Array.from({ length: vendors.length / 2 }, (_, i) => ({ x: vendors[i * 2] + origin[0], z: vendors[i * 2 + 1] + origin[1] }));
      for (let i = 0; i < posts.length; i += 4) {
        const [px, pz] = [posts[i] + origin[0], posts[i + 1] + origin[1]];
        const d = Math.hypot(px - x, pz - z);
        // Bangku tanpa atap kosong saat hujan.
        const idle = posts[i + 3] >> 1;
        if (d >= range || (raining && idle === 1)) continue;
        const seat = posts[i + 3] % 2 > 0;
        const role = roleAt(px, pz, seat, idle, carts);
        if (role !== null) found.push({ d, post: { key: `${id}/${i}`, x: px, z: pz, yaw: posts[i + 2], seat, idle: idle > 0, role } });
      }
    }
    const near = found.sort((a, b) => a.d - b.d).map((f) => f.post);
    return [...near.filter((p) => !p.idle).slice(0, count.trade), ...near.filter((p) => p.idle).slice(0, count.idle)];
  }

  /** Kursi, lapak, dan halte dalam `range` meter, yang terdekat dulu. */
  spotsNear(x: number, z: number, range: number, kind: number): Spot[] {
    const found: { spot: Spot; d: number }[] = [];
    for (const { geometry: { origin, spots } } of this.live.values()) {
      for (let i = 0; i < spots.length; i += SPOT_FIELDS) {
        const d = spots[i] === kind ? Math.hypot(spots[i + 1] + origin[0] - x, spots[i + 2] + origin[1] - z) : Infinity;
        if (d < range) found.push({ d, spot: { kind, x: spots[i + 1] + origin[0], z: spots[i + 2] + origin[1], yaw: spots[i + 3], a: spots[i + 4], b: spots[i + 5] } });
      }
    }
    return found.sort((a, b) => a.d - b.d).map((f) => f.spot);
  }

  /** Kemajuan chunk dalam radius tertentu, untuk layar pemuatan. */
  progress(x: number, z: number, radius: number): { ready: number; total: number } {
    const near = this.rects.filter((r) => chunkDistance(r, x, z) <= radius);
    return { ready: near.filter((r) => this.live.has(r.id)).length, total: near.length };
  }

  /** Benar bila permukaan trotoar dan tembok di titik ini sudah bisa disentuh. */
  solid(x: number, z: number): boolean {
    const size = this.options.manifest.chunkSize;
    return !!this.live.get(`${Math.floor(x / size)}_${Math.floor(z / size)}`)?.colliders;
  }

  /** Paksa percobaan ulang chunk yang gagal. */
  retry(): void {
    this.failed = null;
    this.retryAt.clear();
    this.planAt = -Infinity;
  }

  update(focus: Focus, now: number): void {
    if (now - this.planAt >= REPLAN_MS || Math.hypot(focus.x - this.planned.x, focus.z - this.planned.z) > JUMP) {
      this.planAt = now;
      this.planned = { x: focus.x, z: focus.z };
      this.plan(focus, now);
    }
    const next = this.arrived.shift();
    if (next) this.mount(next, focus);
  }

  /**
   * Tampilkan hanya petak, pohon, dan lampu yang mungkin terlihat dari kamera.
   * `reach` adalah jangkauan bayangan matahari; 0 bila bayangan dimatikan.
   */
  cull(view: Visibility, x: number, z: number, reach: number): void {
    // Chunk di belakang atau di samping kamera tidak bisa menutupi apa pun.
    for (const c of this.live.values()) if (c.geometry.occluders.length && view.box(c.x0, c.z0, c.x1, c.z1, Infinity)) view.addWalls(c.geometry.occluders, c.geometry.origin[0], c.geometry.origin[1]);
    view.finish();
    this.drawn = this.total = 0;
    const scatters = [...this.trees, ...this.lamps];
    const fine = this.viewDistance * FINE_SHARE * view.power;
    for (const s of scatters) {
      s.shadows = reach > 0;
      s.begin();
    }
    for (const c of this.live.values()) {
      this.total += c.patches.length;
      const shades = reach > 0 && boxDistance(c, x, z) < SHADOW_RANGE;
      const seen = view.box(c.x0, c.z0, c.x1, c.z1, c.top);
      c.group.visible = seen || shades;
      if (!c.group.visible) continue;
      for (const o of c.extras) o.visible = seen;
      for (const p of c.patches) {
        const visible = seen && view.box(p.x0, p.z0, p.x1, p.z1, p.top);
        const d = boxDistance(p, x, z);
        const casts = shades && p.casts && d < SHADOW_RANGE;
        const count = d < fine ? p.count : p.coarse;
        p.mesh.geometry.setDrawRange(p.start, count);
        p.mesh.castShadow = casts;
        p.mesh.visible = (visible || casts) && count > 0;
        p.shadowOnly = !visible;
        p.close = d < FINE_SHADOW;
        if (visible) this.drawn++;
      }
      c.trees.forEach((p, i) => p && this.trees[i].add(p, view, x, z, reach));
      c.lamps.forEach((p, i) => p && this.lamps[i].add(p, view, x, z, reach));
    }
    for (const s of scatters) s.end();
  }

  private plan(focus: Focus, now: number): void {
    const { load, keep } = planChunks(this.rects, focus, this.viewDistance);
    this.wanted = load;
    for (const id of this.live.keys()) if (!keep.has(id)) this.unload(id);
    for (const id of load) {
      if (!this.loading && this.pending.size >= MAX_IN_FLIGHT) break;
      if (this.live.has(id) || this.pending.has(id) || this.arrived.some((g) => g.id === id)) continue;
      if ((this.retryAt.get(id) ?? 0) > now) continue;
      this.request(id);
    }
    for (const chunk of this.live.values()) this.refresh(chunk, focus);
  }

  private request(id: string): void {
    this.pending.add(id);
    const message: ChunkRequest = { id, baseUrl: new URL(this.options.baseUrl, window.location.href).href, waterLevel: this.options.manifest.waterLevel };
    this.workers[this.nextWorker].postMessage(message);
    this.nextWorker = (this.nextWorker + 1) % this.workers.length;
  }

  private receive(message: ChunkResponse): void {
    this.pending.delete(message.id);
    if ("error" in message) {
      this.failed = message.error;
      this.retryAt.set(message.id, performance.now() + RETRY_MS);
      return;
    }
    this.arrived.push(message.geometry);
    // Isi kembali antrean segera, tanpa menunggu jadwal perencanaan berikutnya.
    this.planAt = -Infinity;
  }

  private mount(geometry: ChunkGeometry, focus: Focus): void {
    if (!this.wanted.includes(geometry.id) || this.live.has(geometry.id)) return;
    const { materials } = this.options;
    const [ox, oz] = geometry.origin;
    const group = new THREE.Group();
    group.position.set(ox, 0, oz);
    group.matrixAutoUpdate = false;
    group.updateMatrix();
    const plant = (data: Float32Array) => (data.length ? planting(data, ox, oz) : null);
    const plot: Plot = {
      origin: geometry.origin, props: geometry.props, mesh: geometry.buildings, fallen: new Set(),
      free: (first, count) => this.free(chunk, first, count),
      touch: (first, count, x, z, reach, top, from) => this.touch(chunk, first, count, x, z, reach, top, from),
    };
    const chunk: LiveChunk = {
      rect: this.rects.find((r) => r.id === geometry.id)!, geometry, group, colliders: null, posts: new Map(), gone: new Set(), plot, patches: [], disposables: [], extras: [],
      x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, top: 0,
      trees: geometry.trees.map(plant), lamps: geometry.lamps.map(plant),
    };
    const add = (object: THREE.Mesh, receive: boolean) => {
      object.matrixAutoUpdate = false;
      object.receiveShadow = receive;
      group.add(object);
      chunk.extras.push(object);
    };
    // Gedung digambar sebelum jalan: tanah di belakangnya tidak perlu diwarnai.
    this.addPatches(chunk, geometry.buildings, geometry.buildingCells, materials.facade, true, -2);
    this.addPatches(chunk, geometry.surfaces, geometry.surfaceCells, materials.surface, false, -1);
    if (geometry.water) {
      const g = new THREE.BufferGeometry();
      const count = geometry.water.position.length;
      g.setAttribute("position", new THREE.BufferAttribute(geometry.water.position, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from({ length: count }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(new THREE.BufferAttribute(geometry.water.index, 1));
      chunk.disposables.push(g);
      add(new THREE.Mesh(g, materials.water), true);
    }
    const plates = this.streetPlates(geometry, chunk);
    if (plates) add(plates, false);

    this.group.add(group);
    group.updateMatrixWorld(true);
    this.live.set(geometry.id, chunk);
    this.options.shade.put(ox / this.options.manifest.chunkSize, oz / this.options.manifest.chunkSize, geometry.skyline);
    this.version++;
    this.refresh(chunk, focus);
  }

  /** Sesuaikan collider menurut jarak terbaru. */
  private refresh(chunk: LiveChunk, focus: Focus): void {
    const here = chunkDistance(chunk.rect, focus.x, focus.z);
    const ahead = chunkDistance(chunk.rect, focus.x + focus.vx * 2.5, focus.z + focus.vz * 2.5);
    const d = Math.min(here, ahead);
    if (!chunk.colliders && d < COLLIDER_IN) this.addColliders(chunk);
    else if (chunk.colliders && here > COLLIDER_OUT) this.removeColliders(chunk);
    if (chunk.colliders) this.plant(chunk, focus);
  }

  /** Pasang penghalang tiang yang mendekat, lepas yang menjauh. */
  private plant(chunk: LiveChunk, { x, z }: Focus): void {
    const { rapier, world } = this.options;
    const { geometry, posts, gone } = chunk;
    const { poles, origin } = geometry;
    for (let i = 0; i < poles.length / 4; i++) {
      const d = Math.hypot(poles[i * 4] + origin[0] - x, poles[i * 4 + 1] + origin[1] - z);
      if (d < POLE_IN) {
        if (!posts.has(i) && !gone.has(i)) posts.set(i, createPole(rapier, world, geometry, i));
      } else if (d > POLE_OUT) {
        const post = posts.get(i);
        if (!post) continue;
        posts.delete(i);
        world.removeCollider(post, false);
      }
    }
  }

  private addColliders(chunk: LiveChunk): void {
    chunk.colliders = createChunkSurfaces(this.options.rapier, this.options.world, chunk.geometry);
    this.loose.add(chunk.plot);
  }

  private removeColliders(chunk: LiveChunk): void {
    for (const c of [...(chunk.colliders ?? []), ...chunk.posts.values()]) this.options.world.removeCollider(c, false);
    chunk.colliders = null;
    chunk.posts.clear();
    this.loose.remove(chunk.plot);
  }

  /** Benda yang berdiri di tiang ini roboh: lepas penghalangnya. */
  private free(chunk: LiveChunk, first: number, count: number): void {
    for (let i = first; i < first + count; i++) {
      chunk.gone.add(i);
      const post = chunk.posts.get(i);
      if (!post) continue;
      chunk.posts.delete(i);
      this.options.world.removeCollider(post, true);
    }
  }

  /** Unggah hanya vertex benda yang bergerak, dan lebarkan petak asalnya supaya tidak ikut tersembunyi. */
  private touch(chunk: LiveChunk, first: number, count: number, x: number, z: number, reach: number, top: number, from: { x: number; z: number }): void {
    const g = chunk.patches.find((p) => p.casts)?.mesh.geometry;
    if (!g) return;
    const position = g.getAttribute("position") as THREE.BufferAttribute;
    position.addUpdateRange(first * 3, count * 3);
    position.needsUpdate = true;
    const facing = (g.getAttribute("normal") as unknown as THREE.InterleavedBufferAttribute).data;
    facing.addUpdateRange(first * 4, count * 4);
    facing.needsUpdate = true;
    for (const p of chunk.patches) {
      if (!p.casts || from.x < p.x0 - 1 || from.x > p.x1 + 1 || from.z < p.z0 - 1 || from.z > p.z1 + 1) continue;
      if (x - reach >= p.x0 && x + reach <= p.x1 && z - reach >= p.z0 && z + reach <= p.z1 && top <= p.top) continue;
      [p.x0, p.z0, p.x1, p.z1, p.top] = [Math.min(p.x0, x - reach), Math.min(p.z0, z - reach), Math.max(p.x1, x + reach), Math.max(p.z1, z + reach), Math.max(p.top, top)];
      [chunk.x0, chunk.z0, chunk.x1, chunk.z1, chunk.top] = [Math.min(chunk.x0, p.x0), Math.min(chunk.z0, p.z0), Math.max(chunk.x1, p.x1), Math.max(chunk.z1, p.z1), Math.max(chunk.top, p.top)];
      const [ox, oz] = chunk.geometry.origin;
      p.mesh.geometry.boundingSphere = sphereOf({ x0: p.x0 - ox, y0: 0, z0: p.z0 - oz, x1: p.x1 - ox, y1: p.top, z1: p.z1 - oz });
    }
  }

  /** Gerobak yang roboh berhenti berjualan dan lampunya padam; bangku yang roboh tidak lagi diduduki. */
  shut(kind: number, x: number, z: number): void {
    for (const { geometry: { origin, vendors, posts, shops, spots } } of this.live.values()) {
      const [lx, lz] = [x - origin[0], z - origin[1]];
      const reach = kind === LOOSE.cart ? 1.2 : kind === LOOSE.stool ? 0.3 : kind === LOOSE.bench ? 0.7 : 0;
      for (let i = 0; i < spots.length; i += SPOT_FIELDS) {
        if ((spots[i] === SPOT.stall) === (kind === LOOSE.cart) && Math.hypot(spots[i + 1] - lx, spots[i + 2] - lz) < reach) spots[i + 1] = 1e7;
      }
      const clear = (list: Float32Array, step: number, range: number, when: (i: number) => boolean = () => true) => {
        for (let i = 0; i < list.length; i += step) if (Math.hypot(list[i] - lx, list[i + 1] - lz) < range && when(i)) list[i] = 1e7;
      };
      if (kind === LOOSE.cart) {
        clear(vendors, 2, 1.2);
        clear(shops, 6, 0.8);
        this.version++;
      } else if (kind === LOOSE.stool || kind === LOOSE.bench) clear(posts, 4, kind === LOOSE.stool ? 0.4 : 0.9, (i) => posts[i + 3] % 2 > 0);
    }
  }

  private unload(id: string): void {
    const chunk = this.live.get(id);
    if (!chunk) return;
    this.removeColliders(chunk);
    this.group.remove(chunk.group);
    for (const d of chunk.disposables) d.dispose();
    this.live.delete(id);
    this.options.shade.drop(chunk.rect.x0 / this.options.manifest.chunkSize, chunk.rect.z0 / this.options.manifest.chunkSize);
    this.version++;
  }

  /** Pecah satu mesh chunk menjadi petak-petak yang berbagi buffer dan bisa disembunyikan sendiri. */
  private addPatches(chunk: LiveChunk, m: MeshArrays, cells: Float32Array, material: THREE.Material, casts: boolean, order: number): void {
    if (!m.index.length) return;
    const [ox, oz] = chunk.geometry.origin;
    const attributes = meshAttributes(m);
    const index = uploadOnce(new THREE.BufferAttribute(m.position.length / 3 < 65536 ? new Uint16Array(m.index) : m.index, 1));
    // Posisi dan arah gedung tetap disimpan: benda yang roboh mengubahnya.
    for (const a of casts ? [attributes.uv, attributes.tint] : [attributes.position, attributes.uv, attributes.tint]) uploadOnce(a);
    // Hanya atributnya yang memegang larik ini, supaya memorinya benar-benar lepas sesudah diunggah.
    m.index = NONE.index;
    m.uv = NONE.uv;
    m.tint = NONE.tint;
    for (const cell of readCells(cells)) {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(attributes)) g.setAttribute(name, a);
      g.setIndex(index);
      g.setDrawRange(cell.start, cell.count);
      g.boundingSphere = sphereOf(cell);
      chunk.disposables.push(g);
      const mesh = new THREE.Mesh(g, material);
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      const patch: Patch = { mesh, start: cell.start, count: cell.count, coarse: cell.coarse, x0: cell.x0 + ox, z0: cell.z0 + oz, x1: cell.x1 + ox, z1: cell.z1 + oz, top: cell.y1, casts, shadowOnly: false, close: true };
      // Peta bayangan digambar lebih dulu tanpa memanggil ini, jadi hanya gambar utamanya yang dikosongkan.
      let drawn = 0;
      mesh.onBeforeRender = () => {
        drawn = g.drawRange.count;
        if (patch.shadowOnly) g.setDrawRange(cell.start, -1);
      };
      mesh.onAfterRender = () => g.setDrawRange(cell.start, drawn);
      mesh.onBeforeShadow = () => {
        drawn = g.drawRange.count;
        if (!patch.close) g.setDrawRange(cell.start, cell.coarse);
      };
      mesh.onAfterShadow = () => g.setDrawRange(cell.start, drawn);
      chunk.patches.push(patch);
      chunk.group.add(mesh);
      chunk.x0 = Math.min(chunk.x0, patch.x0);
      chunk.z0 = Math.min(chunk.z0, patch.z0);
      chunk.x1 = Math.max(chunk.x1, patch.x1);
      chunk.z1 = Math.max(chunk.z1, patch.z1);
      chunk.top = Math.max(chunk.top, patch.top);
    }
  }

  private streetPlates(geometry: ChunkGeometry, chunk: LiveChunk): THREE.Mesh | null {
    const { signs, street } = this.options.materials;
    const position: number[] = [];
    const normal: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (const s of geometry.signs) {
      const rect = signs.rect(s.name);
      if (!rect) continue;
      const { y: low, w, h } = s.park ? PARK_PLATE : PLATE;
      // Pelat menghadap pengemudi yang datang, yaitu berlawanan dengan arah jalan.
      for (const face of [-1, 1]) {
        const nx = Math.cos(s.heading) * face;
        const nz = Math.sin(s.heading) * face;
        const rx = nz;
        const rz = -nx;
        const base = position.length / 3;
        for (const [k, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
          position.push(s.x + nx * 0.055 + rx * (w / 2) * k, low + y * h, s.z + nz * 0.055 + rz * (w / 2) * k);
          normal.push(nx, 0, nz);
          uv.push(k < 0 ? rect[0] : rect[2], y ? rect[3] : rect[1]);
        }
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    if (!index.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    chunk.disposables.push(g);
    return new THREE.Mesh(g, street);
  }
}

function sphereOf(c: Omit<Cell, "start" | "count" | "coarse">): THREE.Sphere {
  const box = new THREE.Box3(new THREE.Vector3(c.x0, c.y0, c.z0), new THREE.Vector3(c.x1, c.y1, c.z1));
  return box.getBoundingSphere(new THREE.Sphere());
}

function boxDistance(b: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number): number {
  return Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
}
