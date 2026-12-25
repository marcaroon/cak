import type { ChunkData } from "../geo/mapTypes";
import { addAlleyStrip, addLettering } from "./alleyProps";
import { BANNER_LAYERS, FACADE, FENCE, FURNITURE, LIT, RAISED_Y, SIGNS_PER_LAYER } from "./layers";
import { addPalaceFence } from "./palaceFence";
import { LOOSE, type Loosen } from "./looseKinds";
import { WHITE, type MeshBuilder, type Rgb } from "./meshBuilder";
import { Stand } from "./Stand";

const CM = 0.01;
const BAMBOO: Rgb = [176, 146, 92];
const IRON: Rgb = [62, 66, 68];
const PLASTER: Rgb = [214, 208, 194];
const WOOD: Rgb = [128, 84, 50];
const GREENS: Rgb[] = [[150, 176, 96], [120, 156, 84], [176, 188, 104], [104, 142, 92]];
const TARPS: Rgb[] = [[214, 96, 34], [34, 92, 168], [200, 48, 44], [38, 128, 92]];
const STOOLS: Rgb[] = [[204, 44, 40], [36, 92, 180], [36, 140, 84]];
const POT_COLORS: Rgb[] = [[168, 88, 56], [58, 58, 60], [222, 218, 206], [60, 118, 160], [196, 176, 60]];
const FENCE_PAINT: Rgb[] = [[232, 226, 210], [206, 216, 196], [222, 200, 172], [200, 208, 212], [226, 216, 170], [214, 188, 178]];
const CLOTHES: Rgb[] = [[204, 72, 60], [236, 232, 220], [70, 118, 172], [226, 182, 70], [88, 140, 96], [168, 92, 140], [54, 60, 78]];

const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const choose = <T,>(list: readonly T[], seed: number, salt: number): T => list[Math.floor(pick(seed, salt) * list.length)];

/** Tempat satu kain spanduk di tekstur. Enam pertama tenda makanan, sisanya spanduk kampung. */
function cloth(id: number): { layer: number; uv: [number, number, number, number] } {
  const v0 = (id % SIGNS_PER_LAYER) / SIGNS_PER_LAYER;
  return { layer: FACADE.banner + (Math.floor(id / SIGNS_PER_LAYER) % BANNER_LAYERS), uv: [0.003, v0 + 0.004, 0.997, v0 + 1 / SIGNS_PER_LAYER - 0.004] };
}
const FOOD = 6;
const NOTICES = [8, 9, 10, 11];
const WELCOME = [6, 7];

