import type { BuildingData } from "../geo/mapTypes";
import type { Face } from "./facadeDetail";
import { FACADE, LIT, PUBLIC_SIGNS_PER_LAYER } from "./layers";
import { WHITE, type MeshBuilder, type Rgb } from "./meshBuilder";

/**
 * Bentuk khas gedung umum menurut kegunaannya: kubah dan menara masjid, muka
 * segitiga gereja, tiang bendera sekolah, atap pasar, dan seterusnya. Semuanya
 * disusun dari denah dan tag peta, jadi ikut berlaku di wilayah baru.
 */

const CM = 0.01;
/** Urutannya sama dengan `use` di tools/map/sbymap/uses.py. */
export type PublicUse = "mosque" | "church" | "temple" | "market" | "school" | "hotel" | "government" | "bank" | "dealer" | "minimarket";

/** Judul, warna papan, warna huruf, dan baris kecil. Merek bank, dealer, dan minimarket rekaan. */
export const PUBLIC_SIGNS: readonly (readonly [string, string, string, string])[] = [
  ["MASJID", "#1f6b45", "#f4e7b0", "Terbuka untuk umum"],
  ["GEREJA", "#f1ece0", "#5b3a2a", "Kebaktian Minggu"],
  ["KLENTENG", "#a31f1f", "#f3cf62", "Rumah ibadah"],
  ["PASAR", "#1d5c8c", "#ffffff", "Buka pagi sampai sore"],
  ["SEKOLAH DASAR", "#9c2a26", "#ffffff", "Kota Surabaya"],
  ["SEKOLAH MENENGAH", "#24508a", "#ffffff", "Kota Surabaya"],
  ["HOTEL", "#1b1f2a", "#ffe6b0", ""],
  ["KANTOR PEMERINTAH", "#e9e4d6", "#25476b", "Kota Surabaya"],
  ["BANK KALIMAS", "#153f7a", "#ffffff", "ATM 24 jam"],
  ["BANK SAWUNGGALING", "#c65a16", "#ffffff", "Kantor cabang"],
  ["SURA MOTOR", "#e8eaec", "#b3202a", "Dealer resmi"],
  ["WARUNGMART", "#f6f4ec", "#1f7a4b", "Buka 24 jam"],
];
const SIGN_OF: Record<PublicUse, readonly number[]> = { mosque: [0], church: [1], temple: [2], market: [3], school: [4, 5], hotel: [6], government: [7], bank: [8, 9], dealer: [10], minimarket: [11] };

const CREAM: Rgb = [240, 234, 216];
const OFF_WHITE: Rgb = [244, 242, 234];
const STEEL: Rgb = [176, 180, 182];
const TILE: Rgb = [164, 82, 56];
const DOMES: Rgb[] = [[42, 116, 82], [206, 172, 92], [198, 204, 208], [46, 128, 138]];
const TRIM: Record<PublicUse, Rgb[]> = {
  mosque: [[44, 120, 84], [60, 140, 120], [196, 168, 96]], church: [[150, 122, 92], [120, 96, 78]], temple: [[178, 34, 30]], market: [[44, 98, 146], [58, 128, 92]],
  school: [[166, 54, 46], [44, 88, 148], [196, 150, 60]], hotel: [[74, 66, 58], [60, 74, 88]], government: [[120, 78, 52], [66, 96, 122]],
  bank: [[26, 72, 138], [204, 96, 30]], dealer: [[184, 34, 42], [38, 62, 120]], minimarket: [[34, 126, 78]],
};
const WALLS: Partial<Record<PublicUse, Rgb[]>> = {
  mosque: [OFF_WHITE, CREAM, [214, 230, 214]], church: [OFF_WHITE, CREAM, [222, 212, 194]], temple: [[196, 60, 44]], school: [CREAM, [236, 226, 190], [214, 226, 232], [246, 238, 210]],
  government: [CREAM, OFF_WHITE, [226, 222, 206]], bank: [[226, 228, 228], [236, 232, 222]], dealer: [[232, 234, 234]], minimarket: [[242, 242, 236]], market: [[226, 214, 184], [208, 220, 210]],
};

