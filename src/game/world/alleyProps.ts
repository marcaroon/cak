import { addCable } from "./facadeDetail";
import { CHARACTER } from "./homes";
import { FACADE, FENCE, FURNITURE, GLYPH_GRID, LIT, MURALS_PER_LAYER, MURAL_LAYERS, NOTICE_COLUMNS, NOTICE_ROWS, RAISED_Y } from "./layers";
import { LOOSE, type Loosen } from "./looseKinds";
import { WHITE, type MeshBuilder, type Rgb } from "./meshBuilder";
import { Stand } from "./Stand";

/**
 * Isi gang kampung: teras, kanopi seng, pot berjajar, tutup selokan, tembok
 * bermural, kabel rendah, pos kamling, warung jendela, sangkar burung, polisi
 * tidur, dan nisan. Letaknya dari tools/map/sbymap/alleys.py.
 */

const CM = 0.01;
const IRON: Rgb = [64, 68, 70];
const STEEL: Rgb = [140, 145, 146];
const CEMENT: Rgb = [178, 174, 164];
const CREAM: Rgb = [232, 226, 208];
const WOOD: Rgb = [128, 84, 50];
const BAMBOO: Rgb = [180, 150, 96];
const RUST: Rgb = [142, 86, 58];
const GREENS: Rgb[] = [[142, 172, 92], [112, 152, 80], [170, 186, 98], [98, 140, 88], [176, 168, 84]];
const POTS: Rgb[] = [[168, 88, 56], [54, 54, 56], [224, 220, 208], [58, 114, 158], [196, 172, 58], [196, 62, 50], [96, 148, 96], [150, 146, 138]];
const PLASTICS: Rgb[] = [[204, 44, 40], [36, 92, 180], [36, 140, 84], [232, 228, 218], [222, 120, 40]];
const PAINTS: Rgb[] = [[44, 120, 82], [36, 104, 164], [150, 46, 40], [226, 222, 212], [92, 60, 40], [214, 150, 52]];
const SHEETS: Rgb[] = [[214, 212, 204], [176, 112, 82], [112, 152, 176], [120, 154, 124], [196, 192, 184]];
const TARPS: Rgb[] = [[52, 128, 96], [40, 96, 168], [206, 98, 42], [58, 112, 84]];
const WALLS: Rgb[] = [[232, 226, 210], [198, 216, 200], [222, 196, 168], [188, 208, 218], [232, 214, 158], [222, 184, 176], [150, 196, 190]];
const TILE_PAINTS: Rgb[] = [[150, 52, 46], [226, 224, 216], [74, 120, 158], [74, 130, 102], [120, 122, 124]];

const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const choose = <T,>(list: readonly T[], seed: number, salt: number): T => list[Math.floor(pick(seed, salt) * list.length) % list.length];

type Uv = [number, number, number, number];
/** Papan di lapisan `notice`, dibaca dari kiri atas. */
export function noticeUv(id: number): Uv {
  const [i, j] = [id % NOTICE_COLUMNS, Math.floor(id / NOTICE_COLUMNS) % NOTICE_ROWS];
  return [i / NOTICE_COLUMNS + 0.003, 1 - (j + 1) / NOTICE_ROWS + 0.003, (i + 1) / NOTICE_COLUMNS - 0.003, 1 - j / NOTICE_ROWS - 0.003];
}
const NOTICE = { dismount: 0, kamling: 1, stall: 2, prayer: 3 } as const;

/** Huruf besar di lapisan `glyph`; lebar relatif terhadap tinggi huruf. */
export const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,-'&/()";
const advance = (c: string) => (c === " " ? 0.34 : "I1.,-'()".includes(c) ? 0.38 : "MW".includes(c) ? 0.9 : 0.68);

/** Papan bercat dengan satu baris tulisan, menghadap `f` (atau membelakanginya bila `back`), berpusat di s = 0. */
export function addLettering(p: Stand, text: string, f: number, y: number, height: number, room: number, color: Rgb, back = false): void {
  const chars = [...text].filter((c) => c === " " || GLYPHS.includes(c));
  const total = chars.reduce((sum, c) => sum + advance(c), 0);
  if (!total) return;
  const h = Math.min(height, room / total);
  const way = back ? -1 : 1;
  let u = -total * h * 0.5;
  const blank = (GLYPH_GRID - 0.5) / GLYPH_GRID;
  const [wide, tall, out] = [(room / 2 + 0.1) * way, height * 0.72, 0.006 * way];
  p.sheet([[f - out, y - tall, wide], [f - out, y - tall, -wide], [f - out, y + tall, -wide], [f - out, y + tall, wide]], color, FACADE.glyph, [blank, 1 - blank, blank + 0.01, 1.01 - blank], false);
  for (const c of chars) {
    const w = advance(c) * h;
    const id = GLYPHS.indexOf(c);
    if (c !== " ") {
      const [cu, cv] = [((id % GLYPH_GRID) + 0.5) / GLYPH_GRID, 1 - (Math.floor(id / GLYPH_GRID) + 0.5) / GLYPH_GRID];
      const [hu, hv] = [(advance(c) / 2) * (0.74 / GLYPH_GRID), 0.5 * (0.86 / GLYPH_GRID)];
      p.sheet([[f, y - h * 0.58, -u * way], [f, y - h * 0.58, -(u + w) * way], [f, y + h * 0.58, -(u + w) * way], [f, y + h * 0.58, -u * way]], color, FACADE.glyph, [cu - hu, cv - hv, cu + hu, cv + hv], false);
    }
    u += w;
  }
}

/** Bidang tegak menghadap jalan (+f), dari s0 (kiri) ke s1 (kanan). */
function face(p: Stand, f: number, s0: number, s1: number, y0: number, y1: number, color: Rgb, layer: number, uv: Uv, back = false): void {
  p.sheet([[f, y0, s0], [f, y0, s1], [f, y1, s1], [f, y1, s0]], color, layer, uv, back);
}

