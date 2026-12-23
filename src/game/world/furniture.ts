import type { ChunkData } from "../geo/mapTypes";
import { AD_LAYERS, FACADE, FURNITURE, LIT, RAISED_Y, SIGN_LAYERS, SIGNS_PER_LAYER } from "./layers";
import { WHITE, type MeshBuilder, type Rgb } from "./meshBuilder";

const CM = 0.01;
const STEEL: Rgb = [128, 134, 136];
const DARK: Rgb = [38, 40, 42];
const CONCRETE: Rgb = [188, 184, 176];
const WOOD: Rgb = [134, 88, 52];
const LEAF: Rgb = [70, 104, 46];
const CART_COLORS: Rgb[] = [[36, 96, 158], [186, 52, 40], [40, 122, 82], [226, 168, 44], [218, 214, 202]];
const TARPS: Rgb[] = [[34, 92, 168], [214, 92, 36], [32, 128, 96], [200, 44, 52]];
const STOOLS: Rgb[] = [[204, 44, 40], [36, 92, 180], [36, 140, 84]];

const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const choose = <T,>(list: readonly T[], seed: number, salt: number): T => list[Math.floor(pick(seed, salt) * list.length)];

/**
 * Bingkai lokal satu benda: `f` mengarah ke jalan, `s` menyusuri trotoar.
 * Semua ukuran dalam meter dari permukaan trotoar.
 */
class Stand {
  readonly fx: number;
  readonly fz: number;

  constructor(readonly mesh: MeshBuilder, readonly x: number, readonly z: number, angle: number, readonly y = RAISED_Y) {
    this.fx = Math.cos(angle);
    this.fz = Math.sin(angle);
  }

  at(f: number, y: number, s: number): [number, number, number] {
    return [this.x + this.fx * f - this.fz * s, this.y + y, this.z + this.fz * f + this.fx * s];
  }

  /** Balok dengan setengah ukuran (depan, tinggi, samping). */
  box(f: number, y: number, s: number, hf: number, hy: number, hs: number, color: Rgb, layer: number = FACADE.metal): void {
    const [x, cy, z] = this.at(f, y, s);
    this.mesh.box(x, cy, z, this.fx, this.fz, hf, hy, hs, color, layer, y - hy > 0.25);
  }

  post(f: number, s: number, y0: number, y1: number, r: number, color: Rgb, sides = 6): void {
    const [x, , z] = this.at(f, 0, s);
    this.mesh.cylinder(x, this.y + y0, this.y + y1, z, r, sides, color, FACADE.metal);
  }

  /** Bidang dua sisi; titik sudut (f, y, s) berurutan melingkar. */
  sheet(points: [number, number, number][], color: Rgb, layer: number = FACADE.metal, uv: [number, number, number, number] = [0, 0, 0.5, 0.5], back = true): void {
    const p = points.map((q) => this.at(...q)) as [number, number, number][];
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    const normal = [n[0] / len, n[1] / len, n[2] / len] as const;
    this.mesh.quad(p[0], p[1], p[2], p[3], normal, uv, color, layer);
    if (back) this.mesh.quad(p[1], p[0], p[3], p[2], [-normal[0], -normal[1], -normal[2]], uv, color, layer);
  }

  /** Roda pipih yang menggelinding searah `f` (`along`) atau searah `s`. */
  wheel(f: number, s: number, r: number, along = true): void {
    const sides = 10;
    const rim = (a: number, k: number, w: number): [number, number, number] => (along ? [f + Math.cos(a) * r * k, r + Math.sin(a) * r * k, s + w] : [f + w, r + Math.sin(a) * r * k, s + Math.cos(a) * r * k]);
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * 6.2832, ((i + 1) / sides) * 6.2832];
      this.sheet([rim(a, 1, 0), rim(b, 1, 0), rim(b, 0.84, 0), rim(a, 0.84, 0)], DARK);
      this.sheet([rim(a, 1, -0.025), rim(b, 1, -0.025), rim(b, 1, 0.025), rim(a, 1, 0.025)], DARK, FACADE.metal, undefined, false);
      if (i % 2 === 0) this.sheet([rim(a, 0.84, 0), rim(a + 0.05, 0.84, 0), rim(a + 0.3, 0.06, 0), rim(a, 0.06, 0)], STEEL);
    }
  }

  /** Semak atau buah: bola bersudut kasar. */
  blob(f: number, y: number, s: number, r: number, color: Rgb, squash = 0.8): void {
    const { mesh } = this;
    const base = mesh.vertexCount;
    const rows = 4;
    const sides = 7;
    for (let j = 0; j <= rows; j++) {
      const e = (j / rows - 0.5) * Math.PI;
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const [nf, ny, ns] = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
        // Kedua kutub harus satu titik agar kulitnya tertutup.
        const wobble = j === 0 || j === rows ? r : r * (0.88 + 0.24 * pick(i % sides, j + r));
        const [x, py, z] = this.at(f + nf * wobble, y + ny * wobble * squash, s + ns * wobble);
        mesh.vertex(x, py, z, this.fx * nf - this.fz * ns, ny, this.fz * nf + this.fx * ns, 0.5, 0.5, color, FACADE.metal, 0.62 + 0.38 * (j / rows));
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < sides; i++) {
        const k = base + j * (sides + 1) + i;
        mesh.triangle(k, k + sides + 1, k + 1);
        mesh.triangle(k + 1, k + sides + 1, k + sides + 2);
      }
    }
  }
}