const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 9301.7 + salt * 49.297) * 43758.5453;
  return v - Math.floor(v);
};
const choose = <T,>(list: readonly T[], seed: number, salt: number): T => list[Math.floor(pick(seed, salt) * list.length) % list.length];

interface Look {
  wall: Rgb;
  accent: Rgb;
  ground: readonly number[];
  upper: number;
  groundHeight: number;
  groundBay: number;
}

/** Dinding dan jendela yang cocok dengan kegunaannya. */
export function publicLook<T extends Look>(b: BuildingData, look: T): T {
  const use = b.u?.[0] as PublicUse | undefined;
  if (!use) return look;
  const walls = WALLS[use];
  const wall = walls ? choose(walls, b.k, 501) : look.wall;
  const accent = choose(TRIM[use], b.k, 502);
  const height = b.h * CM;
  switch (use) {
    case "mosque":
    case "church":
      return { ...look, wall, accent, ground: [FACADE.arch], upper: FACADE.arch };
    case "temple":
      return { ...look, wall, accent, ground: [FACADE.arcade], upper: FACADE.roster };
    case "school":
      return { ...look, wall, accent, ground: [FACADE.civic], upper: FACADE.civic };
    case "government":
      return { ...look, wall, accent, ground: [FACADE.civic, FACADE.lobby, FACADE.civic], upper: FACADE.civic };
    case "market":
      return { ...look, wall, accent, ground: [FACADE.warung, FACADE.shutterColor, FACADE.shutterHalf, FACADE.warung], upper: FACADE.roster, groundBay: 4 };
    case "hotel":
      return { ...look, accent, ground: [FACADE.lobby, FACADE.shopGlass], upper: b.l >= 8 ? choose([FACADE.strip, FACADE.curtain, FACADE.windowPlain], b.k, 503) : choose([FACADE.balcony, FACADE.strip], b.k, 503) };
    case "bank":
      return { ...look, wall, accent, ground: [FACADE.lobby], upper: FACADE.strip };
    case "dealer":
      return { ...look, wall, accent, ground: [FACADE.shopGlass], groundHeight: Math.min(5.4, height * (b.l > 1 ? 0.62 : 0.8)), groundBay: 6 };
    case "minimarket":
      return { ...look, wall, accent, ground: [FACADE.shopGlass] };
  }
}

/** Sisi muka: sisi jalan yang terpanjang, atau sisi terpanjang bila tidak menghadap jalan besar. */
function frontOf(b: BuildingData): Face {
  let best: Face | null = null;
  let score = -1;
  const count = b.r[0];
  for (let i = 0; i < count; i++) {
    const [p, q] = [i * 2, ((i + 1) % count) * 2];
    const [ax, az, bx, bz] = [b.v[p] * CM, b.v[p + 1] * CM, b.v[q] * CM, b.v[q + 1] * CM];
    const len = Math.hypot(bx - ax, bz - az);
    const s = len * (b.f?.includes(i) ? 4 : 1);
    if (s <= score || len < 0.5) continue;
    score = s;
    best = { mx: (ax + bx) / 2, mz: (az + bz) / 2, tx: (ax - bx) / len, tz: (az - bz) / len, nx: (bz - az) / len, nz: -(bx - ax) / len, len };
  }
  return best!;
}

/** Titik di dalam denah yang paling jauh dari semua dinding, dan jaraknya. */
export function innermost(b: BuildingData): [number, number, number] {
  const count = b.r[0];
  const xs = Array.from({ length: count }, (_, i) => b.v[i * 2] * CM);
  const zs = Array.from({ length: count }, (_, i) => b.v[i * 2 + 1] * CM);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  let best: [number, number, number] = [(x0 + x1) / 2, (z0 + z1) / 2, 0];
  const test = (x: number, z: number) => {
    let inside = false;
    let near = Infinity;
    for (let i = 0, j = count - 1; i < count; j = i++) {
      if (zs[i] > z !== zs[j] > z && x < ((xs[j] - xs[i]) * (z - zs[i])) / (zs[j] - zs[i]) + xs[i]) inside = !inside;
      const [ex, ez] = [xs[j] - xs[i], zs[j] - zs[i]];
      const t = Math.max(0, Math.min(1, ((x - xs[i]) * ex + (z - zs[i]) * ez) / (ex * ex + ez * ez || 1)));
      near = Math.min(near, Math.hypot(x - xs[i] - ex * t, z - zs[i] - ez * t));
    }
    if (inside && near > best[2]) best = [x, z, near];
  };
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) test(x0 + ((x1 - x0) * i) / 12, z0 + ((z1 - z0) * j) / 12);
  return best;
}