/** Tenda kaki lima: kain lukis di depan, atap terpal, meja panjang, dan bangku plastik. */
function tent(p: Stand, seed: number, shops: number[]): void {
  const tarp = choose(TARPS, seed, 1);
  const { layer, uv } = cloth(Math.floor(pick(seed, 2) * FOOD));
  const [hf, hs] = [1.25, 1.7];
  for (const f of [-hf, hf]) for (const s of [-hs, hs]) p.post(f, s, 0, f > 0 ? 2.15 : 2.35, 0.022, IRON, 5);
  // Atap terpal melendut di tengah.
  const roof: [number, number][] = [[hf + 0.45, 2.02], [0.35, 2.3], [-0.45, 2.42], [-hf - 0.2, 2.3]];
  for (let i = 0; i + 1 < roof.length; i++) {
    const [[f0, y0], [f1, y1]] = [roof[i], roof[i + 1]];
    for (const [s0, s1, d0, d1] of [[hs + 0.12, 0, 0, 0.07], [0, -hs - 0.12, 0.07, 0]] as const) p.sheet([[f0, y0 - d0, s0], [f0, y0 - d1, s1], [f1, y1 - d1, s1], [f1, y1 - d0, s0]], tarp);
  }
  const front = hf + 0.02;
  p.sheet([[front, 1.02, hs], [front, 1.02, -hs], [front, 1.87, -hs], [front, 1.87, hs]], WHITE, layer + LIT, uv, false);
  p.sheet([[front - 0.01, 1.02, -hs], [front - 0.01, 1.02, hs], [front - 0.01, 1.87, hs], [front - 0.01, 1.87, -hs]], [226, 218, 196], FACADE.metal, undefined, false);
  const side: Rgb = [tarp[0] * 0.8, tarp[1] * 0.8, tarp[2] * 0.8];
  p.sheet([[-hf, 0.5, -hs], [hf, 0.5, -hs], [hf, 2.1, -hs], [-hf, 2.3, -hs]], side);
  // Meja dan bangku menghadap tukang masak.
  p.box(0.45, 0.74, 0.1, 0.26, 0.02, 1.35, [206, 188, 150]);
  for (const s of [-1.1, 1.3]) for (const f of [0.25, 0.65]) p.post(f, s, 0, 0.72, 0.02, IRON, 4);
  for (let i = 0; i < 4; i++) p.box(0.45, 0.83, -0.9 + i * 0.62, 0.035, 0.07, 0.035, choose(CLOTHES, seed, 20 + i));
  // Kompor, wajan, dan lemari kaca.
  p.box(-0.65, 0.45, -0.7, 0.3, 0.45, 0.6, [110, 116, 118]);
  p.post(-0.65, -0.9, 0.9, 0.99, 0.24, [40, 40, 42], 9);
  p.box(-0.65, 0.45, 0.8, 0.28, 0.45, 0.5, choose(TARPS, seed, 6));
  p.box(-0.65, 1.12, 0.8, 0.22, 0.22, 0.46, [150, 172, 178]);
  p.post(-1, -1.35, 0, 0.55, 0.15, [62, 154, 84], 8);
  p.box(0, 2.05, 0, 0.03, 0.05, 0.03, [255, 246, 214], FACADE.metal);
  const [x, , z] = p.at(0.2, 0, 0);
  shops.push(x, z, p.fx, p.fz, 3.2, 0);
}

/** Satu tanaman: bilah tegak seperti lidah mertua, atau semak membulat. */
function plant(p: Stand, f: number, s: number, y: number, size: number, seed: number): void {
  const green = choose(GREENS, seed, 4);
  if (pick(seed, 5) < 0.45) {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + pick(seed, 30 + i);
      const lean = 0.1 + pick(seed, 40 + i) * 0.35;
      const tall = size * (1.2 + pick(seed, 50 + i) * 0.9);
      const [cf, cs] = [Math.cos(a), Math.sin(a)];
      const w = 0.035 + size * 0.06;
      p.sheet([[f + cs * w, y, s - cf * w], [f - cs * w, y, s + cf * w], [f + cf * lean * tall - cs * w * 0.15, y + tall, s + cs * lean * tall + cf * w * 0.15], [f + cf * lean * tall + cs * w * 0.15, y + tall, s + cs * lean * tall - cf * w * 0.15]], green, FACADE.leaf, [0, 0, 0.12, 0.6]);
    }
  } else {
    p.blob(f, y + size * 0.62, s, size * 0.72, green, 0.95, FACADE.leaf);
    if (pick(seed, 6) < 0.5) for (let i = 0; i < 5; i++) p.blob(f + (pick(seed, 60 + i) - 0.5) * size, y + size * (0.9 + pick(seed, 70 + i) * 0.4), s + (pick(seed, 80 + i) - 0.5) * size, 0.045, choose([[226, 86, 120], [240, 176, 52], [236, 236, 226]] as Rgb[], seed, 7), 1);
  }
}

function pots(p: Stand, seed: number, loose: Loosen): void {
  const count = 3 + Math.floor(pick(seed, 1) * 2);
  for (let i = 0; i < count; i++) {
    const s = (i - (count - 1) / 2) * 0.46;
    const f = (pick(seed, 10 + i) - 0.5) * 0.16;
    const r = 0.13 + pick(seed, 20 + i) * 0.06;
    const h = 0.2 + pick(seed, 24 + i) * 0.16;
    loose(LOOSE.pot, f, s, r, r, () => {
      p.post(f, s, 0, h, r, choose(POT_COLORS, seed, 28 + i), 8);
      plant(p, f, s, h, 0.3 + pick(seed, 34 + i) * 0.25, seed + i * 1.7);
    }, [[r + 0.05, 0.7, f, s]]);
  }
}