/** UV satu papan nama toko. */
export function signUv(id: number): { layer: number; uv: [number, number, number, number] } {
  const v0 = (id % SIGNS_PER_LAYER) / SIGNS_PER_LAYER;
  return { layer: FACADE.sign + (Math.floor(id / SIGNS_PER_LAYER) % SIGN_LAYERS), uv: [0.004, v0 + 0.004, 0.996, v0 + 1 / SIGNS_PER_LAYER - 0.004] };
}
/** Papan yang menjual makanan, untuk gerobak kaki lima. */
const FOOD_SIGNS = [1, 4, 6, 8, 12, 17, 19, 22, 23, 26, 29, 30];

function utilityPole(p: Stand, seed: number): void {
  p.post(0, 0, 0, 8.6, 0.13, CONCRETE, 7);
  p.box(0, 8.1, 0, 0.05, 0.05, 0.85, STEEL);
  for (const s of [-0.72, 0, 0.72]) p.post(0, s, 8.15, 8.33, 0.045, [150, 92, 60], 5);
  p.box(0.02, 6.35, 0, 0.07, 0.16, 0.16, DARK);
  if (pick(seed, 1) < 0.22) {
    p.post(0.42, 0, 6.5, 7.5, 0.3, [142, 148, 146], 9);
    p.box(0.2, 6.9, 0, 0.24, 0.05, 0.06, STEEL);
  }
  // Tempelan iklan sedot WC dan kos-kosan yang selalu ada di tiang.
  for (let i = 0; i < 3; i++) {
    if (pick(seed, 10 + i) < 0.45) continue;
    const y = 1.35 + pick(seed, 20 + i) * 0.7;
    p.sheet([[0.137, y, -0.08], [0.137, y, 0.08], [0.137, y + 0.2, 0.08], [0.137, y + 0.2, -0.08]], choose([[236, 224, 120], [232, 232, 226], [220, 120, 96]] as Rgb[], seed, 30 + i));
  }
}

function cart(p: Stand, seed: number, shops: number[]): void {
  const body = choose(CART_COLORS, seed, 1);
  const tarp = choose(TARPS, seed, 2);
  const { layer, uv } = signUv(choose(FOOD_SIGNS, seed, 3));
  p.box(0, 0.78, 0, 0.36, 0.32, 0.8, body);
  p.box(0, 1.12, 0, 0.42, 0.025, 0.88, WOOD);
  // Etalase kaca: rangka tipis dengan isi berwarna.
  p.box(-0.05, 1.42, 0, 0.26, 0.27, 0.66, [120, 134, 138], FACADE.metal);
  p.sheet([[0.215, 1.2, 0.62], [0.215, 1.2, -0.62], [0.215, 1.64, -0.62], [0.215, 1.64, 0.62]], WHITE, FACADE.warung + LIT, [0.08, 0.12, 0.92, 0.72], false);
  for (const [f, s] of [[0.38, 0.8], [0.38, -0.8], [-0.34, 0.8], [-0.34, -0.8]]) p.post(f, s, 1.1, 2.08, 0.018, STEEL, 4);
  p.sheet([[0.75, 2.0, 1.02], [0.75, 2.0, -1.02], [-0.5, 2.2, -1.02], [-0.5, 2.2, 1.02]], tarp);
  p.sheet([[0.76, 1.74, 0.98], [0.76, 1.74, -0.98], [0.76, 2.0, -0.98], [0.76, 2.0, 0.98]], WHITE, layer + LIT, uv, false);
  p.sheet([[0.75, 1.74, -0.98], [0.75, 1.74, 0.98], [0.75, 2.0, 0.98], [0.75, 2.0, -0.98]], tarp, FACADE.metal, undefined, false);
  p.wheel(0.02, 0.86, 0.34);
  p.wheel(0.02, -0.86, 0.34);
  p.post(-0.1, -1.1, 0, 0.62, 0.16, [70, 130, 70], 8);
  for (let i = 0; i < 3; i++) {
    const s = -0.9 + i * 0.75;
    p.post(-0.95 - pick(seed, 40 + i) * 0.25, s, 0, 0.42, 0.14, choose(STOOLS, seed, 5), 7);
  }
  const [x, , z] = p.at(0.2, 0, 0);
  shops.push(x, z, p.fx, p.fz, 1.8, 0);
}