const at = (f: Face, t: number, y: number, d: number): [number, number, number] => [f.mx + f.tx * t + f.nx * d, y, f.mz + f.tz * t + f.nz * d];

function slab(mesh: MeshBuilder, f: Face, t: number, y: number, d: number, ht: number, hy: number, hd: number, color: Rgb, layer: number = FACADE.blank): void {
  const [x, , z] = at(f, t, 0, d);
  mesh.box(x, y, z, f.tx, f.tz, ht, hy, hd, color, layer, true);
}

/** Bentuk putar: daftar (jari-jari, tinggi) dari bawah ke atas. */
function lathe(mesh: MeshBuilder, x: number, z: number, profile: readonly (readonly [number, number])[], sides: number, color: Rgb, layer: number = FACADE.metal): void {
  const base = mesh.vertexCount;
  profile.forEach(([r, y], k) => {
    const [pr, py] = profile[Math.max(0, k - 1)];
    const [nr, ny] = profile[Math.min(profile.length - 1, k + 1)];
    const len = Math.hypot(ny - py, pr - nr) || 1;
    const [out, up] = [(ny - py) / len, (pr - nr) / len];
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      mesh.vertex(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * out, up, Math.sin(a) * out, (i / sides) * 2, y / 3, color, layer);
    }
  });
  const row = sides + 1;
  for (let k = 0; k + 1 < profile.length; k++) {
    for (let i = 0; i < sides; i++) {
      const [a, b] = [base + k * row + i, base + (k + 1) * row + i];
      mesh.triangle(a, b, a + 1);
      mesh.triangle(a + 1, b, b + 1);
    }
  }
}

function dome(mesh: MeshBuilder, x: number, y: number, z: number, r: number, color: Rgb, sides = 14): void {
  const curve = [[0.96, 0], [1.05, 0.22], [1.04, 0.45], [0.93, 0.72], [0.7, 0.98], [0.4, 1.18], [0.14, 1.34], [0.03, 1.56]] as const;
  lathe(mesh, x, z, curve.map(([a, h]) => [a * r, y + h * r] as const), sides, color);
  // Bulan sabit disederhanakan menjadi bola kecil di ujung tiang.
  const tip = y + 1.56 * r;
  mesh.cylinder(x, tip, tip + r * 0.32 + 0.2, z, 0.035, 5, [214, 180, 90], FACADE.metal);
  lathe(mesh, x, z, [[0.01, tip + r * 0.14], [0.05 + r * 0.045, tip + r * 0.2], [0.01, tip + r * 0.27]], 6, [214, 180, 90]);
}

/** Limas atap persegi di atas sebuah kotak. */
function spire(mesh: MeshBuilder, x: number, z: number, tx: number, tz: number, half: number, y0: number, y1: number, color: Rgb): void {
  const corner = (a: number, b: number): [number, number, number] => [x + tx * half * a - tz * half * b, y0, z + tz * half * a + tx * half * b];
  const ring = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)];
  const normals = [[-tz, tx], [tx, tz], [tz, -tx], [-tx, -tz]];
  const slope = Math.hypot(half, y1 - y0);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % 4];
    const [nx, nz] = normals[i];
    const n = [(nx * (y1 - y0)) / slope, half / slope, (nz * (y1 - y0)) / slope] as const;
    const v = mesh.vertexCount;
    mesh.vertex(...p, ...n, 0, 0, color, FACADE.roofTile);
    mesh.vertex(...q, ...n, half, 0, color, FACADE.roofTile);
    mesh.vertex(x, y1, z, ...n, half / 2, slope / 2, color, FACADE.roofTile);
    mesh.triangle(v, v + 1, v + 2);
  });
}