/** Tanaman ringan: semak bersudut, bilah tegak, atau puring tinggi. */
function plant(p: Stand, f: number, s: number, y: number, size: number, seed: number): void {
  const green = choose(GREENS, seed, 4);
  const type = pick(seed, 5);
  if (type < 0.36) {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + pick(seed, 30);
      const [cf, cs] = [Math.cos(a), Math.sin(a)];
      const tall = size * (1.15 + pick(seed, 50 + i) * 0.8);
      const lean = tall * (0.1 + pick(seed, 40 + i) * 0.28);
      const w = 0.03 + size * 0.07;
      p.sheet([[f + cs * w, y, s - cf * w], [f - cs * w, y, s + cf * w], [f + cf * lean - cs * w * 0.2, y + tall, s + cs * lean + cf * w * 0.2], [f + cf * lean + cs * w * 0.2, y + tall, s + cs * lean - cf * w * 0.2]], green, FACADE.leaf, [0, 0, 0.12, 0.6]);
    }
    return;
  }
  const stem = type > 0.74 ? size * 0.8 : 0;
  if (stem) p.post(f, s, y, y + stem + 0.1, 0.018, WOOD, 3);
  bush(p, f, y + stem + size * 0.5, s, size * 0.62, green, seed);
}

/** Semak 30 segitiga, jauh lebih ringan daripada Stand.blob. */
function bush(p: Stand, f: number, y: number, s: number, r: number, color: Rgb, seed: number): void {
  const { mesh } = p;
  const base = mesh.vertexCount;
  const sides = 6;
  const rings = [[-0.62, 0.62], [0.12, 1], [0.74, 0.62]] as const;
  rings.forEach(([h, k], j) => {
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * 6.2832 + j * 0.5;
      const w = r * k * (0.8 + 0.4 * pick(seed + (i % sides) * 1.3, 60 + j));
      const [x, py, z] = p.at(f + Math.cos(a) * w, y + h * r, s + Math.sin(a) * w);
      const [cf, cs] = [Math.cos(a) * k, Math.sin(a) * k];
      mesh.vertex(x, py, z, p.fx * cf - p.fz * cs, h, p.fz * cf + p.fx * cs, (i / sides) * 3, j * 0.8, color, FACADE.leaf, 0.66 + j * 0.17);
    }
  });
  const [x, top, z] = p.at(f, y + r * 1.05, s);
  const tip = mesh.vertex(x, top, z, 0, 1, 0, 1.5, 2.2, color, FACADE.leaf);
  for (let j = 0; j < 2; j++) for (let i = 0; i < sides; i++) {
    const k = base + j * (sides + 1) + i;
    mesh.triangle(k, k + sides + 1, k + 1);
    mesh.triangle(k + 1, k + sides + 1, k + sides + 2);
  }
  for (let i = 0; i < sides; i++) mesh.triangle(base + 2 * (sides + 1) + i, tip, base + 2 * (sides + 1) + i + 1);
}

function potted(p: Stand, f: number, s: number, seed: number, big = 1): void {
  const r = (0.11 + pick(seed, 20) * 0.07) * big;
  const h = (0.18 + pick(seed, 24) * 0.2) * big;
  const color = choose(POTS, seed, 28);
  if (pick(seed, 29) < 0.24) p.box(f, h / 2, s, r, h / 2, r, color, FACADE.blank);
  else p.post(f, s, 0, h, r, color, 6);
  plant(p, f, s, h - 0.02, (0.24 + pick(seed, 34) ** 2 * 0.4) * big, seed * 1.7);
}

/** Lembar seng miring dari tembok ke luar, dilihat dari atas dan bawah. */
function awning(p: Stand, s0: number, s1: number, f0: number, y0: number, f1: number, y1: number, color: Rgb, layer: number): void {
  const wide = Math.abs(s0 - s1) / 2;
  const deep = Math.hypot(f1 - f0, y1 - y0) / 2;
  p.sheet([[f1, y1, s0], [f1, y1, s1], [f0, y0, s1], [f0, y0, s0]], color, layer, [0, 0, wide, deep], false);
  p.sheet([[f1, y1 - 0.03, s1], [f1, y1 - 0.03, s0], [f0, y0 - 0.03, s0], [f0, y0 - 0.03, s1]], [color[0] * 0.55, color[1] * 0.55, color[2] * 0.55], layer, [0, 0, wide, deep], false);
  p.sheet([[f1 + 0.004, y1 - 0.07, s0], [f1 + 0.004, y1 - 0.07, s1], [f1 + 0.004, y1 + 0.01, s1], [f1 + 0.004, y1 + 0.01, s0]], [color[0] * 0.7, color[1] * 0.7, color[2] * 0.7], FACADE.metal, undefined, false);
}

/** Pagar besi tegak; `gap` ruas pintu yang dibiarkan terbuka sedikit. */
function railing(p: Stand, f: number, s0: number, s1: number, y0: number, y1: number, color: Rgb, pitch = 0.13): void {
  const len = Math.abs(s1 - s0);
  if (len < 0.15) return;
  const mid = (s0 + s1) / 2;
  for (const y of [y0 + 0.05, y1 - 0.08]) p.box(f, y, mid, 0.014, 0.016, len / 2, color);
  const count = Math.max(1, Math.round(len / pitch));
  for (let i = 0; i <= count; i++) {
    const s = s0 + ((s1 - s0) * i) / count;
    // Dua bidang silang, cukup untuk jeruji setipis jari.
    p.sheet([[f, y0, s + 0.011], [f, y0, s - 0.011], [f, y1, s - 0.011], [f, y1, s + 0.011]], color);
    if (i % 2 === 0) p.sheet([[f - 0.011, y0, s], [f + 0.011, y0, s], [f + 0.011, y1, s], [f - 0.011, y1, s]], color);
  }
}