/** Dagangan yang dikeluarkan ke muka toko: krat minuman, galon, karung, dan rak jajan. */
function crates(p: Stand, seed: number, loose: Loosen): void {
  const color = choose([[196, 42, 36], [226, 168, 38], [40, 96, 168]] as Rgb[], seed, 1);
  const tall = 2 + Math.floor(pick(seed, 2) * 3);
  for (let i = 0; i < tall; i++) {
    loose(LOOSE.crate, 0, -0.5, 0.16, 0.22, () => {
      p.box(0, 0.15 + i * 0.3, -0.5, 0.16, 0.13, 0.22, color);
      for (let k = 0; k < 3; k++) p.box(0.162, 0.17 + i * 0.3, -0.64 + k * 0.14, 0.004, 0.06, 0.045, [30, 26, 24]);
    }, i ? [] : [[0.26, 1, 0, -0.5]]);
  }
  for (let i = 0; i < 2; i++) {
    const s = 0 + i * 0.33;
    loose(LOOSE.jug, 0.02, s, 0.135, 0.135, () => {
      p.post(0.02, s, 0.02, 0.36, 0.135, [96, 156, 206], 9);
      p.post(0.02, s, 0.36, 0.46, 0.05, [70, 126, 190], 7);
    });
  }
  // Rak kawat berisi jajanan.
  loose(LOOSE.rack, 0, 0.78, 0.14, 0.2, () => {
    for (const o of [-0.17, 0.17]) p.post(-0.05, 0.78 + o, 0, 1.45, 0.012, IRON, 4);
    for (let j = 0; j < 4; j++) {
      p.box(0, 0.3 + j * 0.34, 0.78, 0.14, 0.008, 0.2, IRON);
      for (let k = 0; k < 3; k++) p.box(0, 0.4 + j * 0.34, 0.65 + k * 0.13, 0.09, 0.09, 0.052, choose(CLOTHES, seed, 40 + j * 3 + k));
    }
  }, [[0.26, 1.2, 0, 0.78]]);
}

function laundry(p: Stand, seed: number): void {
  for (const s of [-1.1, 1.1]) {
    p.post(0, s, 0, 1.7, 0.022, IRON, 5);
    p.box(0, 1.68, s, 0.3, 0.014, 0.014, IRON);
  }
  for (const [k, f] of [-0.24, 0.24].entries()) {
    p.box(f, 1.68, 0, 0.004, 0.004, 1.1, [210, 210, 206]);
    let s = -0.98;
    for (let i = 0; s < 0.8; i++) {
      const w = 0.24 + pick(seed, 10 + i + k * 9) * 0.3;
      const drop = 0.4 + pick(seed, 30 + i + k * 9) * 0.5;
      if (pick(seed, 50 + i + k * 9) > 0.18) p.sheet([[f, 1.68 - drop, s + w], [f, 1.68 - drop, s], [f, 1.68, s], [f, 1.68, s + w]], choose(CLOTHES, seed, 70 + i + k * 9));
      s += w + 0.05;
    }
  }
}

/** Bendera Merah Putih, berkibar sedikit melengkung. */
function flag(p: Stand): void {
  p.box(0, 0.12, 0, 0.22, 0.12, 0.22, PLASTER, FACADE.blank);
  p.post(0, 0, 0.2, 5.8, 0.032, [226, 228, 226], 7);
  const wave = (i: number) => Math.sin(i * 1.1) * 0.09;
  for (let i = 0; i < 5; i++) {
    const [a, b] = [0.04 + i * 0.24, 0.04 + (i + 1) * 0.24];
    const sag = i * 0.03;
    p.sheet([[wave(i), 5.25 - sag, a], [wave(i + 1), 5.22 - sag, b], [wave(i + 1), 5.62 - sag, b], [wave(i), 5.65 - sag, a]], [206, 28, 32]);
    p.sheet([[wave(i), 4.85 - sag, a], [wave(i + 1), 4.82 - sag, b], [wave(i + 1), 5.22 - sag, b], [wave(i), 5.25 - sag, a]], [246, 246, 242]);
  }
}