/** Papan nama; `id` nomor di PUBLIC_SIGNS. Titik tengah bawahnya di (t, y). */
export function publicSign(mesh: MeshBuilder, f: Face, id: number, t: number, y: number, d: number, width: number, lit = true): void {
  const [w, h] = [width / 2, width / 4];
  const v0 = (id % PUBLIC_SIGNS_PER_LAYER) / PUBLIC_SIGNS_PER_LAYER;
  slab(mesh, f, t, y + h / 2, d - 0.06, w + 0.06, h / 2 + 0.06, 0.05, [70, 72, 74], FACADE.metal);
  mesh.quad(at(f, t - w, y, d), at(f, t + w, y, d), at(f, t + w, y + h, d), at(f, t - w, y + h, d), [f.nx, 0, f.nz], [0.004, v0 + 0.004, 0.996, v0 + 1 / PUBLIC_SIGNS_PER_LAYER - 0.004], WHITE, FACADE.publicSign + Math.floor(id / PUBLIC_SIGNS_PER_LAYER) + (lit ? LIT : 0));
}

function flagpole(mesh: MeshBuilder, f: Face, t: number, d: number, height: number): void {
  const [x, , z] = at(f, t, 0, d);
  mesh.cylinder(x, 0, height, z, 0.05, 6, [206, 208, 206], FACADE.metal);
  slab(mesh, f, t, 0.2, d, 0.35, 0.22, 0.35, [206, 202, 190]);
  // Merah di atas putih, berkibar ke kanan; kedua sisi digambar.
  for (const [color, y0] of [[[206, 24, 34], height - 0.55], [[246, 246, 242], height - 1.05]] as [Rgb, number][]) {
    for (let k = 0; k < 4; k++) {
      const [t0, t1] = [t + 0.05 + k * 0.38, t + 0.05 + (k + 1) * 0.38];
      const [w0, w1] = [Math.sin(k * 1.4) * 0.09, Math.sin((k + 1) * 1.4) * 0.09];
      mesh.quad(at(f, t0, y0, d + w0), at(f, t1, y0, d + w1), at(f, t1, y0 + 0.5, d + w1), at(f, t0, y0 + 0.5, d + w0), [f.nx, 0, f.nz], [0, 0, 0.1, 0.1], color, FACADE.metal);
      mesh.quad(at(f, t1, y0, d + w1), at(f, t0, y0, d + w0), at(f, t0, y0 + 0.5, d + w0), at(f, t1, y0 + 0.5, d + w1), [-f.nx, 0, -f.nz], [0, 0, 0.1, 0.1], color, FACADE.metal);
    }
  }
}

function cross(mesh: MeshBuilder, f: Face, t: number, d: number, y: number, size: number): void {
  slab(mesh, f, t, y + size / 2, d, size * 0.055, size / 2, size * 0.055, [92, 66, 48], FACADE.metal);
  slab(mesh, f, t, y + size * 0.68, d, size * 0.3, size * 0.055, size * 0.055, [92, 66, 48], FACADE.metal);
}