function cage(p: Stand, f: number, y: number, s: number, seed: number): void {
  const r = 0.17;
  p.post(f, s, y, y + 0.03, r, choose(PAINTS, seed, 70), 8);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.2832;
    const [cf, cs] = [Math.cos(a) * r, Math.sin(a) * r];
    p.sheet([[f + cf, y, s + cs - 0.006], [f + cf, y, s + cs + 0.006], [f + cf, y + 0.3, s + cs + 0.006], [f + cf, y + 0.3, s + cs - 0.006]], BAMBOO);
    p.sheet([[f + cf, y + 0.3, s + cs - 0.006], [f + cf, y + 0.3, s + cs + 0.006], [f, y + 0.46, s + 0.004], [f, y + 0.46, s - 0.004]], BAMBOO);
  }
  p.post(f, s, y + 0.44, y + 0.6, 0.007, IRON, 3);
  p.box(f, y + 0.14, s, 0.025, 0.03, 0.05, [92, 72, 50]);
}

function chair(p: Stand, f: number, s: number, color: Rgb, back: 1 | -1 = -1): void {
  p.box(f, 0.42, s, 0.21, 0.018, 0.21, color);
  for (const [df, ds] of [[-0.18, -0.18], [0.18, -0.18], [0.18, 0.18], [-0.18, 0.18]]) p.box(f + df, 0.21, s + ds, 0.018, 0.21, 0.018, color);
  p.box(f + 0.2 * back, 0.74, s, 0.015, 0.12, 0.2, color);
  for (const ds of [-0.18, 0.18]) {
    p.box(f + 0.2 * back, 0.58, s + ds, 0.015, 0.16, 0.018, color);
    p.box(f, 0.63, s + ds, 0.2, 0.015, 0.02, color);
  }
}

/** Teras: lantai tegel, atap, tiang, pagar rendah, dan isinya. `s` dari len/2 (kiri) ke -len/2. */
function porch(p: Stand, len: number, deep: number, door: number, character: number, seed: number, block: Block): void {
  const [left, right] = [len / 2, -len / 2];
  const paint = choose(PAINTS, seed, 1);
  const tile = choose(TILE_PAINTS, seed, 2);
  const gate = Math.min(character === CHARACTER.estate ? 2.3 : 1.05, len * 0.45);
  const mid = Math.max(right + gate / 2 + 0.12, Math.min(left - gate / 2 - 0.12, left - door * len));
  const front = deep - 0.09;
  // Lantai teras lebih tinggi sejengkal daripada gang.
  p.box(deep / 2, 0.05, 0, deep / 2, 0.05, len / 2, choose(TILE_PAINTS, seed, 3), FACADE.tiles);
  p.sheet([[deep, 0.101, left], [deep, 0.101, right], [0, 0.101, right], [0, 0.101, left]], pick(seed, 4) < 0.5 ? [214, 206, 190] : [176, 120, 96], FACADE.tiles, [0, 0, len * 0.7, deep * 0.7], false);
  const [sheet, tiled] = [choose(SHEETS, seed, 5), character === CHARACTER.old && pick(seed, 6) < 0.6];
  const legs = len > 5.2 ? [left - 0.1, mid + gate / 2 + 0.06, mid - gate / 2 - 0.06, right + 0.1] : [left - 0.1, right + 0.1];
  if (character === CHARACTER.estate) {
    p.box(deep / 2 + 0.1, 2.86, 0, deep / 2 + 0.12, 0.11, len / 2, CREAM, FACADE.blank);
    p.box(deep + 0.2, 2.98, 0, 0.05, 0.17, len / 2 + 0.02, paint, FACADE.blank);
    for (const s of [left - 0.16, right + 0.16]) p.box(front, 1.4, s, 0.13, 1.36, 0.13, CREAM, FACADE.blank);
  } else {
    const [y0, y1] = [2.92, 2.46];
    awning(p, left + 0.12, right - 0.12, 0.02, y0, deep + 0.32, y1, tiled ? [176, 96, 68] : sheet, tiled ? FACADE.roofTile : FACADE.corrugated);
    p.box(front, y1 + 0.05, 0, 0.035, 0.05, len / 2, tiled ? WOOD : IRON);
    for (const s of legs) {
      if (character === CHARACTER.old) {
        p.box(front, 1.28, s, 0.05, 1.24, 0.05, paint, FACADE.blank);
        p.box(front, 0.3, s, 0.09, 0.3, 0.09, CREAM, FACADE.blank);
      } else p.box(front, 1.28, s, 0.026, 1.24, 0.026, paint);
    }
    // Kerai bambu atau terpal digulung turun di sebagian teras.
    if (pick(seed, 7) < 0.26) {
      const [a, b] = pick(seed, 8) < 0.5 ? [left - 0.12, mid + gate / 2 + 0.1] : [mid - gate / 2 - 0.1, right + 0.12];
      if (Math.abs(a - b) > 0.7) face(p, front + 0.06, Math.max(a, b), Math.min(a, b), 1.25 + pick(seed, 9) * 0.5, y1, pick(seed, 10) < 0.5 ? [186, 158, 104] : choose(TARPS, seed, 11), FACADE.plank, [0, 0, 0.4, 2], true);
    }
  }
  // Pagar depan: tembok pendek berkeramik dengan teralis, besi penuh, atau langkan kayu.
  const style = pick(seed, 12);
  const top = character === CHARACTER.old ? 0.95 : character === CHARACTER.estate ? 1.75 : style < 0.45 ? 1.55 : 1.05;
  const steel: Rgb = character === CHARACTER.estate ? (style < 0.6 ? [232, 232, 228] : [48, 50, 52]) : character === CHARACTER.old ? paint : choose(PAINTS, seed, 13);
  const sill = character === CHARACTER.old ? (style < 0.5 ? 0.12 : 0.55) : style < 0.7 ? 0.5 : 0.12;
  for (const [a, b] of [[left, mid + gate / 2], [mid - gate / 2, right]] as const) {
    if (a - b < 0.25) continue;
    const c = (a + b) / 2;
    if (sill > 0.2) {
      p.box(front, sill / 2, c, 0.06, sill / 2, (a - b) / 2, style < 0.4 ? tile : CREAM, style < 0.4 ? FACADE.tiles : FACADE.blank);
      p.box(front, sill + 0.02, c, 0.085, 0.022, (a - b) / 2 + 0.02, tile, FACADE.blank);
    }
    p.mesh.detail(() => railing(p, front, a - 0.03, b + 0.03, sill + 0.03, top, steel, character === CHARACTER.old ? 0.18 : 0.15));
    block(front, a, b, top);
  }
  p.mesh.detail(() => porchThings(p, len, deep, mid, gate, front, top, steel, character, seed));
}