function banner(p: Stand, seed: number): void {
  const { layer, uv } = cloth(NOTICES[Math.floor(pick(seed, 1) * NOTICES.length)]);
  for (const s of [-1.55, 1.55]) p.post(0, s, 0, 2.7, 0.03, BAMBOO, 5);
  p.sheet([[0.035, 1.85, 1.5], [0.035, 1.85, -1.5], [0.035, 2.6, -1.5], [0.035, 2.6, 1.5]], WHITE, layer, uv, false);
  p.sheet([[-0.035, 1.85, -1.5], [-0.035, 1.85, 1.5], [-0.035, 2.6, 1.5], [-0.035, 2.6, -1.5]], WHITE, layer, uv, false);
}

/** Gapura kampung: dua tiang bertingkat, balok nama, dan mahkota merah putih. */
function gateway(p: Stand, seed: number, half: number, name = ""): void {
  const paint = choose([[190, 36, 32], [34, 110, 76], [212, 160, 46]] as Rgb[], seed, 1);
  const { layer, uv } = cloth(WELCOME[Math.floor(pick(seed, 2) * WELCOME.length)]);
  for (const s of [-half, half]) {
    p.box(0, 0.35, s, 0.27, 0.35, 0.27, [120, 116, 110], FACADE.blank);
    p.box(0, 1.95, s, 0.2, 1.35, 0.2, WHITE, FACADE.blank);
    for (const y of [1.1, 1.9, 2.7]) p.box(0, y, s, 0.215, 0.1, 0.215, paint);
    p.box(0, 3.36, s, 0.27, 0.07, 0.27, paint);
    p.box(0, 3.95, s, 0.2, 0.52, 0.2, WHITE, FACADE.blank);
    p.box(0, 4.52, s, 0.26, 0.06, 0.26, paint);
    p.box(0, 4.7, s, 0.15, 0.13, 0.15, paint);
    p.box(0, 4.9, s, 0.07, 0.1, 0.07, [226, 190, 80]);
  }
  p.box(0, 3.95, 0, 0.11, 0.46, half - 0.2, PLASTER, FACADE.blank);
  p.box(0, 4.45, 0, 0.15, 0.05, half - 0.2, paint);
  p.box(0, 3.47, 0, 0.15, 0.05, half - 0.2, paint);
  if (name) {
    // Nama kampung di kedua muka balok.
    p.box(0, 3.96, 0, 0.13, 0.33, half - 0.24, paint);
    for (const back of [false, true]) addLettering(p, name, back ? -0.136 : 0.136, 3.96, 0.44, half * 2 - 0.72, paint, back);
    return;
  }
  const wide = Math.min(half - 0.26, 1.7);
  const tall = wide / 4;
  for (const [f, k] of [[0.118, 1], [-0.118, -1]] as const) p.sheet([[f, 3.96 - tall, wide * k], [f, 3.96 - tall, -wide * k], [f, 3.96 + tall, -wide * k], [f, 3.96 + tall, wide * k]], WHITE, layer, uv, false);
}

/** Rumpun pisang di tanah kosong: batang semu dan daun lebar yang melengkung. */
function banana(p: Stand, seed: number): void {
  const stems = 2 + Math.floor(pick(seed, 1) * 2);
  for (let i = 0; i < stems; i++) {
    const [f, s] = [(pick(seed, 10 + i) - 0.5) * 1.1, (pick(seed, 14 + i) - 0.5) * 1.3];
    const tall = 1.3 + pick(seed, 18 + i) * 1.1;
    p.post(f, s, 0, tall, 0.09, [122, 128, 74], 6);
    const leaves = 6;
    for (let k = 0; k < leaves; k++) {
      const a = k * 2.4 + pick(seed, 22 + i * 7 + k);
      const [cf, cs] = [Math.cos(a), Math.sin(a)];
      const reach = 1 + pick(seed, 50 + i * 7 + k) * 0.55;
      const up = 0.55 + (k / leaves) * 0.7;
      const half = 0.2 + pick(seed, 80 + k) * 0.07;
      const color = k === 0 ? ([176, 142, 82] as Rgb) : choose(GREENS, seed, 90 + k);
      const spine: [number, number, number][] = [[0.05, tall - 0.1, 0.05], [reach * 0.5, tall + up * 0.75, half], [reach, tall + up * (k === 0 ? -0.5 : 0.25), 0.05]];
      for (let j = 0; j < 2; j++) {
        const [[d0, y0, w0], [d1, y1, w1]] = [spine[j], spine[j + 1]];
        p.sheet([[f + cf * d0 - cs * w0, y0, s + cs * d0 + cf * w0], [f + cf * d1 - cs * w1, y1, s + cs * d1 + cf * w1], [f + cf * d1 + cs * w1, y1, s + cs * d1 - cf * w1], [f + cf * d0 + cs * w0, y0, s + cs * d0 - cf * w0]], color, FACADE.metal, [j * 0.5, 0, j * 0.5 + 0.5, 0.2]);
      }
    }
  }
}