/** Muka segitiga setebal tembok di atas dinding depan. */
function gable(mesh: MeshBuilder, f: Face, half: number, y: number, rise: number, color: Rgb, trim: Rgb): void {
  const thick = 0.35;
  const v = mesh.vertexCount;
  const n = [f.nx, 0, f.nz] as const;
  for (const [t, h] of [[-half, y], [half, y], [0, y + rise]] as const) mesh.vertex(...at(f, t, h, 0.05), ...n, t / 4, h / 4, color, FACADE.blank);
  mesh.triangle(v, v + 1, v + 2);
  for (const [t, h] of [[half, y], [-half, y], [0, y + rise]] as const) mesh.vertex(...at(f, t, h, -thick), -f.nx, 0, -f.nz, t / 4, h / 4, color, FACADE.blank);
  mesh.triangle(v + 3, v + 4, v + 5);
  const len = Math.hypot(half, rise);
  for (const s of [1, -1]) {
    const up = [(f.tx * s * rise) / len, half / len, (f.tz * s * rise) / len] as const;
    const [low, high, lowBack, highBack] = [at(f, half * s * 1.03, y - rise * 0.03 + 0.12, 0.25), at(f, 0, y + rise + 0.12, 0.25), at(f, half * s * 1.03, y - rise * 0.03 + 0.12, -thick - 0.1), at(f, 0, y + rise + 0.12, -thick - 0.1)];
    if (s > 0) mesh.quad(low, lowBack, highBack, high, up, [0, 0, 0.1, len / 4], trim, FACADE.metal);
    else mesh.quad(lowBack, low, high, highBack, up, [0, 0, 0.1, len / 4], trim, FACADE.metal);
    // Bibir depan supaya tepi atap tidak setipis kertas.
    const face = [at(f, half * s * 1.03, y - rise * 0.03 - 0.12, 0.25), at(f, 0, y + rise - 0.12, 0.25)] as const;
    if (s > 0) mesh.quad(face[0], low, high, face[1], n, [0, 0, 0.1, 0.1], trim, FACADE.metal);
    else mesh.quad(low, face[0], face[1], high, n, [0, 0, 0.1, 0.1], trim, FACADE.metal);
  }
}