/** Pintu pagar, kursi, pot, dan sangkar: baru terlihat dari dekat. */
function porchThings(p: Stand, len: number, deep: number, mid: number, gate: number, front: number, top: number, steel: Rgb, character: number, seed: number): void {
  const [left, right] = [len / 2, -len / 2];
  // Daun pintu pagar terlipat ke samping.
  const ajar = pick(seed, 14);
  if (ajar < 0.7) railing(p, front + 0.035, mid + gate / 2, mid + gate / 2 - gate * (ajar < 0.4 ? 0.34 : 0.96), 0.14, top, steel, 0.09);
  // Isi teras.
  if (deep > 1.35 && len > 2.6) {
    const s = mid > 0 ? right + 0.62 : left - 0.62;
    if (pick(seed, 15) < 0.55) {
      const color = choose(PLASTICS, seed, 16);
      chair(p, 0.36, s, color);
      if (len > 4.4) chair(p, 0.36, s + (mid > 0 ? 0.62 : -0.62), color);
    }
  }
  const pots = Math.floor(pick(seed, 17) * 4);
  for (let i = 0; i < pots; i++) {
    const s = mid > 0 ? right + 0.3 + i * 0.42 : left - 0.3 - i * 0.42;
    if (Math.abs(s - mid) > gate / 2 + 0.2 && Math.abs(s) < len / 2 - 0.15) potted(p, deep - 0.36, s, seed * 3 + i);
  }
  if (character !== CHARACTER.estate && pick(seed, 18) < 0.34) cage(p, deep * 0.55, 1.84, mid > 0 ? right + 0.5 : left - 0.5, seed);
}

function canopy(p: Stand, len: number, out: number, seed: number): void {
  const color = choose(SHEETS, seed, 21);
  const cloth = pick(seed, 22) < 0.24;
  // Landai: lembar yang curam terlihat tepat dari sisinya di mata pejalan kaki, lalu hilang.
  const [y0, y1] = [2.78, 2.7 - out * 0.1];
  awning(p, len / 2, -len / 2, 0.01, y0, out, y1, cloth ? choose(TARPS, seed, 23) : color, cloth ? FACADE.metal : FACADE.corrugated);
  const count = Math.max(2, Math.round(len / 2.2));
  for (let i = 0; i < count; i++) {
    const s = len / 2 - 0.12 - (i / (count - 1)) * (len - 0.24);
    p.sheet([[0.01, 2.25, s], [out - 0.05, y1 - 0.06, s], [out - 0.05, y1 - 0.03, s], [0.01, 2.29, s]], IRON);
  }
}

function drain(p: Stand, len: number, seed: number): void {
  const half = 0.24;
  const paint: Rgb = seed < 0.34 ? [236, 236, 230] : seed < 0.5 ? [226, 178, 48] : seed < 0.64 ? [64, 150, 142] : seed < 0.76 ? [190, 70, 58] : [168, 164, 154];
  const u = pick(seed, 1);
  p.sheet([[half, 0.012, len / 2], [half, 0.012, -len / 2], [-half, 0.012, -len / 2], [-half, 0.012, len / 2]], paint, FACADE.drain, [u, 0, u + len / 1.6, 1], false);
}

/** Tembok penutup celah: bercat, berlumut, bermural, atau dari papan dan seng. */
function screen(p: Stand, len: number, seed: number): void {
  const height = 2 + pick(seed, 31) * 0.5;
  const paint = choose(WALLS, seed, 32);
  const type = pick(seed, 33);
  const sides = (color: Rgb, layer: number, uv: Uv) => {
    face(p, 0.07, len / 2, -len / 2, 0, height, color, layer, uv);
    p.sheet([[-0.07, 0, -len / 2], [-0.07, 0, len / 2], [-0.07, height, len / 2], [-0.07, height, -len / 2]], color, layer, uv, false);
    for (const s of [1, -1]) p.sheet([[0.07 * s, 0, (len / 2) * s], [-0.07 * s, 0, (len / 2) * s], [-0.07 * s, height, (len / 2) * s], [0.07 * s, height, (len / 2) * s]], color, layer, [0, 0, 0.04, uv[3]], false);
  };
  if (type < 0.2) {
    sides(choose([[206, 188, 156], [164, 142, 112], [150, 170, 160]] as Rgb[], seed, 34), FACADE.plank, [0, 0, len / 1.6, 1]);
    p.box(0, height + 0.02, 0, 0.1, 0.03, len / 2 + 0.02, RUST, FACADE.corrugated);
    return;
  }
  if (type < 0.36) sides(WHITE, FACADE.brick, [0, 0, len / 2, height / 2]);
  else sides(paint, FACADE.blank, [0, 0, len / 4, height / 4]);
  p.box(0, height + 0.04, 0, 0.12, 0.045, len / 2 + 0.02, CREAM, FACADE.blank);
  if (type > 0.62 && len > 1.9) {
    const id = Math.floor(pick(seed, 35) * MURAL_LAYERS * MURALS_PER_LAYER);
    const v0 = 1 - ((id % MURALS_PER_LAYER) + 1) / MURALS_PER_LAYER;
    const wide = Math.min(1, len / 4);
    const u0 = pick(seed, 36) * (1 - wide);
    face(p, 0.078, len / 2 - 0.05, -len / 2 + 0.05, 0.12, height - 0.06, WHITE, FACADE.mural + Math.floor(id / MURALS_PER_LAYER), [u0, v0 + 0.004, u0 + wide, v0 + 1 / MURALS_PER_LAYER - 0.004]);
  } else if (type > 0.36) {
    face(p, 0.08, len / 2, -len / 2, 0, 0.55, choose(TILE_PAINTS, seed, 37), FACADE.blank, [0, 0, len / 4, 0.14]);
    if (len > 2.6 && pick(seed, 38) < 0.5) face(p, 0.085, 0.45, -0.45, 1.2, 1.65, WHITE, FACADE.notice, noticeUv(4 + Math.floor(pick(seed, 39) * 4)));
  }
}