function bins(p: Stand): void {
  ([[46, 128, 70], [222, 176, 44], [188, 48, 42]] as Rgb[]).forEach((color, i) => {
    const s = (i - 1) * 0.4;
    p.box(0, 0.5, s, 0.17, 0.32, 0.16, color);
    p.box(0, 0.85, s, 0.19, 0.03, 0.18, DARK);
  });
  p.box(-0.02, 0.12, 0, 0.05, 0.04, 0.62, STEEL);
}

function bench(p: Stand): void {
  for (const s of [-0.62, 0.62]) {
    p.box(0, 0.21, s, 0.2, 0.21, 0.03, [24, 58, 46]);
    p.box(-0.21, 0.62, s, 0.025, 0.22, 0.03, [24, 58, 46]);
  }
  for (const f of [-0.12, 0, 0.12]) p.box(f, 0.44, 0, 0.05, 0.018, 0.78, WOOD);
  for (const y of [0.62, 0.78]) p.box(-0.18, y, 0, 0.015, 0.055, 0.78, WOOD);
}

function planter(p: Stand, seed: number): void {
  p.box(0, 0.26, 0, 0.3, 0.26, 0.62, CONCRETE, FACADE.blank);
  p.box(0, 0.53, 0, 0.33, 0.025, 0.65, [214, 210, 200], FACADE.blank);
  for (let i = 0; i < 3; i++) p.blob((pick(seed, 50 + i) - 0.5) * 0.12, 0.66 + pick(seed, i) * 0.12, (i - 1) * 0.36, 0.34, [LEAF[0] + i * 12, LEAF[1] + i * 10, LEAF[2]], 0.7);
  const bloom = choose([[226, 86, 120], [240, 176, 52], [236, 236, 226]] as Rgb[], seed, 8);
  for (let i = 0; i < 9; i++) p.blob((pick(seed, 20 + i) - 0.5) * 0.5, 0.8 + pick(seed, 30 + i) * 0.12, (i - 4) * 0.13, 0.055, bloom, 1);
}

function shelter(p: Stand, seed: number, shops: number[]): void {
  const green: Rgb = [30, 104, 78];
  for (const s of [-1.6, 1.6]) {
    p.post(-0.62, s, 0, 2.45, 0.05, green);
    p.box(-0.05, 2.4, s, 0.62, 0.04, 0.04, green);
  }
  p.sheet([[0.75, 2.34, 1.85], [0.75, 2.34, -1.85], [0, 2.58, -1.85], [0, 2.58, 1.85]], [54, 128, 104]);
  p.sheet([[0, 2.58, 1.85], [0, 2.58, -1.85], [-0.75, 2.46, -1.85], [-0.75, 2.46, 1.85]], [54, 128, 104]);
  p.sheet([[0.76, 2.2, 1.85], [0.76, 2.2, -1.85], [0.76, 2.36, -1.85], [0.76, 2.36, 1.85]], [226, 224, 214]);
  const ad = Math.floor(pick(seed, 2) * AD_LAYERS * 2);
  const v0 = (ad % 2) / 2;
  p.sheet([[-0.6, 0.75, 1.5], [-0.6, 0.75, -0.6], [-0.6, 1.8, -0.6], [-0.6, 1.8, 1.5]], WHITE, FACADE.ads + (ad >> 1) + LIT, [0.004, v0 + 0.004, 0.996, v0 + 0.496]);
  p.box(-0.35, 0.46, 0, 0.2, 0.025, 1.3, WOOD);
  for (const s of [-1.1, 1.1]) p.box(-0.35, 0.22, s, 0.14, 0.22, 0.03, STEEL);
  const [x, , z] = p.at(-0.4, 0, 0);
  shops.push(x, z, p.fx, p.fz, 3.2, 1);
}

