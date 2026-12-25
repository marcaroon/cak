import type { ChunkData } from "../geo/mapTypes";
import { AD_LAYERS, FACADE, FURNITURE, LIT, OFFICIAL, RAISED_Y, SIGN_LAYERS, SIGNS_PER_LAYER, TELECOM_Y } from "./layers";
import { size } from "./streetSizes";
import { LOOSE, type Loosen } from "./looseKinds";
import { WHITE, type MeshBuilder, type Rgb } from "./meshBuilder";
import { addCable } from "./facadeDetail";
import { Stand } from "./Stand";
import { addAlleyItem } from "./alleyProps";
import { addYardItem } from "./yardProps";

const CM = 0.01;
const STEEL: Rgb = [128, 134, 136];
const DARK: Rgb = [38, 40, 42];
const CONCRETE: Rgb = [188, 184, 176];
const WOOD: Rgb = [134, 88, 52];
const LEAF: Rgb = [128, 164, 84];
const CART_COLORS: Rgb[] = [[36, 96, 158], [186, 52, 40], [40, 122, 82], [226, 168, 44], [218, 214, 202]];
const TARPS: Rgb[] = [[34, 92, 168], [214, 92, 36], [32, 128, 96], [200, 44, 52]];
const STOOLS: Rgb[] = [[204, 44, 40], [36, 92, 180], [36, 140, 84]];

const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const choose = <T,>(list: readonly T[], seed: number, salt: number): T => list[Math.floor(pick(seed, salt) * list.length)];

/** UV satu papan nama toko. */
export function signUv(id: number): { layer: number; uv: [number, number, number, number] } {
  const v0 = (id % SIGNS_PER_LAYER) / SIGNS_PER_LAYER;
  return { layer: FACADE.sign + (Math.floor(id / SIGNS_PER_LAYER) % SIGN_LAYERS), uv: [0.004, v0 + 0.004, 0.996, v0 + 1 / SIGNS_PER_LAYER - 0.004] };
}
/** UV satu tulisan resmi, lihat OFFICIAL. */
const officialUv = (row: number): [number, number, number, number] => [0.004, row / SIGNS_PER_LAYER + 0.004, 0.996, (row + 1) / SIGNS_PER_LAYER - 0.004];
/** Papan yang menjual makanan, untuk gerobak kaki lima. */
const FOOD_SIGNS = [1, 4, 6, 8, 12, 17, 19, 22, 23, 26, 29, 30];

const POLE = size("utilityPole");
/** Kabel listrik di palang atas. */
const POWER_Y = POLE - 0.24;