const PAVERS: Rgb[] = [[206, 116, 96], [74, 158, 150], [196, 90, 74], [96, 148, 178], [118, 158, 104], [212, 168, 92]];

/** Paving bercat; ujungnya dimiringkan supaya ruas berikutnya menyambung di tikungan. */
function paintedPaving(mesh: MeshBuilder, tone: number, ax: number, az: number, tx: number, tz: number, len: number, [halfCm, skew0, skew1, startCm]: readonly number[]): void {
  const half = halfCm * CM;
  const start = startCm * CM;
  const color = PAVERS[Math.floor(tone * PAVERS.length) % PAVERS.length];
  mesh.seed = tone;
  const y = RAISED_Y + 0.014;
  // Tepi +w digeser mundur atau maju menurut setengah sudut belokannya.
  const [k0, k1] = [half * Math.tan((skew0 * Math.PI) / 180), half * Math.tan((skew1 * Math.PI) / 180)];
  const corners = [[-1, -k0], [-1, len + k1], [1, len - k1], [1, k0]].map(([w, u]) =>
    mesh.vertex(ax + tx * u - tz * half * w, y, az + tz * u + tx * half * w, 0, 1, 0, (start + u) / 2, (half * w) / 2 + 0.5, color, FACADE.paver));
  // Dilihat dari atas, urutannya harus berlawanan jarum jam.
  mesh.triangle(corners[0], corners[2], corners[1]);
  mesh.triangle(corners[0], corners[3], corners[2]);
}

type Block = (f: number, s0: number, s1: number, height: number) => void;

/** Ruas milik gang. Sisi (-tz, tx) garisnya menghadap jalan. Mengembalikan false bila jenisnya pagar biasa. */
export function addAlleyStrip(mesh: MeshBuilder, kind: number, tone: number, ax: number, az: number, bx: number, bz: number, extra: readonly number[], wall: (ax: number, az: number, bx: number, bz: number, height: number) => void): boolean {
  if (kind < FENCE.drain) return false;
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.2) return true;
  if (kind === FENCE.cable) {
    const [y0, y1] = [RAISED_Y + extra[0] * CM, RAISED_Y + extra[1] * CM];
    if (y0 !== y1) return addCable(mesh, [ax, y0, az], [bx, y1, bz], 0.011, 0.14 + len * 0.035, 5), true;
    // Antar tiang: seikat kabel yang tidak pernah sama kendurnya.
    const [nx, nz] = [-(bz - az) / len, (bx - ax) / len];
    for (const [o, dy, r, sag] of [[0, 0, 0.026, 0.42], [0.06, -0.12, 0.014, 0.62], [-0.05, -0.2, 0.012, 0.5 + pick(tone, 1) * 0.6]]) addCable(mesh, [ax + nx * o, y0 + dy, az + nz * o], [bx + nx * o, y1 + dy, bz + nz * o], r, sag * (len / 27), 6);
    return true;
  }
  const [tx, tz] = [(bx - ax) / len, (bz - az) / len];
  if (kind === FENCE.paint) return paintedPaving(mesh, tone, ax, az, tx, tz, len, extra), true;
  const p = new Stand(mesh, (ax + bx) / 2, (az + bz) / 2, Math.atan2(tx, -tz));
  const seed = tone * 53 + Math.abs(ax * 0.31 + az * 0.17);
  mesh.seed = pick(seed, 99);
  const block: Block = (f, s0, s1, height) => {
    const [[x0, , z0], [x1, , z1]] = [p.at(f, 0, s0), p.at(f, 0, s1)];
    wall(x0, z0, x1, z1, height);
  };
  if (kind === FENCE.drain) drain(p, len, tone);
  else if (kind === FENCE.porch) porch(p, len, extra[0] * CM, extra[1] * CM, extra[2] ?? CHARACTER.dense, seed, block);
  else if (kind === FENCE.canopy) canopy(p, len, extra[0] * CM, seed);
  else if (kind === FENCE.screen) {
    screen(p, len, seed);
    wall(ax, az, bx, bz, 2.2);
  } else if (kind === FENCE.plants) {
    const count = Math.max(2, Math.round(len / 0.5));
    for (let i = 0; i < count; i++) potted(p, (pick(seed, 40 + i) - 0.5) * 0.14, len / 2 - ((i + 0.5) / count) * len, seed + i * 2.3, pick(seed, 55 + i) < 0.16 ? 1.35 : 1);
    block(0, len / 2, -len / 2, 0.5);
  }
  return true;
}

function alleyPole(p: Stand, seed: number): void {
  const slim = pick(seed, 1) < 0.55;
  p.post(0, 0, 0, 6.3, slim ? 0.055 : 0.1, slim ? [150, 154, 150] : CEMENT, 7);
  p.post(0, 0, 0, 1.1, slim ? 0.062 : 0.107, choose([[190, 44, 40], [44, 118, 82], [226, 180, 56]] as Rgb[], seed, 2), 7);
  p.box(0, 5.72, 0, 0.09, 0.05, 0.09, IRON);
  if (pick(seed, 3) < 0.7) {
    // Lampu gang bertopi seng.
    p.box(0.36, 4.62, 0, 0.36, 0.016, 0.016, IRON);
    p.box(0.7, 4.6, 0, 0.13, 0.02, 0.13, [96, 128, 112]);
    p.box(0.7, 4.53, 0, 0.05, 0.05, 0.05, [255, 248, 226], FACADE.roofFlat + LIT);
  }
  if (pick(seed, 4) < 0.45) p.box(0.1, 2.3, 0, 0.09, 0.24, 0.16, [176, 180, 178]);
}

