import type { BuildingData, ChunkData } from "../geo/mapTypes";
import { FACADE, FURNITURE, RAISED_Y, TELECOM_Y } from "./layers";
import { WHITE, type MeshBuilder, type Rgb } from "./meshBuilder";

/**
 * Tempelan pada bangunan: talang, tritisan jendela, unit AC, balkon, besi cor
 * yang mencuat, parabola, dan kabel sambungan rumah dari tiang listrik.
 */

const CM = 0.01;
const PVC: Rgb[] = [[222, 220, 212], [168, 172, 172], [206, 196, 176]];
const CANOPY: Rgb[] = [[176, 82, 58], [70, 112, 130], [150, 152, 148], [96, 128, 92], [214, 208, 194]];
const REBAR: Rgb = [112, 66, 42];
const CABLE: Rgb = [24, 25, 26];
const DISH: Rgb = [196, 198, 194];

const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 9301.7 + salt * 49.297) * 43758.5453;
  return v - Math.floor(v);
};

type V3 = [number, number, number];

/** Bingkai satu sisi dinding: `t` meter dari tengah (kanan dilihat dari luar), `d` ke arah luar. */
export interface Face {
  mx: number;
  mz: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  len: number;
}
const at = (f: Face, t: number, y: number, d: number): V3 => [f.mx + f.tx * t + f.nx * d, y, f.mz + f.tz * t + f.nz * d];

function slab(mesh: MeshBuilder, f: Face, t: number, y: number, d: number, ht: number, hy: number, hd: number, color: Rgb, layer: number = FACADE.metal, under = true): void {
  const [x, , z] = at(f, t, 0, d);
  mesh.box(x, y, z, f.tx, f.tz, ht, hy, hd, color, layer, under);
}

/** Unit AC luar. Mukanya mengambil gambar kipas dari petak windowAc. */
export function addCompressor(mesh: MeshBuilder, f: Face, t: number, y: number): void {
  const [w, h, d] = [0.4, 0.28, 0.32];
  slab(mesh, f, t, y, d / 2 + 0.04, w, h, d / 2, [222, 221, 214]);
  const front = d + 0.046;
  mesh.quad(at(f, t - w, y - h, front), at(f, t + w, y - h, front), at(f, t + w, y + h, front), at(f, t - w, y + h, front), [f.nx, 0, f.nz], [0.67, 0.35, 0.92, 0.54], WHITE, FACADE.windowAc);
  // Dua siku penyangga.
  for (const s of [-0.28, 0.28]) slab(mesh, f, t + s, y - h - 0.03, 0.17, 0.018, 0.02, 0.17, [120, 116, 108], FACADE.metal, false);
}

/** Talang air hujan dari atap ke tanah, dengan klem di tiap lantai. */
export function addPipe(mesh: MeshBuilder, f: Face, seed: number, side: number, base: number, top: number): void {
  if (pick(seed, 300 + side) > 0.62 || top - base < 2.6) return;
  const color = PVC[Math.floor(pick(seed, 301) * PVC.length)];
  const t = (f.len / 2 - 0.24) * (pick(seed, 302 + side) < 0.5 ? -1 : 1);
  slab(mesh, f, t, (base + top) / 2, 0.065, 0.05, (top - base) / 2, 0.05, color, FACADE.metal, false);
  for (let y = base + 1.4; y < top; y += 2.4) slab(mesh, f, t, y, 0.06, 0.075, 0.02, 0.062, [96, 92, 86], FACADE.metal, false);
}

/** Sisi samping yang polos diberi unit AC di dekat jendelanya. */
export function addSideUnits(mesh: MeshBuilder, f: Face, seed: number, side: number, y0: number, rows: number, floor: number): void {
  const count = Math.min(5, Math.floor(f.len / 4));
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < count; i++) {
      if (pick(seed, 320 + side * 17 + r * 5 + i) > 0.3) continue;
      addCompressor(mesh, f, ((i + 0.5) / count - 0.5) * f.len * 0.9, y0 + (r + 0.3) * floor);
    }
  }
}