/** Ilalang dan semak liar setinggi lutut. */
function weeds(p: Stand, seed: number): void {
  // Tiga rumpun; tiap helai sempit dan rebah ke luar rumpunnya.
  for (let i = 0; i < 24; i++) {
    const clump = i % 3;
    const a = pick(seed, i) * 6.28;
    const d = pick(seed, 30 + i) * 0.16;
    const [cx, cy] = [Math.cos(clump * 2.1 + seed) * 0.55, Math.sin(clump * 2.1 + seed) * 0.55];
    const [cf, cs] = [Math.cos(a), Math.sin(a)];
    const [f, s] = [cx + cf * d, cy + cs * d];
    const tall = 0.22 + pick(seed, 60 + i) * 0.42;
    const reach = tall * (0.25 + pick(seed, 80 + i) * 0.7);
    const w = 0.022 + pick(seed, 90 + i) * 0.02;
    p.sheet([[f + cs * w, 0, s - cf * w], [f - cs * w, 0, s + cf * w], [f + cf * reach - cs * 0.004, tall, s + cs * reach + cf * 0.004], [f + cf * reach + cs * 0.004, tall, s + cs * reach - cf * 0.004]], pick(seed, 100 + i) < 0.3 ? [178, 160, 98] : [96 + pick(seed, 110 + i) * 40, 122 + pick(seed, 120 + i) * 30, 58]);
  }
  if (pick(seed, 9) < 0.4) p.blob(0.1, 0.24, -0.1, 0.34, choose(GREENS, seed, 7), 0.85, FACADE.leaf);
}

/** Isi halaman. Mengembalikan false bila jenisnya bukan milik berkas ini. */
export function addYardItem(p: Stand, kind: number, seed: number, half: number, shops: number[], solid: (r: number, h: number, f?: number, s?: number) => void, post: (f: number, s: number, toward: 1 | -1, seat: boolean) => void, loose: Loosen, name = ""): boolean {
  switch (kind) {
    case FURNITURE.tent:
      tent(p, seed, shops);
      for (let i = 0; i < 4; i++) {
        const s = -1 + i * 0.68;
        loose(LOOSE.stool, 0.95, s, 0.15, 0.15, () => p.post(0.95, s, 0, 0.44, 0.15, choose(STOOLS, seed, 3), 8));
      }
      for (const [f, s] of [[-0.65, -0.7], [-0.65, 0.8], [0.5, -0.7], [0.5, 0.8]]) solid(0.42, 1.2, f, s);
      post(-1.12, -0.2, 1, false);
      for (let i = 0; i < 4; i++) if (pick(seed, 90 + i) < 0.42) post(0.95, -1 + i * 0.68, -1, true);
      return true;
    case FURNITURE.pots:
      pots(p, seed, loose);
      return true;
    case FURNITURE.crates:
      crates(p, seed, loose);
      return true;
    case FURNITURE.laundry:
      laundry(p, seed);
      solid(0.05, 1.7, 0, -1.1);
      solid(0.05, 1.7, 0, 1.1);
      return true;
    case FURNITURE.flag:
      flag(p);
      solid(0.2, 4);
      return true;
    case FURNITURE.banner:
      banner(p, seed);
      solid(0.05, 2.6, 0, -1.55);
      solid(0.05, 2.6, 0, 1.55);
      return true;
    case FURNITURE.banana:
      banana(p, seed);
      solid(0.35, 1.5);
      return true;
    case FURNITURE.weeds:
      weeds(p, seed);
      solid(0.12, 0.3);
      return true;
    case FURNITURE.gateway:
      gateway(p, seed, half, name);
      solid(0.28, 4, 0, -half);
      solid(0.28, 4, 0, half);
      return true;
  }
  return false;
}