/** Pos kamling: lantai panggung, tiang, atap limasan, kentongan, dan bangku. */
function kamling(p: Stand, seed: number): void {
  const paint = choose([[44, 120, 82], [36, 104, 164], [190, 44, 40]] as Rgb[], seed, 1);
  const [hf, hs] = [0.92, 1.2];
  p.box(0, 0.2, 0, hf, 0.2, hs, choose(TILE_PAINTS, seed, 2), FACADE.tiles);
  p.sheet([[hf, 0.405, hs], [hf, 0.405, -hs], [-hf, 0.405, -hs], [-hf, 0.405, hs]], [222, 216, 202], FACADE.tiles, [0, 0, 2, 1.6], false);
  for (const f of [-hf + 0.07, hf - 0.07]) for (const s of [-hs + 0.07, hs - 0.07]) p.box(f, 1.4, s, 0.05, 1.05, 0.05, paint, FACADE.blank);
  // Dinding setengah badan di tiga sisi.
  p.box(-hf + 0.07, 0.8, 0, 0.04, 0.42, hs - 0.1, CREAM, FACADE.blank);
  for (const s of [-1, 1]) p.box(-0.2, 0.8, (hs - 0.07) * s, hf - 0.35, 0.42, 0.04, CREAM, FACADE.blank);
  p.box(-hf + 0.07, 1.24, 0, 0.06, 0.03, hs - 0.06, paint, FACADE.blank);
  const [eave, top, of, os] = [2.4, 3.1, hf + 0.3, hs + 0.3];
  const roof: Rgb = [176, 92, 64];
  p.sheet([[of, eave, os], [of, eave, -os], [0, top, -0.35], [0, top, 0.35]], roof, FACADE.roofTile, [0, 0, 1.5, 0.7]);
  p.sheet([[-of, eave, -os], [-of, eave, os], [0, top, 0.35], [0, top, -0.35]], roof, FACADE.roofTile, [0, 0, 1.5, 0.7]);
  p.sheet([[-of, eave, os], [of, eave, os], [0, top, 0.35], [0, top, 0.35]], roof, FACADE.roofTile, [0, 0, 1.2, 0.7]);
  p.sheet([[of, eave, -os], [-of, eave, -os], [0, top, -0.35], [0, top, -0.35]], roof, FACADE.roofTile, [0, 0, 1.2, 0.7]);
  p.box(hf - 0.02, 2.24, 0, 0.03, 0.16, 0.72, paint, FACADE.blank);
  face(p, hf + 0.015, 0.68, -0.68, 2.1, 2.38, WHITE, FACADE.notice, noticeUv(NOTICE.kamling));
  // Kentongan kayu tergantung dan lampu di langit-langit.
  p.post(hf - 0.2, hs - 0.32, 1.35, 1.95, 0.075, [150, 98, 54], 7);
  p.box(0, 2.28, 0, 0.05, 0.05, 0.05, [255, 248, 226], FACADE.roofFlat + LIT);
  p.box(-hf + 0.36, 0.7, 0.1, 0.18, 0.025, 0.8, WOOD);
}

/** Warung jendela: rak jajan di depan tembok rumah, renceng saset, dan papan nama. */
function stall(p: Stand, seed: number): void {
  const paint = choose(PAINTS, seed, 1);
  p.box(-0.02, 0.44, 0, 0.26, 0.44, 0.86, choose(TILE_PAINTS, seed, 2), pick(seed, 3) < 0.5 ? FACADE.tiles : FACADE.plank);
  p.box(0.02, 0.9, 0, 0.32, 0.025, 0.9, WOOD);
  face(p, -0.29, 0.84, -0.84, 0.92, 2.02, WHITE, FACADE.warung + LIT, [0.11, 0.17, 0.62, 0.42]);
  for (const s of [-0.86, 0.86]) p.box(-0.14, 1.5, s, 0.14, 0.58, 0.025, paint);
  // Toples kerupuk dan permen.
  for (let i = 0; i < 4; i++) p.post(0.14, -0.62 + i * 0.36, 0.92, 1.12 + pick(seed, 10 + i) * 0.1, 0.085, choose([[214, 150, 60], [196, 52, 44], [222, 214, 190], [96, 150, 96]] as Rgb[], seed, 20 + i), 7);
  // Renceng saset tergantung di depan.
  for (let i = 0; i < 9; i++) {
    const s = -0.72 + i * 0.18;
    const drop = 0.4 + pick(seed, 30 + i) * 0.35;
    face(p, 0.2, s + 0.045, s - 0.045, 2.0 - drop, 2.0, choose(PLASTICS, seed, 40 + i), FACADE.metal, [0, 0, 0.1, 0.3], true);
  }
  awning(p, 0.98, -0.98, -0.3, 2.34, 0.5, 2.06, choose(TARPS, seed, 4), FACADE.metal);
  face(p, 0.44, 0.62, -0.62, 2.12, 2.43, WHITE, FACADE.notice + LIT, noticeUv(NOTICE.stall));
}

/** Polisi tidur melintang gang dan papan tanda di tepinya. `f` ke arah gang. */
function hump(p: Stand, half: number): void {
  const wide = half * 2;
  const bands = Math.max(3, Math.round(wide / 0.34));
  const road = -0.115;
  for (let i = 0; i < bands; i++) {
    const [f0, f1] = [0.2 + (i / bands) * wide, 0.2 + ((i + 1) / bands) * wide];
    const color: Rgb = i % 2 ? [58, 58, 60] : [226, 184, 52];
    const y = RAISED_Y + road;
    const ring: [number, number][] = [[0.2, y], [0.08, y + 0.055], [-0.08, y + 0.055], [-0.2, y]];
    for (let k = 0; k < 3; k++) p.sheet([[f1, ring[k][1], ring[k][0]], [f1, ring[k + 1][1], ring[k + 1][0]], [f0, ring[k + 1][1], ring[k + 1][0]], [f0, ring[k][1], ring[k][0]]], color, FACADE.blank, [0, 0, 0.1, 0.1], false);
  }
  p.post(0, 0, 0, 2.15, 0.022, STEEL, 5);
  // Papan menghadap dua arah gang.
  for (const s of [1, -1]) p.sheet([[0.36 * s, 1.72, 0.03 * s], [-0.36 * s, 1.72, 0.03 * s], [-0.36 * s, 2.08, 0.03 * s], [0.36 * s, 2.08, 0.03 * s]], WHITE, FACADE.notice, noticeUv(NOTICE.dismount), false);
}