function utilityPole(p: Stand, seed: number): void {
  p.post(0, 0, 0, POLE, 0.13, CONCRETE, 7);
  p.box(0, POLE - 0.5, 0, 0.05, 0.05, 0.85, STEEL);
  for (const s of [-0.72, 0, 0.72]) p.post(0, s, POLE - 0.45, POLE - 0.27, 0.045, [150, 92, 60], 5);
  p.box(0.02, TELECOM_Y + 0.05, 0, 0.07, 0.16, 0.16, DARK);
  // Gulungan sisa kabel internet yang digantung begitu saja di tiang.
  const coils = Math.floor(pick(seed, 60) * 3.4);
  for (let k = 0; k < coils; k++) {
    const [y, r, s] = [TELECOM_Y - 0.55 - k * 0.3, 0.17 + pick(seed, 61 + k) * 0.09, (pick(seed, 66 + k) - 0.5) * 0.12];
    const ring = (i: number, q: number): [number, number, number] => [0.17 + k * 0.012, y + Math.sin((i / 10) * 6.2832) * r * q, s + Math.cos((i / 10) * 6.2832) * r * q];
    for (let i = 0; i < 10; i++) p.sheet([ring(i, 1), ring(i + 1, 1), ring(i + 1, 0.72), ring(i, 0.72)], DARK);
  }
  if (pick(seed, 1) < 0.22) {
    p.post(0.42, 0, TELECOM_Y + 0.3, POLE - 0.35, 0.28, [142, 148, 146], 9);
    p.box(0.2, TELECOM_Y + 0.7, 0, 0.24, 0.05, 0.06, STEEL);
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
  // Etalasenya hanya di satu sisi, jadi penjualnya terlihat dari jalan.
  p.box(-0.05, 1.36, 0.32, 0.24, 0.21, 0.46, [120, 134, 138], FACADE.metal);
  p.sheet([[0.195, 1.18, 0.74], [0.195, 1.18, -0.1], [0.195, 1.54, -0.1], [0.195, 1.54, 0.74]], WHITE, FACADE.warung + LIT, [0.11, 0.17, 0.62, 0.36], false);
  // Panci, botol kecap, dan tumpukan mangkuk di papan kerja.
  p.post(-0.08, -0.5, 1.14, 1.36, 0.17, [168, 172, 174], 10);
  p.post(-0.08, -0.5, 1.36, 1.38, 0.18, [196, 200, 200], 10);
  p.post(0.24, -0.22, 1.14, 1.34, 0.032, [58, 28, 18], 6);
  p.post(0.24, -0.31, 1.14, 1.32, 0.032, [182, 38, 28], 6);
  p.post(0.2, -0.74, 1.14, 1.27, 0.075, [236, 234, 226], 8);
  for (const [f, s] of [[0.38, 0.8], [0.38, -0.8], [-0.34, 0.8], [-0.34, -0.8]]) p.post(f, s, 1.1, 2.08, 0.018, STEEL, 4);
  p.sheet([[0.75, 2.0, 1.02], [0.75, 2.0, -1.02], [-0.5, 2.2, -1.02], [-0.5, 2.2, 1.02]], tarp);
  p.sheet([[0.76, 1.74, 0.98], [0.76, 1.74, -0.98], [0.76, 2.0, -0.98], [0.76, 2.0, 0.98]], WHITE, layer + LIT, uv, false);
  p.sheet([[0.75, 1.74, -0.98], [0.75, 1.74, 0.98], [0.75, 2.0, 0.98], [0.75, 2.0, -0.98]], tarp, FACADE.metal, undefined, false);
  p.wheel(0.02, 0.86, 0.34);
  p.wheel(0.02, -0.86, 0.34);
  const [x, , z] = p.at(0.2, 0, 0);
  shops.push(x, z, p.fx, p.fz, 1.8, 0);
}

/** Tabung gas dan bangku plastik di sekitar gerobak; masing-masing bisa terlempar sendiri. */
function cartSide(p: Stand, seed: number, loose: Loosen): void {
  loose(LOOSE.jug, -0.1, -1.1, 0.16, 0.16, () => p.post(-0.1, -1.1, 0, 0.62, 0.16, [70, 130, 70], 8));
  for (let i = 0; i < 3; i++) {
    const [f, s] = [-0.95 - pick(seed, 40 + i) * 0.25, -0.9 + i * 0.75];
    loose(LOOSE.stool, f, s, 0.14, 0.14, () => p.post(f, s, 0, 0.42, 0.14, choose(STOOLS, seed, 5), 7));
  }
}

/** Kerucut lalu lintas penjaga tempat parkir. */
function cone(p: Stand, f: number, s: number): void {
  const orange: Rgb = [232, 92, 32];
  p.box(f, 0.02, s, 0.18, 0.02, 0.18, [44, 42, 42]);
  const rings: [number, number, Rgb][] = [[0.04, 0.135, orange], [0.27, 0.095, [240, 240, 234]], [0.42, 0.068, orange], [0.64, 0.03, orange]];
  for (let j = 0; j + 1 < rings.length; j++) {
    const [[y0, r0, color], [y1, r1]] = [rings[j], rings[j + 1]];
    for (let i = 0; i < 9; i++) {
      const [a, b] = [(i / 9) * 6.2832, ((i + 1) / 9) * 6.2832];
      const at = (angle: number, y: number, r: number): [number, number, number] => [f + Math.sin(angle) * r, y, s + Math.cos(angle) * r];
      p.sheet([at(a, y0, r0), at(b, y0, r0), at(b, y1, r1), at(a, y1, r1)], color, FACADE.metal, undefined, false);
    }
  }
}

function bins(p: Stand): void {
  ([[46, 128, 70], [222, 176, 44], [188, 48, 42]] as Rgb[]).forEach((color, i) => {
    const s = (i - 1) * 0.4;
    p.box(0, 0.5, s, 0.17, 0.32, 0.16, color);
    p.box(0, 0.85, s, 0.19, 0.03, 0.18, DARK);
  });
  p.box(-0.02, 0.12, 0, 0.05, 0.04, 0.62, STEEL);
}

const SEAT = { y: size("benchHeight"), half: size("benchLength") / 2, depth: size("benchDepth") / 2 };

function bench(p: Stand): void {
  const iron: Rgb = [24, 58, 46];
  for (const s of [-SEAT.half + 0.12, SEAT.half - 0.12]) {
    p.box(0, (SEAT.y - 0.036) / 2, s, SEAT.depth - 0.02, (SEAT.y - 0.036) / 2, 0.03, iron);
    p.box(-SEAT.depth - 0.01, SEAT.y + 0.18, s, 0.025, 0.22, 0.03, iron);
  }
  const slat = SEAT.depth / 3 - 0.008;
  for (const k of [-2, 0, 2]) p.box((k * SEAT.depth) / 3, SEAT.y - 0.018, 0, slat, 0.018, SEAT.half, WOOD);
  for (const y of [0.18, 0.34]) p.box(-SEAT.depth + 0.02, SEAT.y + y, 0, 0.015, 0.055, SEAT.half, WOOD);
}

/** Bolard besi berleher emas di mulut trotoar, supaya motor tidak naik. */
function bollard(p: Stand): void {
  const top = size("bollardHeight");
  p.post(0, 0, 0, top - 0.06, 0.055, [30, 34, 34], 8);
  p.post(0, 0, top - 0.2, top - 0.16, 0.066, [186, 142, 52], 8);
  p.blob(0, top - 0.055, 0, 0.065, [30, 34, 34], 0.85);
}

/** Semak taman dan median: gumpalan daun rendah, sebagian berbunga. */
function shrub(p: Stand, seed: number): void {
  const tint = pick(seed, 90);
  const leaf: Rgb = tint < 0.55 ? LEAF : tint < 0.8 ? [150, 176, 70] : [138, 92, 78];
  const count = 2 + Math.floor(pick(seed, 91) * 2);
  for (let i = 0; i < count; i++) {
    const r = 0.3 + pick(seed, 92 + i) * 0.16;
    p.blob((pick(seed, 95 + i) - 0.5) * 0.5, r * 0.62, (i - (count - 1) / 2) * 0.46, r, [leaf[0] + i * 9, leaf[1] + i * 8, leaf[2]], 0.78, FACADE.leaf);
  }
  if (tint > 0.42) return;
  const bloom = choose([[226, 86, 120], [240, 176, 52], [236, 236, 226], [214, 60, 44]] as Rgb[], seed, 8);
  for (let i = 0; i < 6; i++) p.blob((pick(seed, 20 + i) - 0.5) * 0.6, 0.42 + pick(seed, 30 + i) * 0.14, (pick(seed, 40 + i) - 0.5) * 0.9, 0.05, bloom, 1);
}

/** Pos polisi: gardu putih bergaris biru, kaca di tiga sisi, dan lampu putar di atapnya. */
function policePost(p: Stand, half: number): void {
  const w = half;
  const [white, blue, glass]: Rgb[] = [[232, 234, 230], [24, 62, 140], [54, 70, 80]];
  p.box(0, 0.08, 0, w + 0.15, 0.08, w + 0.15, CONCRETE, FACADE.blank);
  p.box(0, 0.56, 0, w, 0.42, w, white, FACADE.blank);
  p.box(0, 0.86, 0, w + 0.012, 0.09, w + 0.012, blue);
  for (const f of [-1, 1]) for (const s of [-1, 1]) p.box(f * (w - 0.05), 1.7, s * (w - 0.05), 0.05, 0.72, 0.05, white);
  // Kaca gelap di dalam bingkai; punggungnya tembok.
  p.box(0, 1.7, 0, w - 0.06, 0.72, w - 0.06, glass);
  p.box(-w + 0.04, 1.7, 0, 0.04, 0.72, w, white, FACADE.blank);
  p.box(0, 2.62, 0, w + 0.02, 0.2, w + 0.02, blue);
  p.box(0, 2.87, 0, w + 0.32, 0.05, w + 0.32, white);
  // Tulisan di depan dan di kedua samping, menyala pada malam hari.
  const uv = officialUv(OFFICIAL.police);
  const sign = Math.min(w, 0.8);
  p.sheet([[w + 0.03, 2.44, sign], [w + 0.03, 2.44, -sign], [w + 0.03, 2.8, -sign], [w + 0.03, 2.8, sign]], WHITE, FACADE.official + LIT, uv, false);
  for (const s of [1, -1]) p.sheet([[-sign * s, 2.44, s * (w + 0.03)], [sign * s, 2.44, s * (w + 0.03)], [sign * s, 2.8, s * (w + 0.03)], [-sign * s, 2.8, s * (w + 0.03)]], WHITE, FACADE.official + LIT, uv, false);
  p.box(0, 2.96, 0, 0.09, 0.05, 0.32, [60, 64, 66]);
  p.box(0, 3.05, -0.18, 0.07, 0.05, 0.12, [28, 70, 200]);
  p.box(0, 3.05, 0.18, 0.07, 0.05, 0.12, [196, 32, 30]);
}

function planter(p: Stand, seed: number): void {
  p.box(0, 0.26, 0, 0.3, 0.26, 0.62, CONCRETE, FACADE.blank);
  p.box(0, 0.53, 0, 0.33, 0.025, 0.65, [214, 210, 200], FACADE.blank);
  for (let i = 0; i < 3; i++) p.blob((pick(seed, 50 + i) - 0.5) * 0.12, 0.66 + pick(seed, i) * 0.12, (i - 1) * 0.36, 0.34, [LEAF[0] + i * 12, LEAF[1] + i * 10, LEAF[2]], 0.7, FACADE.leaf);
  const bloom = choose([[226, 86, 120], [240, 176, 52], [236, 236, 226]] as Rgb[], seed, 8);
  for (let i = 0; i < 9; i++) p.blob((pick(seed, 20 + i) - 0.5) * 0.5, 0.8 + pick(seed, 30 + i) * 0.12, (i - 4) * 0.13, 0.055, bloom, 1);
}

const SHELTER_POST = size("shelterLength") / 2 - 0.25;

function shelter(p: Stand, seed: number, shops: number[]): void {
  const green: Rgb = [30, 104, 78];
  const [long, deep, top] = [size("shelterLength") / 2, size("shelterDepth") / 2, size("shelterHeight")];
  for (const s of [-SHELTER_POST, SHELTER_POST]) {
    p.post(-0.62, s, 0, top - 0.13, 0.05, green);
    p.box(0.02, top - 0.18, s, 0.86, 0.04, 0.04, green);
  }
  p.sheet([[deep, top - 0.24, long], [deep, top - 0.24, -long], [0, top, -long], [0, top, long]], [54, 128, 104]);
  p.sheet([[0, top, long], [0, top, -long], [-deep, top - 0.12, -long], [-deep, top - 0.12, long]], [54, 128, 104]);
  p.sheet([[deep, top - 0.38, long], [deep, top - 0.38, -long], [deep, top - 0.22, -long], [deep, top - 0.22, long]], [226, 224, 214]);
  p.sheet([[deep + 0.01, top - 0.38, 0.32], [deep + 0.01, top - 0.38, -0.32], [deep + 0.01, top - 0.22, -0.32], [deep + 0.01, top - 0.22, 0.32]], WHITE, FACADE.official + LIT, officialUv(OFFICIAL.halt), false);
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

/** Benda setinggi pinggang ke bawah atau setipis tiang jemuran: tidak digambar dari jauh. */
const SMALL_THINGS = new Set<number>([
  FURNITURE.pots, FURNITURE.chairs, FURNITURE.crates, FURNITURE.drums, FURNITURE.cage, FURNITURE.weeds, FURNITURE.laundry,
  FURNITURE.shrub, FURNITURE.bollard, FURNITURE.bin, FURNITURE.bench, FURNITURE.planter, FURNITURE.hump,
]);

/** Perabot trotoar satu chunk. `poles` menerima x, z, jari-jari, tinggi untuk collider; `props` benda yang bisa roboh, lihat looseKinds.ts. */
export function addFurniture(mesh: MeshBuilder, data: ChunkData, poles: number[], shops: number[], vendors: number[], posts: number[], props: number[]): void {
  data.furniture.forEach(([xc, zc, angle, kind, half = 0, name], i) => {
    const x = xc * CM;
    const z = zc * CM;
    const seed = xc * 0.013 + zc * 0.0071 + i;
    const p = new Stand(mesh, x, z, angle);
    const solid = (r: number, h: number, f = 0, s = 0) => {
      const [px, , pz] = p.at(f, 0, s);
      poles.push(px, pz, r, h);
    };
    /** Seseorang di titik ini; `toward` 1 menghadap jalan, -1 membelakanginya. `idle`: 1 bersantai, 2 bersantai di bawah atap. */
    const post = (f: number, s: number, toward: 1 | -1, seat: boolean, idle = 0) => {
      const [px, , pz] = p.at(f, 0, s);
      posts.push(px, pz, Math.atan2(p.fx * toward, p.fz * toward), (seat ? 1 : 0) + idle * 2);
    };
    const loose: Loosen = (what, f, s, hf, hs, draw, solids = []) => {
      const [first, pole] = [mesh.vertexCount, poles.length / 4];
      mesh.closed = true;
      draw();
      mesh.closed = false;
      for (const [r, h, sf, ss] of solids) solid(r, h, sf, ss);
      const [px, , pz] = p.at(f, 0, s);
      props.push(first, mesh.vertexCount - first, px, pz, angle, hf, hs, pole, solids.length, what);
    };
    mesh.seed = pick(seed, 99);
    mesh.fine = SMALL_THINGS.has(kind);
    if (addYardItem(p, kind, seed, half, shops, solid, post, loose, name) || addAlleyItem(p, kind, seed, half, shops, solid, post, loose)) return;
    switch (kind) {
      case FURNITURE.utilityPole:
        utilityPole(p, seed);
        return solid(0.14, 6);
      case FURNITURE.cart:
        loose(LOOSE.cart, 0, 0, 0.42, 0.88, () => cart(p, seed, shops), [[0.42, 1.6, 0, -0.42], [0.42, 1.6, 0, 0.42]]);
        cartSide(p, seed, loose);
        vendors.push(x, z);
        post(-0.62, -0.42, 1, false);
        if (pick(seed, 70) < 0.55) post(-0.95 - pick(seed, 42) * 0.25, 0.6, 1, true);
        else if (pick(seed, 71) < 0.5) post(-0.75, 1.15, 1, false);
        return;
      case FURNITURE.bin:
        return loose(LOOSE.bins, 0, 0, 0.2, 0.58, () => bins(p), [[0.3, 1, 0, 0]]);
      case FURNITURE.bench:
        loose(LOOSE.bench, 0, 0, 0.24, SEAT.half, () => bench(p), [[0.35, 0.6, 0, 0]]);
        for (const [i, s] of [-0.3, 0.3].entries()) if (pick(seed, 72 + i) < 0.5) post(-0.02, s, 1, true, 1);
        return;
      case FURNITURE.planter:
        return loose(LOOSE.planter, 0, 0, 0.33, 0.65, () => planter(p, seed), [[0.42, 0.7, 0, 0]]);
      case FURNITURE.shelter:
        shelter(p, seed, shops);
        for (const [i, s] of [-0.75, 0.05, 0.85].entries()) if (pick(seed, 72 + i) < 0.4) post(-0.33, s, 1, true, 2);
        if (pick(seed, 76) < 0.6) post(0.3, pick(seed, 77) - 0.5, 1, false, 2);
        solid(0.08, 2.4, -0.62, -SHELTER_POST);
        return solid(0.08, 2.4, -0.62, SHELTER_POST);
      case FURNITURE.stopSign:
        loose(LOOSE.sign, 0, 0, 0.06, 0.06, () => stopSign(p), [[0.06, 2.6, 0, 0]]);
        if (pick(seed, 72) < 0.55) post(-0.5, 0.7, 1, false, 1);
        return;
      case FURNITURE.noParking:
        loose(LOOSE.sign, 0, 0, 0.06, 0.06, () => noParking(p), [[0.06, 2.6, 0, 0]]);
        // Tukang parkir menandai lahannya dengan kerucut di sepanjang trotoar.
        if (pick(seed, 80) < 0.6) for (let k = 0; k < 3; k++) {
          const [f, s] = [1.1 + k * 1.2, (pick(seed, 81 + k) - 0.5) * 0.12];
          loose(LOOSE.cone, f, s, 0.18, 0.18, () => cone(p, f, s));
        }
        return;
      case FURNITURE.billboard:
        billboard(p, seed);
        return solid(0.22, 6, -0.2);
      case FURNITURE.becak:
        return loose(LOOSE.becak, 0, -0.18, 0.52, 1.1, () => becak(p, seed), [[0.42, 1.5, 0, 0.5], [0.25, 1, 0, -0.8]]);
      case FURNITURE.bollard:
        bollard(p);
        return solid(0.07, 0.7);
      case FURNITURE.shrub:
        shrub(p, seed);
        return solid(0.22, 0.45);
      case FURNITURE.policePost: {
        const wide = half || 1.2;
        policePost(p, wide);
        for (const f of [-1, 1]) for (const s of [-1, 1]) solid(wide * 0.55, 2.6, f * wide * 0.45, s * wide * 0.45);
        return;
      }
    }
  });
  mesh.fine = false;
  mesh.seed = 0;
  for (const [x0, z0, x1, z1] of data.wires) addWires(mesh, x0 * CM, z0 * CM, x1 * CM, z1 * CM);
}

/** Tiga kabel listrik di atas, lalu beberapa ikat kabel internet yang melendut berbeda-beda. */
function addWires(mesh: MeshBuilder, x0: number, z0: number, x1: number, z1: number): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  if (len < 1) return;
  const nx = -(z1 - z0) / len;
  const nz = (x1 - x0) / len;
  const seed = Math.abs(x0 * 3.1 + z0 * 1.7);
  const strands: [side: number, height: number, r: number, sag: number][] = [[-0.72, POWER_Y, 0.012, 0.32], [0, POWER_Y, 0.012, 0.38], [0.72, POWER_Y, 0.012, 0.35], [0.08, TELECOM_Y + 0.12, 0.032, 0.45], [-0.05, TELECOM_Y, 0.018, 0.62]];
  for (let i = 0; i < 4; i++) strands.push([(i - 1.5) * 0.09, TELECOM_Y + 0.22 - i * 0.07, 0.009 + pick(seed, i) * 0.012, 0.42 + pick(seed, 10 + i) * 0.42]);
  strands.forEach(([side, height, r, sag], i) => {
    addCable(mesh, [x0 + nx * side, RAISED_Y + height, z0 + nz * side], [x1 + nx * side, RAISED_Y + height, z1 + nz * side], r, sag * (len / 32), i < 5 ? 7 : 5);
  });
}