/** Tritisan miring, unit AC, atau balkon di lantai atas muka bangunan. */
export function addUpperDepth(mesh: MeshBuilder, b: BuildingData, f: Face, upper: number, wall: Rgb, y0: number, rows: number, bays: number, floor: number, side: number): void {
  const step = f.len / bays;
  const spot = (i: number, u: number) => ((i + u) / bays - 0.5) * f.len;
  if (upper === FACADE.balcony) {
    // Lantai balkon menjorok dengan tembok rendah; sebagian memakai pagar besi di gambar.
    const solid = pick(b.k, 340) < 0.55;
    const deep = 0.42;
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * floor;
      slab(mesh, f, 0, y + 0.05, deep / 2, f.len / 2 - 0.05, 0.06, deep / 2, wall, FACADE.blank);
      if (!solid) continue;
      slab(mesh, f, 0, y + 0.52, deep - 0.05, f.len / 2 - 0.05, 0.42, 0.05, wall, FACADE.blank);
      slab(mesh, f, 0, y + 0.97, deep - 0.05, f.len / 2 - 0.02, 0.035, 0.08, [226, 220, 206], FACADE.blank);
      for (const s of [-1, 1]) slab(mesh, f, s * (f.len / 2 - 0.1), y + 0.52, deep / 2 - 0.05, 0.05, 0.42, deep / 2 - 0.05, wall, FACADE.blank);
    }
    return;
  }
  if (upper === FACADE.windowAc) {
    // Di atas toko, baris pertama adalah tempat papan nama.
    for (let r = b.s === 1 ? 1 : 0; r < rows; r++) for (let i = 0; i < bays; i++) if (pick(b.k, 350 + r * 7 + i) < 0.72) addCompressor(mesh, f, spot(i, 0.795), y0 + (r + 0.445) * floor);
  }
  const centre = upper === FACADE.windowAc ? 0.33 : 0.5;
  const half = upper === FACADE.windowAc ? 0.29 : 0.34;
  if (![FACADE.windowPlain, FACADE.windowAc, FACADE.jalousie].includes(upper as 13) || pick(b.k, 360 + side) > 0.55) return;
  const color = CANOPY[Math.floor(pick(b.k, 361) * CANOPY.length)];
  const [out, drop] = [0.62, 0.24];
  const up = [f.nx * 0.36, 0.933, f.nz * 0.36] as const;
  for (let r = 0; r < rows; r++) {
    const y = y0 + (r + 0.87) * floor;
    for (let i = 0; i < bays; i++) {
      const [t0, t1] = [spot(i, centre) - step * half, spot(i, centre) + step * half];
      mesh.quad(at(f, t0, y - drop, out), at(f, t1, y - drop, out), at(f, t1, y, 0.01), at(f, t0, y, 0.01), up, [0, 0, step * half, 0.35], color, FACADE.metal);
      mesh.quad(at(f, t1, y - drop - 0.03, out), at(f, t0, y - drop - 0.03, out), at(f, t0, y - 0.03, 0.01), at(f, t1, y - 0.03, 0.01), [-up[0], -up[1], -up[2]], [0, 0, step * half, 0.35], color, FACADE.metal, [0.55, 0.55]);
      mesh.quad(at(f, t0, y - drop - 0.03, out), at(f, t1, y - drop - 0.03, out), at(f, t1, y - drop, out), at(f, t0, y - drop, out), [f.nx, 0, f.nz], [0, 0, step * half, 0.02], color, FACADE.metal);
    }
  }
}

/** Besi cor yang dibiarkan mencuat di sudut dak, menunggu lantai berikutnya. */
export function addRebar(mesh: MeshBuilder, b: BuildingData, y: number): void {
  if (b.s > 1 || pick(b.k, 370) > 0.3) return;
  const count = b.r[0];
  for (const i of b.f ?? []) {
    for (const k of [i, (i + 1) % count]) {
      const [x, z] = [b.v[k * 2] * CM, b.v[k * 2 + 1] * CM];
      // Digeser sedikit ke tengah denah supaya tertanam di kolom.
      const [cx, cz] = [b.v[((k + 2) % count) * 2] * CM - x, b.v[((k + 2) % count) * 2 + 1] * CM - z];
      const len = Math.hypot(cx, cz) || 1;
      for (let j = 0; j < 3; j++) {
        const [ox, oz] = [(cx / len) * 0.18 + (j - 1) * 0.07, (cz / len) * 0.18 + (j % 2) * 0.08];
        mesh.cylinder(x + ox, y, y + 0.55 + pick(b.k, 380 + k * 3 + j) * 0.5, z + oz, 0.013, 3, REBAR, FACADE.metal, false);
      }
    }
  }
}