function stopSign(p: Stand): void {
  p.post(0, 0, 0, 2.7, 0.035, STEEL);
  // Rambu biru dengan siluet bus putih, dibaca dari kedua arah.
  p.box(0, 2.42, 0, 0.27, 0.27, 0.015, [26, 74, 158]);
  for (const s of [-0.019, 0.019]) {
    const flat = (f0: number, y0: number, f1: number, y1: number, color: Rgb) => p.sheet([[f0, y0, s], [f1, y0, s], [f1, y1, s], [f0, y1, s]], color);
    flat(-0.17, 2.3, 0.17, 2.56, WHITE);
    flat(-0.14, 2.42, 0.14, 2.53, [26, 74, 158]);
    flat(-0.13, 2.26, -0.07, 2.3, WHITE);
    flat(0.07, 2.26, 0.13, 2.3, WHITE);
  }
}

function noParking(p: Stand): void {
  p.post(0, 0, 0, 2.55, 0.032, STEEL);
  // `f` searah laju, jadi muka rambu berada di sisi -f.
  const disc = (r: number, f: number, color: Rgb) => {
    for (let i = 0; i < 12; i += 1) {
      const [a, b] = [(i / 12) * 6.2832, ((i + 1) / 12) * 6.2832];
      p.sheet([[f, 2.3, 0], [f, 2.3 + Math.sin(a) * r, Math.cos(a) * r], [f, 2.3 + Math.sin(b) * r, Math.cos(b) * r], [f, 2.3, 0]], color);
    }
  };
  disc(0.29, -0.036, [196, 32, 34]);
  disc(0.225, -0.04, [240, 240, 236]);
  const stroke = (s0: number, y0: number, s1: number, y1: number, color: Rgb, f: number) => p.sheet([[f, y0, s0], [f, y0, s1], [f, y1, s1], [f, y1, s0]], color);
  stroke(-0.07, 2.17, -0.03, 2.43, DARK, -0.044);
  stroke(-0.03, 2.39, 0.07, 2.43, DARK, -0.044);
  stroke(-0.03, 2.28, 0.07, 2.32, DARK, -0.044);
  stroke(0.04, 2.31, 0.08, 2.4, DARK, -0.044);
  p.sheet([[-0.048, 2.47, -0.18], [-0.048, 2.44, -0.21], [-0.048, 2.13, 0.18], [-0.048, 2.16, 0.21]], [196, 32, 34]);
}

function billboard(p: Stand, seed: number): void {
  p.post(-0.2, 0, 0, 6.2, 0.19, [96, 102, 104], 10);
  p.box(1.6, 6.05, 0, 2.3, 0.08, 0.1, STEEL);
  p.box(1.6, 7.25, 0, 2.35, 1.2, 0.09, DARK);
  for (const side of [1, -1]) {
    const ad = Math.floor(pick(seed, side + 3) * AD_LAYERS * 2);
    const v0 = (ad % 2) / 2;
    const s = side * 0.1;
    // Sudut kiri bawah gambar bergantung pada sisi yang dilihat.
    const [f0, f1] = side > 0 ? [-0.65, 3.85] : [3.85, -0.65];
    p.sheet([[f0, 6.12, s], [f1, 6.12, s], [f1, 8.38, s], [f0, 8.38, s]], WHITE, FACADE.ads + (ad >> 1) + LIT, [0.004, v0 + 0.004, 0.996, v0 + 0.496], false);
  }
}

function becak(p: Stand, seed: number): void {
  const paint = choose([[34, 78, 160], [30, 126, 84], [178, 40, 44], [226, 160, 36]] as Rgb[], seed, 1);
  // Becak menghadap menyusuri trotoar (sumbu s); penumpang duduk di depan.
  for (const f of [-0.5, 0.5]) p.wheel(f, 0.55, 0.33, false);
  p.wheel(0, -1.0, 0.33, false);
  p.box(0, 0.5, 0.55, 0.4, 0.05, 0.42, paint);
  p.box(0, 0.62, 0.5, 0.36, 0.08, 0.3, [150, 34, 38]);
  p.box(0, 0.85, 0.16, 0.38, 0.3, 0.05, paint);
  for (const f of [-0.4, 0.4]) p.box(f, 0.72, 0.5, 0.03, 0.16, 0.36, paint);
  const hood: [number, number][] = [[1.12, 0.1], [1.52, 0.18], [1.68, 0.5], [1.6, 0.92]];
  for (let i = 0; i + 1 < hood.length; i++) p.sheet([[-0.42, hood[i][0], hood[i][1]], [0.42, hood[i][0], hood[i][1]], [0.42, hood[i + 1][0], hood[i + 1][1]], [-0.42, hood[i + 1][0], hood[i + 1][1]]], i % 2 ? [226, 222, 208] : paint);
  p.box(0, 0.62, -0.5, 0.025, 0.025, 0.62, DARK);
  p.box(0, 0.82, -0.72, 0.09, 0.035, 0.13, DARK);
  p.post(0, -0.72, 0.6, 0.82, 0.02, STEEL, 4);
  p.box(0, 1.0, -0.12, 0.34, 0.018, 0.018, STEEL);
}