/** Muka musala: fasia hijau, kubah kecil, papan nama, dan pengeras suara. */
function prayer(p: Stand, half: number, seed: number): void {
  const green: Rgb = [22, 122, 86];
  const wide = Math.max(1.2, half);
  p.box(0, 2.84, 0, 0.1, 0.24, wide, CREAM, FACADE.blank);
  p.box(0, 3.11, 0, 0.14, 0.04, wide + 0.04, green, FACADE.blank);
  for (const s of [-wide + 0.12, wide - 0.12]) {
    p.box(0, 1.35, s, 0.1, 1.3, 0.12, green, FACADE.tiles);
    p.post(0, s, 3.14, 3.5, 0.06, CREAM, 6);
  }
  face(p, 0.112, 0.9, -0.9, 2.62, 3.07, WHITE, FACADE.notice + LIT, noticeUv(NOTICE.prayer));
  // Kubah.
  const rows: [number, number][] = [[0.46, 0], [0.5, 0.18], [0.38, 0.42], [0.16, 0.6], [0.02, 0.74]];
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < 9; i++) {
    const [[r0, y0], [r1, y1]] = [rows[j], rows[j + 1]];
    const at = (a: number, r: number, y: number): [number, number, number] => [Math.sin((a / 9) * 6.2832) * r, 3.16 + y, Math.cos((a / 9) * 6.2832) * r];
    p.sheet([at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1)], green, FACADE.metal, undefined, false);
  }
  p.post(0, 0, 3.88, 4.16, 0.015, [226, 196, 92], 4);
  const s = pick(seed, 1) < 0.5 ? wide - 0.12 : -wide + 0.12;
  p.box(0.12, 3.6, s, 0.14, 0.09, 0.12, [206, 208, 206]);
}

/** Balok yang berdiri di atas sesuatu: empat sisi dan atasnya saja, karena alasnya tidak pernah terlihat. */
function stand(p: Stand, f: number, y: number, s: number, hf: number, hy: number, hs: number, color: Rgb, layer: number = FACADE.metal): void {
  const [y0, y1] = [y - hy, y + hy];
  const uv: Uv = [0, 0, Math.max(hf, hs) / 2, hy / 2];
  for (const k of [1, -1]) {
    p.sheet([[f + hf * k, y0, s + hs * k], [f + hf * k, y0, s - hs * k], [f + hf * k, y1, s - hs * k], [f + hf * k, y1, s + hs * k]], color, layer, uv, false);
    p.sheet([[f - hf * k, y0, s + hs * k], [f + hf * k, y0, s + hs * k], [f + hf * k, y1, s + hs * k], [f - hf * k, y1, s + hs * k]], color, layer, uv, false);
  }
  p.sheet([[f + hf, y1, s + hs], [f + hf, y1, s - hs], [f - hf, y1, s - hs], [f - hf, y1, s + hs]], color, layer, [0, 0, hs / 2, hf / 2], false);
}

/** Petak nisan. `colonial` memakai makam plester bergaya Belanda seperti di Peneleh. */
function graves(p: Stand, seed: number, colonial: boolean): void {
  const STONES: Rgb[] = [[204, 200, 186], [178, 174, 162], [150, 148, 138], [216, 212, 200]];
  for (let i = 0; i < 6; i++) {
    const [f, s] = [((i % 3) - 1) * 1.95 + (pick(seed, i) - 0.5) * 0.3, (i < 3 ? -1 : 1) * 1.28 + (pick(seed, 10 + i) - 0.5) * 0.24];
    if (pick(seed, 20 + i) < 0.12) continue;
    const stone = choose(STONES, seed, 30 + i);
    const type = pick(seed, 40 + i);
    if (!colonial) {
      const tiled = type < 0.4;
      stand(p, f, 0.14, s, 0.42, 0.14, 0.92, tiled ? choose(TILE_PAINTS, seed, 50 + i) : stone, tiled ? FACADE.tiles : FACADE.blank);
      p.sheet([[f + 0.28, 0.29, s + 0.76], [f + 0.28, 0.29, s - 0.76], [f - 0.28, 0.29, s - 0.76], [f - 0.28, 0.29, s + 0.76]], type < 0.7 ? [120, 134, 84] : [150, 130, 104], type < 0.7 ? FACADE.leaf : FACADE.blank, [0, 0, 0.5, 1.4], false);
      for (const e of [-1, 1]) stand(p, f, 0.52, s + 0.8 * e, 0.15, 0.26, 0.04, tiled ? [232, 230, 224] : stone, FACADE.blank);
      continue;
    }
    stand(p, f, 0.12, s, 0.78, 0.12, 1.08, stone, FACADE.blank);
    if (type < 0.34) {
      // Peti plester dengan tutup miring.
      stand(p, f, 0.52, s, 0.52, 0.3, 0.86, stone, FACADE.blank);
      for (const k of [1, -1]) p.sheet([[f + 0.6 * k, 0.82, s + 0.96 * k], [f + 0.6 * k, 0.82, s - 0.96 * k], [f, 1.12, s - 0.96 * k], [f, 1.12, s + 0.96 * k]], stone, FACADE.blank, [0, 0, 0.5, 0.2], false);
      for (const k of [1, -1]) p.sheet([[f - 0.6 * k, 0.82, s + 0.96 * k], [f + 0.6 * k, 0.82, s + 0.96 * k], [f, 1.12, s + 0.96 * k], [f, 1.12, s + 0.96 * k]], stone, FACADE.blank, [0, 0, 0.3, 0.1], false);
    } else if (type < 0.52) {
      // Tugu bertingkat.
      stand(p, f, 0.5, s - 0.5, 0.36, 0.28, 0.36, stone, FACADE.blank);
      stand(p, f, 1.3, s - 0.5, 0.2, 0.56, 0.2, stone, FACADE.blank);
      stand(p, f, 1.9, s - 0.5, 0.26, 0.05, 0.26, stone, FACADE.blank);
      p.post(f, s - 0.5, 1.94, 2.3, 0.12, stone, 7);
    } else if (type < 0.66) {
      // Salib batu di atas lempeng.
      stand(p, f, 0.3, s, 0.56, 0.06, 0.9, stone, FACADE.blank);
      stand(p, f, 0.95, s - 0.72, 0.07, 0.62, 0.07, stone, FACADE.blank);
      stand(p, f, 1.2, s - 0.72, 0.28, 0.07, 0.065, stone, FACADE.blank);
    } else if (type < 0.76) {
      // Cungkup besi berkarat.
      for (const [df, ds] of [[-0.62, -0.92], [0.62, -0.92], [0.62, 0.92], [-0.62, 0.92]]) stand(p, f + df, 1.2, s + ds, 0.03, 0.98, 0.03, RUST);
      stand(p, f, 0.42, s, 0.46, 0.18, 0.8, stone, FACADE.blank);
      awning(p, s + 1.05, s - 1.05, f, 2.62, f + 0.78, 2.2, [170, 112, 84], FACADE.corrugated);
      p.sheet([[f - 0.78, 2.2, s - 1.05], [f - 0.78, 2.2, s + 1.05], [f, 2.62, s + 1.05], [f, 2.62, s - 1.05]], [170, 112, 84], FACADE.corrugated, [0, 0, 1, 0.4]);
    } else {
      stand(p, f, 0.32, s, 0.56, 0.08, 0.92, stone, FACADE.blank);
      stand(p, f, 0.8, s - 0.84, 0.44, 0.48, 0.07, stone, FACADE.blank);
      stand(p, f, 1.32, s - 0.84, 0.26, 0.08, 0.06, stone, FACADE.blank);
    }
  }
  if (pick(seed, 60) < 0.4) for (let i = 0; i < 3; i++) bush(p, (pick(seed, 61 + i) - 0.5) * 5, 0.16, (pick(seed, 64 + i) - 0.5) * 3.6, 0.3, choose(GREENS, seed, 67 + i), seed + i);
}