/** Isi gang setinggi lutut atau setipis kabel: tidak digambar dari jauh. */
const SMALL_STRIPS = new Set<number>([FENCE.plants, FENCE.cable, FENCE.drain]);

/** Pagar persil: teralis di atas tembok rendah, tembok penuh, atau pagar hidup. */
export function addFences(mesh: MeshBuilder, data: ChunkData, block: (ax: number, az: number, bx: number, bz: number, height: number) => void): void {
  for (const [kind, tone, ...at] of data.fences) {
    const [ax, az, bx, bz] = at.map((v) => v * CM);
    mesh.fine = SMALL_STRIPS.has(kind);
    if (kind !== FENCE.palace && addAlleyStrip(mesh, kind, tone, ax, az, bx, bz, at.slice(4), block)) continue;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.3) continue;
    const [tx, tz] = [(bx - ax) / len, (bz - az) / len];
    if (kind === FENCE.palace) {
      block(ax, az, bx, bz, addPalaceFence(mesh, ax, az, tx, tz, len, tone));
      continue;
    }
    const paint = FENCE_PAINT[Math.floor(tone * FENCE_PAINT.length) % FENCE_PAINT.length];
    mesh.seed = tone;
    const bar = (t: number, y: number, half: number, hy: number, hw: number, color: Rgb, layer: number, under = false) => mesh.box(ax + tx * t, RAISED_Y + y, az + tz * t, tx, tz, half, hy, hw, color, layer, under);
    const height = kind === FENCE.zinc ? 2.05 : kind === FENCE.wall ? 1.75 : kind === FENCE.bars ? 1.5 : 1.15;
    block(ax, az, bx, bz, height);
    if (kind === FENCE.zinc) {
      zinc(mesh, ax, az, tx, tz, len, tone);
      continue;
    }
    const posts = Math.max(1, Math.round(len / 2.8));
    if (kind === FENCE.hedge) {
      bar(len / 2, 0.16, len / 2, 0.16, 0.13, PLASTER, FACADE.blank);
      hedge(mesh, ax, az, tx, tz, len, tone);
      continue;
    }
    for (let i = 0; i <= posts; i++) {
      const t = Math.min(len - 0.12, Math.max(0.12, (i / posts) * len));
      bar(t, height / 2, 0.13, height / 2, 0.13, paint, FACADE.blank);
      bar(t, height + 0.04, 0.17, 0.04, 0.17, PLASTER, FACADE.blank, true);
    }
    if (kind === FENCE.wall) {
      bar(len / 2, 0.8, len / 2, 0.8, 0.075, paint, FACADE.blank);
      bar(len / 2, 1.62, len / 2, 0.035, 0.12, PLASTER, FACADE.blank, true);
      continue;
    }
    bar(len / 2, 0.27, len / 2, 0.27, 0.085, paint, FACADE.blank);
    const steel: Rgb = tone < 0.4 ? IRON : tone < 0.7 ? [228, 228, 222] : [44, 92, 74];
    for (const y of [0.66, 1.3]) bar(len / 2, y, len / 2, 0.016, 0.014, steel, FACADE.metal);
    // Jeruji 2 cm lebih tipis daripada sepiksel sejak beberapa puluh meter.
    mesh.fine = true;
    const count = Math.floor(len / 0.17);
    for (let i = 1; i < count; i++) {
      const t = (i / count) * len;
      const [x, z] = [ax + tx * t, az + tz * t];
      // Jeruji berupa dua bidang silang agar tetap ringan.
      for (const [ux, uz] of [[tx, tz], [-tz, tx]]) {
        for (const s of [1, -1]) {
          const [wx, wz] = [ux * 0.011 * s, uz * 0.011 * s];
          mesh.quad([x - wx, RAISED_Y + 0.52, z - wz], [x + wx, RAISED_Y + 0.52, z + wz], [x + wx, RAISED_Y + 1.44, z + wz], [x - wx, RAISED_Y + 1.44, z - wz], [-uz * s, 0, ux * s], [0, 0, 0.02, 0.3], steel, FACADE.metal);
        }
      }
    }
  }
  mesh.fine = false;
  mesh.seed = 0;
}