/** Perabot trotoar satu chunk. `poles` menerima x, z, jari-jari, tinggi untuk collider. */
export function addFurniture(mesh: MeshBuilder, data: ChunkData, poles: number[], shops: number[], vendors: number[]): void {
  data.furniture.forEach(([xc, zc, angle, kind], i) => {
    const x = xc * CM;
    const z = zc * CM;
    const seed = xc * 0.013 + zc * 0.0071 + i;
    const p = new Stand(mesh, x, z, angle);
    const solid = (r: number, h: number, f = 0, s = 0) => {
      const [px, , pz] = p.at(f, 0, s);
      poles.push(px, pz, r, h);
    };
    switch (kind) {
      case FURNITURE.utilityPole:
        utilityPole(p, seed);
        return solid(0.14, 6);
      case FURNITURE.cart:
        cart(p, seed, shops);
        vendors.push(x, z);
        solid(0.42, 1.6, 0, -0.42);
        return solid(0.42, 1.6, 0, 0.42);
      case FURNITURE.bin:
        bins(p);
        return solid(0.3, 1);
      case FURNITURE.bench:
        bench(p);
        return solid(0.35, 0.6);
      case FURNITURE.planter:
        planter(p, seed);
        return solid(0.42, 0.7);
      case FURNITURE.shelter:
        shelter(p, seed, shops);
        solid(0.08, 2.4, -0.62, -1.6);
        return solid(0.08, 2.4, -0.62, 1.6);
      case FURNITURE.stopSign:
        stopSign(p);
        return solid(0.06, 2.6);
      case FURNITURE.noParking:
        noParking(p);
        return solid(0.06, 2.6);
      case FURNITURE.billboard:
        billboard(p, seed);
        return solid(0.22, 6, -0.2);
      case FURNITURE.becak:
        becak(p, seed);
        solid(0.42, 1.5, 0, 0.5);
        return solid(0.25, 1, 0, -0.8);
    }
  });
  for (const [x0, z0, x1, z1] of data.wires) addWires(mesh, x0 * CM, z0 * CM, x1 * CM, z1 * CM);
}

/** Tiga kabel listrik dan satu ikat kabel telepon yang melendut di antara tiang. */
function addWires(mesh: MeshBuilder, x0: number, z0: number, x1: number, z1: number): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  if (len < 1) return;
  const nx = -(z1 - z0) / len;
  const nz = (x1 - x0) / len;
  const strands: [number, number, number, number][] = [[-0.72, 8.36, 0.012, 0.32], [0, 8.36, 0.012, 0.38], [0.72, 8.36, 0.012, 0.35], [0.08, 6.38, 0.032, 0.62], [-0.05, 6.22, 0.018, 0.85]];
  const steps = 7;
  for (const [side, height, r, sag] of strands) {
    const base = mesh.vertexCount;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const drop = sag * (len / 32) * 4 * t * (1 - t);
      const x = x0 + (x1 - x0) * t + nx * side;
      const y = RAISED_Y + height - drop;
      const z = z0 + (z1 - z0) * t + nz * side;
      // Penampang segitiga cukup untuk kabel setipis ini.
      for (const [a, b] of [[0, 1], [0.87, -0.5], [-0.87, -0.5]]) mesh.vertex(x + nx * a * r, y + b * r, z + nz * a * r, nx * a, b, nz * a, 0.5, 0.5, [24, 25, 26], FACADE.metal);
    }
    for (let i = 0; i < steps; i++) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [base + i * 3 + k, base + i * 3 + ((k + 1) % 3)];
        mesh.triangle(a, b, a + 3);
        mesh.triangle(b, b + 3, a + 3);
      }
    }
  }
}