/** Perabot gang. Mengembalikan false bila jenisnya bukan milik berkas ini. */
export function addAlleyItem(p: Stand, kind: number, seed: number, half: number, shops: number[], solid: (r: number, h: number, f?: number, s?: number) => void, post: (f: number, s: number, toward: 1 | -1, seat: boolean, idle?: number) => void, loose: Loosen): boolean {
  switch (kind) {
    case FURNITURE.alleyPole: {
      alleyPole(p, seed);
      solid(0.08, 5);
      if (pick(seed, 3) < 0.7) {
        const [x, , z] = p.at(0, 0, 0);
        shops.push(x, z, p.fx, p.fz, 3.4, 0);
      }
      return true;
    }
    case FURNITURE.kamling: {
      kamling(p, seed);
      for (const f of [-0.45, 0.45]) for (const s of [-0.75, 0, 0.75]) solid(0.46, 2.4, f, s);
      const [x, , z] = p.at(0.4, 0, 0);
      shops.push(x, z, p.fx, p.fz, 2, 0);
      return true;
    }
    case FURNITURE.stall: {
      stall(p, seed);
      for (const s of [-0.6, 0, 0.6]) solid(0.3, 1.6, 0, s);
      const [x, , z] = p.at(0.1, 0, 0);
      shops.push(x, z, p.fx, p.fz, 1.8, 0);
      return true;
    }
    case FURNITURE.chairs: {
      const color = choose(PLASTICS, seed, 1);
      for (const s of [-0.5, 0.5]) loose(LOOSE.stool, 0, s, 0.21, 0.21, () => chair(p, 0, s, color));
      p.box(-0.06, 0.24, 0, 0.14, 0.24, 0.16, WOOD, FACADE.plank);
      solid(0.15, 0.5, -0.06);
      p.post(-0.06, 0.05, 0.48, 0.58, 0.035, [232, 230, 222], 6);
      p.post(-0.04, -0.07, 0.48, 0.72, 0.045, [70, 110, 156], 6);
      if (pick(seed, 72) < 0.3) post(0, 0.5, 1, true, 1);
      return true;
    }
    case FURNITURE.cage:
      p.post(-0.05, 0, 0, 2.5, 0.02, choose(PAINTS, seed, 2), 5);
      p.box(0.06, 2.48, 0, 0.13, 0.012, 0.012, IRON);
      cage(p, 0.14, 1.88, 0, seed);
      solid(0.05, 2.4);
      return true;
    case FURNITURE.hump:
      hump(p, half);
      solid(0.05, 2.1);
      return true;
    case FURNITURE.graves:
      graves(p, seed, half > 0);
      for (const f of [-1.95, 0, 1.95]) for (const s of [-1.28, 1.28]) solid(0.6, 0.9, f, s);
      return true;
    case FURNITURE.prayer: {
      prayer(p, half, seed);
      const [x, , z] = p.at(0.1, 0, 0);
      shops.push(x, z, p.fx, p.fz, half * 2, 2);
      solid(0.1, 2.6, 0, half - 0.12);
      solid(0.1, 2.6, 0, 0.12 - half);
      return true;
    }
    case FURNITURE.drums:
      for (let i = 0; i < 2; i++) {
        const s = (i - 0.5) * 0.52;
        const kinds: Rgb[] = [[36, 84, 158], [40, 96, 170], [66, 66, 68], [196, 92, 40]];
        p.post(0, s, 0, 0.78 + pick(seed, i) * 0.12, 0.22, choose(kinds, seed, 4 + i), 9);
        if (pick(seed, 8 + i) < 0.4) p.post(0, s, 0.88, 0.93, 0.225, [150, 118, 80], 9);
      }
      p.post(0.12, 0.62, 0, 0.27, 0.13, choose(PLASTICS, seed, 6), 8);
      // Sapu lidi bersandar di tembok.
      p.sheet([[0.02, 0, -0.52], [0.02, 0, -0.62], [-0.16, 1.25, -0.56], [-0.16, 1.25, -0.54]], BAMBOO);
      for (const s of [-0.26, 0.26]) solid(0.22, 0.9, 0, s);
      return true;
  }
  return false;
}