/** Pagar seng penutup tanah kosong: lembaran karatan dan cat pudar yang tingginya tidak rata. */
function zinc(mesh: MeshBuilder, ax: number, az: number, tx: number, tz: number, len: number, seed: number): void {
  const sheets = Math.max(1, Math.round(len / 0.86));
  const paints: Rgb[] = [[255, 255, 255], [214, 222, 226], [120, 168, 196], [232, 226, 216], [142, 176, 132]];
  const theme = paints[Math.floor(pick(seed, 1) * paints.length)];
  for (let i = 0; i < sheets; i++) {
    const [t0, t1] = [(i / sheets) * len, ((i + 1) / sheets) * len];
    const top = RAISED_Y + 1.86 + pick(seed * 9 + i, 2) * 0.2;
    const o = (i % 2) * 0.014;
    const color = pick(seed * 9 + i, 3) < 0.72 ? theme : paints[Math.floor(pick(seed * 9 + i, 4) * paints.length)];
    const p = (t: number, y: number, w: number): [number, number, number] => [ax + tx * t - tz * w, y, az + tz * t + tx * w];
    const u = pick(seed * 9 + i, 5);
    const uv = [u, u * 0.7, u + 0.34, u * 0.7 + 0.8] as const;
    mesh.quad(p(t0, RAISED_Y + 0.02, 0.03 + o), p(t1, RAISED_Y + 0.02, 0.03 + o), p(t1, top, 0.03 + o), p(t0, top, 0.03 + o), [-tz, 0, tx], uv, color, FACADE.roofMetal, [0.72, 1]);
    mesh.quad(p(t1, RAISED_Y + 0.02, -0.03 - o), p(t0, RAISED_Y + 0.02, -0.03 - o), p(t0, top, -0.03 - o), p(t1, top, -0.03 - o), [tz, 0, -tx], uv, color, FACADE.roofMetal, [0.72, 1]);
  }
  for (let t = 0.1; t < len; t += 2.6) mesh.box(ax + tx * t, RAISED_Y + 1.05, az + tz * t, tx, tz, 0.035, 1.05, 0.05, WOOD, FACADE.metal);
}

/** Semak panjang dengan punggung bergelombang. */
function hedge(mesh: MeshBuilder, ax: number, az: number, tx: number, tz: number, len: number, seed: number): void {
  const steps = Math.max(2, Math.round(len / 0.45));
  const color = GREENS[Math.floor(seed * 7.7 * GREENS.length) % GREENS.length];
  const ring = [[0.2, 0.26], [0.27, 0.55], [0.24, 0.92], [0.1, 1.1], [-0.1, 1.1], [-0.24, 0.92], [-0.27, 0.55], [-0.2, 0.26]];
  const base = mesh.vertexCount;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * len;
    ring.forEach(([w, y], k) => {
      const swell = 0.86 + 0.28 * pick(i + seed * 50, k);
      const [ow, oy] = [w * swell, 0.2 + (y - 0.2) * (0.92 + 0.16 * pick(i + seed * 31, k + 20))];
      const flat = Math.hypot(w, (y - 0.62) * 0.55) || 1;
      mesh.vertex(ax + tx * t - tz * ow, RAISED_Y + oy, az + tz * t + tx * ow, (-tz * w) / flat, ((y - 0.62) * 0.55) / flat, (tx * w) / flat, t / 0.9, k * 0.34, color, FACADE.leaf, 0.5 + 0.5 * Math.min(1, y));
    });
  }
  const n = ring.length;
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k + 1 < n; k++) {
      const a = base + i * n + k;
      mesh.triangle(a, a + n, a + 1);
      mesh.triangle(a + 1, a + n, a + n + 1);
    }
  }
}