/** Antena parabola menghadap satelit di langit barat laut. */
export function addDish(mesh: MeshBuilder, x: number, y: number, z: number): void {
  mesh.cylinder(x, y, y + 0.95, z, 0.035, 5, [120, 122, 118], FACADE.metal, false);
  const axis = [-0.5, 0.78, -0.37] as const;
  const u = [0.594, 0, -0.804] as const;
  const v = [axis[1] * u[2] - axis[2] * u[1], axis[2] * u[0] - axis[0] * u[2], axis[0] * u[1] - axis[1] * u[0]] as const;
  const c: V3 = [x, y + 1, z];
  const sides = 10;
  const rim = (i: number, r: number, h: number): V3 => {
    const a = (i / sides) * Math.PI * 2;
    return [0, 1, 2].map((k) => c[k] + (u[k] * Math.cos(a) + v[k] * Math.sin(a)) * r + axis[k] * h) as V3;
  };
  const rings: [number, number][] = [[0.02, 0], [0.42, 0.09], [0.74, 0.27]];
  for (let j = 0; j + 1 < rings.length; j++) {
    const [[r0, h0], [r1, h1]] = [rings[j], rings[j + 1]];
    for (let i = 0; i < sides; i++) {
      const q = [rim(i, r0, h0), rim(i + 1, r0, h0), rim(i + 1, r1, h1), rim(i, r1, h1)] as const;
      const [e, g] = [q[2].map((p, k) => p - q[0][k]), q[3].map((p, k) => p - q[1][k])];
      const n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      const normal = [n[0] / len, n[1] / len, n[2] / len] as const;
      mesh.quad(...q, normal, [0, 0, 0.1, 0.1], DISH, FACADE.metal);
      mesh.quad(q[1], q[0], q[3], q[2], [-normal[0], -normal[1], -normal[2]], [0, 0, 0.1, 0.1], DISH, FACADE.metal, [0.7, 0.7]);
    }
  }
}

/** Kabel melendut berpenampang segitiga. `sag` dalam meter di tengah bentang. */
export function addCable(mesh: MeshBuilder, a: V3, b: V3, r: number, sag: number, steps: number): void {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;
  const [nx, nz] = [-dz / len, dx / len];
  // Arah atas penampang, tegak lurus terhadap kabel yang miring.
  const dy = b[1] - a[1];
  const long = Math.hypot(len, dy);
  const up = [(-dx * dy) / (len * long), len / long, (-dz * dy) / (len * long)] as const;
  const base = mesh.vertexCount;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t);
    for (const [k, h] of [[0, 1], [0.87, -0.5], [-0.87, -0.5]]) mesh.vertex(a[0] + dx * t + (nx * k + up[0] * h) * r, y + up[1] * h * r, a[2] + dz * t + (nz * k + up[2] * h) * r, nx * k + up[0] * h, up[1] * h, nz * k + up[2] * h, 0.5, 0.5, CABLE, FACADE.metal);
  }
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < 3; k++) {
      const [p, q] = [base + i * 3 + k, base + i * 3 + ((k + 1) % 3)];
      mesh.triangle(p, q, p + 3);
      mesh.triangle(q, q + 3, p + 3);
    }
  }
}

/** Titik di muka bangunan tempat kabel listrik masuk: x, y, z, arah luar x, z. */
export type Anchor = [x: number, y: number, z: number, nx: number, nz: number];

/** Tiap tiang listrik menyambung ke beberapa bangunan terdekat di sisi jalan yang sama. */
export function addServiceDrops(mesh: MeshBuilder, data: ChunkData, anchors: Anchor[]): void {
  data.furniture.forEach(([xc, zc, , kind], i) => {
    if (kind !== FURNITURE.utilityPole) return;
    const [x, z] = [xc * CM, zc * CM];
    const near = anchors
      .map((p) => ({ p, d: Math.hypot(p[0] - x, p[2] - z) }))
      .filter(({ p, d }) => d > 1.8 && d < (p[1] < 4.4 ? 9 : 15) && (x - p[0]) * p[3] + (z - p[2]) * p[4] > 0.6)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
    near.forEach(({ p, d }, k) => {
      const h = RAISED_Y + TELECOM_Y - 0.05 + (k % 2) * 0.14;
      addCable(mesh, [x, h, z], [p[0] + p[3] * 0.1, p[1], p[2] + p[4] * 0.1], 0.011 + (k === 0 ? 0.006 : 0), 0.12 + d * (0.03 + pick(i, k) * 0.03), 5);
    });
  });
}