/** Dipanggil sekali per gedung sesudah dinding dan atapnya selesai; `top` tinggi dinding, `ridge` puncak atapnya. */
export function addPublicForm(mesh: MeshBuilder, b: BuildingData, top: number, ridge: number): void {
  if (!b.u) return;
  const use = b.u[0] as PublicUse;
  const f = frontOf(b);
  const accent = choose(TRIM[use], b.k, 502);
  const wall = choose(WALLS[use] ?? [OFF_WHITE], b.k, 501);
  const signs = SIGN_OF[use];
  const sign = signs[use === "school" ? (b.l > 2 || pick(b.k, 505) < 0.4 ? 1 : 0) : Math.floor(pick(b.k, 504) * signs.length)];
  // Papan hotel menyala di puncak menaranya, terlihat dari jauh.
  if (use === "hotel" && top > 22 && f.len > 7) {
    const width = Math.min(f.len * 0.62, 15);
    publicSign(mesh, f, sign, 0, top - width / 4 - 0.7, 0.18, width);
  }
  if (!b.u[1] || f.len < 2.4) return;
  const floor = Math.min(top, Math.max(2.9, Math.min(4.4, top / Math.max(1, b.l))));
  const board = Math.min(f.len * 0.72, use === "minimarket" || use === "dealer" ? 7 : 5.6);
  const boardY = Math.max(2.5, Math.min(floor + 0.15, top - board / 4 + 0.35));
  const [cx, cz, room] = innermost(b);

  switch (use) {
    case "mosque": {
      slab(mesh, f, 0, top - 0.1, 0.1, f.len / 2 + 0.08, 0.16, 0.12, accent);
      const r = Math.min(room * 0.62, 5.2);
      const color = choose(DOMES, b.k, 506);
      if (r > 0.8) {
        const drum = ridge + r * 0.22;
        mesh.cylinder(cx, top - 0.05, drum, cz, r * 1.02, 14, wall, FACADE.blank);
        mesh.cylinder(cx, drum, drum + 0.14, cz, r * 1.1, 14, accent, FACADE.blank);
        dome(mesh, cx, drum + 0.14, cz, r, color);
      }
      // Menara di sudut muka; di musala kecil cukup kubahnya.
      if (room > 3.2) {
        const half = Math.min(1.05, 0.55 + room * 0.06);
        const height = Math.min(30, Math.max(top + 7, 11 + room * 1.5));
        const side = pick(b.k, 507) < 0.5 ? 1 : -1;
        const t = (f.len / 2 - half - 0.25) * side;
        const d = -half - 0.2;
        slab(mesh, f, t, height * 0.36, d, half, height * 0.36, half, wall);
        slab(mesh, f, t, height * 0.72, d, half + 0.4, 0.14, half + 0.4, accent);
        const [mx, , mz] = at(f, t, 0, d);
        mesh.cylinder(mx, height * 0.72, height * 0.93, mz, half * 0.72, 10, wall, FACADE.blank);
        mesh.cylinder(mx, height * 0.93, height * 0.945, mz, half * 1.05, 10, accent, FACADE.blank);
        dome(mesh, mx, height * 0.945, mz, half * 0.8, color, 10);
      }
      publicSign(mesh, f, sign, 0, boardY, 0.28, Math.min(board, 4.4));
      break;
    }
    case "church": {
      const half = Math.min(f.len / 2 - 0.1, 9);
      const rise = Math.min(half * 0.85, 6.5);
      gable(mesh, f, half, Math.max(top - 0.2, 2.6), rise, wall, accent);
      cross(mesh, f, 0, -0.1, Math.max(top - 0.2, 2.6) + rise + 0.1, 1.9);
      if (room > 4 && f.len > 9) {
        const t = (f.len / 2 - 1.75) * (pick(b.k, 507) < 0.5 ? 1 : -1);
        const height = Math.min(26, top + 6.5);
        slab(mesh, f, t, height / 2, -1.55, 1.5, height / 2, 1.5, wall);
        slab(mesh, f, t, height - 1.5, 0.0, 0.55, 0.95, 0.06, [66, 62, 60], FACADE.metal);
        const [x, , z] = at(f, t, 0, -1.55);
        spire(mesh, x, z, f.tx, f.tz, 1.75, height, height + 4.2, accent);
        cross(mesh, f, t, -1.55, height + 4, 1.4);
      }
      publicSign(mesh, f, sign, 0, boardY, 0.16, Math.min(board, 4), false);
      break;
    }
    case "temple": {
      slab(mesh, f, 0, top + 0.12, 0.35, f.len / 2 + 0.5, 0.14, 0.75, TILE, FACADE.metal);
      for (const s of [-1, 1]) {
        slab(mesh, f, s * (f.len / 2 + 0.2), top + 0.55, 0.35, 0.5, 0.12, 0.2, [214, 170, 70], FACADE.metal);
        slab(mesh, f, s * (f.len / 2 - 0.4), top / 2, 0.55, 0.16, top / 2, 0.16, [178, 34, 30]);
      }
      publicSign(mesh, f, sign, 0, boardY, 0.2, Math.min(board, 4));
      break;
    }
    case "market": {
      // Muka bertingkat dengan nama pasar, kanopi seng, dan atap lampu di tengah los.
      const wide = Math.min(f.len * 0.42, 12);
      slab(mesh, f, 0, top + 0.9, -0.1, wide / 2 + 0.6, 1.3, 0.2, wall);
      slab(mesh, f, 0, top + 2.25, -0.1, wide / 2 + 0.8, 0.12, 0.3, accent);
      publicSign(mesh, f, sign, 0, top - 0.2, 0.18, Math.min(wide, 8.5));
      slab(mesh, f, 0, floor - 0.1, 0.8, f.len / 2 - 0.1, 0.06, 0.8, accent, FACADE.roofMetal);
      if (room > 6) mesh.box(cx, ridge + 0.7, cz, f.tx, f.tz, room * 0.92, 0.75, room * 0.34, [206, 208, 204], FACADE.roofMetal);
      break;
    }
    case "school": {
      slab(mesh, f, 0, 0.55, 0.03, f.len / 2 - 0.02, 0.55, 0.035, accent);
      slab(mesh, f, 0, top - 0.12, 0.08, f.len / 2 + 0.05, 0.14, 0.1, accent);
      publicSign(mesh, f, sign, 0, boardY, 0.16, board, false);
      flagpole(mesh, f, f.len / 2 - Math.min(2.2, f.len * 0.2), 0.75, Math.max(7, Math.min(top + 2.2, 11)));
      break;
    }
    case "government": {
      // Serambi bertiang di tengah muka gedung.
      const half = Math.min(f.len * 0.3, 4.2);
      const roof = Math.min(floor + 0.25, 4.1);
      slab(mesh, f, 0, roof, 0.75, half + 0.3, 0.16, 0.8, wall);
      slab(mesh, f, 0, roof + 0.2, 0.75, half + 0.42, 0.06, 0.92, accent);
      for (const s of [-1, -0.36, 0.36, 1]) {
        const [x, , z] = at(f, s * half, 0, 1.3);
        mesh.cylinder(x, 0, roof - 0.1, z, 0.17, 10, OFF_WHITE, FACADE.blank, false);
      }
      publicSign(mesh, f, sign, 0, roof + 0.3, 1.45, Math.min(half * 1.7, 5.6), false);
      flagpole(mesh, f, -(f.len / 2 - Math.min(2.2, f.len * 0.2)), 0.75, Math.max(7.5, Math.min(top + 2.2, 11.5)));
      break;
    }
    case "hotel": {
      const half = Math.min(f.len * 0.34, 5);
      slab(mesh, f, 0, floor + 0.05, 0.85, half, 0.2, 0.9, accent, FACADE.metal);
      for (const s of [-1, 1]) {
        const [x, , z] = at(f, s * (half - 0.35), 0, 1.45);
        mesh.cylinder(x, 0, floor - 0.1, z, 0.2, 10, [196, 188, 172], FACADE.blank, false);
      }
      if (top <= 22) publicSign(mesh, f, sign, 0, floor + 0.35, 0.95, Math.min(half * 1.5, 5));
      break;
    }
    case "bank": {
      slab(mesh, f, 0, floor + 0.55, 0.14, f.len / 2 + 0.04, 0.62, 0.15, accent, FACADE.metal);
      publicSign(mesh, f, sign, 0, floor - 0.02, 0.36, Math.min(board, 4.6));
      // Bilik ATM di samping pintu.
      if (f.len > 6) {
        const t = f.len / 2 - 1.1;
        slab(mesh, f, t, 1.2, 0.42, 0.72, 1.2, 0.42, accent, FACADE.metal);
        mesh.quad(at(f, t - 0.58, 0.1, 0.85), at(f, t + 0.58, 0.1, 0.85), at(f, t + 0.58, 2, 0.85), at(f, t - 0.58, 2, 0.85), [f.nx, 0, f.nz], [0, 0, 1, 1], WHITE, FACADE.shopGlass + LIT);
      }
      break;
    }
    case "dealer": {
      const y = Math.min(5.4, top * (b.l > 1 ? 0.62 : 0.8));
      slab(mesh, f, 0, y + 0.5, 0.22, f.len / 2 + 0.05, 0.62, 0.24, accent, FACADE.metal);
      publicSign(mesh, f, sign, 0, y - 0.1, 0.52, Math.min(board, 6));
      // Umbul-umbul di muka ruang pamer.
      const flags = Math.min(6, Math.floor(f.len / 3.2));
      for (let i = 0; i < flags; i++) {
        const t = ((i + 0.5) / flags - 0.5) * f.len;
        const [x, , z] = at(f, t, 0, 0.9);
        mesh.cylinder(x, 0, 3.7, z, 0.025, 5, STEEL, FACADE.metal);
        slab(mesh, f, t + 0.3, 2.55, 0.9, 0.27, 1.05, 0.012, i % 2 ? accent : OFF_WHITE, FACADE.metal);
      }
      break;
    }
    case "minimarket": {
      // Kotak papan tiga warna di atas pintu kaca, tanda minimarket di mana pun.
      const y = Math.max(3.1, Math.min(floor + 0.2, 3.9));
      slab(mesh, f, 0, y + 0.55, 0.3, f.len / 2 + 0.05, 0.75, 0.32, OFF_WHITE, FACADE.metal);
      for (const [h, color] of [[y - 0.02, accent], [y + 0.2, [240, 196, 52]], [y + 1.12, accent]] as [number, Rgb][]) slab(mesh, f, 0, h, 0.33, f.len / 2 + 0.06, 0.1, 0.32, color, FACADE.metal);
      publicSign(mesh, f, sign, 0, y + 0.3, 0.66, Math.min(board, 3));
      break;
    }
  }
}
