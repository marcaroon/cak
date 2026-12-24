import type { BuildingData } from "../geo/mapTypes";
import { FACADE, LIT } from "./layers";
import { WHITE, type MeshBuilder, type Rgb } from "./meshBuilder";

/**
 * Rumah di gang kampung: tembok bercat, keramik di kaki tembok, kusen berwarna,
 * jendela krepyak atau bertralis, meteran listrik, dan lantai dua tambahan.
 * Datanya dari `b.a`, yang diisi tools/map/sbymap/alleys.py.
 */

const CM = 0.01;
/** Watak kampung, sama dengan OLD, DENSE, ESTATE di alleys.py. */
export const CHARACTER = { old: 0, dense: 1, estate: 2 } as const;

const PAINTS: Rgb[][] = [
  [[238, 234, 222], [226, 222, 206], [206, 222, 206], [198, 214, 222], [232, 218, 184], [216, 226, 214], [236, 226, 204]],
  [[128, 196, 188], [236, 176, 170], [186, 208, 128], [242, 214, 118], [236, 170, 104], [142, 186, 220], [196, 176, 214], [238, 232, 214], [226, 222, 212], [160, 204, 160]],
  [[242, 240, 234], [232, 226, 212], [214, 214, 210], [222, 210, 190], [206, 212, 214], [236, 222, 198]],
];
const TRIMS: Rgb[][] = [
  [[110, 62, 38], [44, 92, 66], [58, 96, 118], [150, 48, 38], [232, 230, 222]],
  [[36, 108, 168], [44, 120, 78], [150, 44, 40], [96, 58, 38], [226, 132, 46], [236, 234, 226], [96, 60, 128]],
  [[96, 62, 42], [236, 236, 232], [70, 74, 78], [132, 92, 60]],
];
const TILE_PAINTS: Rgb[] = [[140, 44, 40], [226, 224, 216], [70, 116, 156], [70, 128, 100], [214, 190, 150], [120, 122, 124], [206, 132, 118]];
const PLINTHS: Rgb[] = [[96, 90, 82], [120, 60, 48], [70, 92, 96], [150, 144, 132]];
const TANKS: Rgb[] = [[228, 122, 40], [44, 96, 164], [44, 96, 164], [206, 206, 200]];
const SHEETS: Rgb[] = [[222, 220, 212], [206, 204, 198], [176, 108, 80], [120, 156, 176], [128, 158, 130]];
const TILES: Rgb[] = [[170, 88, 60], [150, 78, 56], [186, 104, 72], [128, 76, 62], [140, 92, 76]];
const IRON: Rgb = [70, 74, 76];
const CONCRETE: Rgb = [186, 182, 172];

const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 9301.7 + salt * 49.297) * 43758.5453;
  return v - Math.floor(v);
};
const choose = <T,>(list: readonly T[], seed: number, salt: number): T => list[Math.floor(pick(seed, salt) * list.length) % list.length];

export interface HomeLook {
  character: number;
  /** Sisi yang menghadap gang; nilai pertama sisi pintu. */
  main: number;
  open: ReadonlySet<number>;
  door: number;
  wall: Rgb;
  /** Cat lantai atas; sering beda karena dibangun belakangan. */
  upper: Rgb;
  upperLayer: number;
  trim: Rgb;
  /** Keramik setinggi dada di sisi gang, atau null. */
  tiles: Rgb | null;
  plinth: Rgb;
  plank: boolean;
  windowKind: number;
  /** Genteng, atau lembar asbes dan seng. */
  roof: { layer: number; color: Rgb };
}

export function describeHome(b: BuildingData): HomeLook {
  const [character, main, door, ...others] = b.a!;
  const seed = b.k;
  const wall = choose(PAINTS[character], seed, 401);
  const late = pick(seed, 402);
  const raw = character === CHARACTER.dense && b.l > 1 && late < 0.3;
  const tiled = pick(seed, 403) < [0.86, 0.5, 0.92][character];
  return {
    character, main, door: door * CM, open: new Set([main, ...others]), wall,
    upper: raw ? WHITE : late > 0.7 ? choose(PAINTS[character], seed, 404) : wall,
    upperLayer: raw ? (late < 0.17 ? FACADE.brick : FACADE.plank) : FACADE.blank,
    trim: choose(TRIMS[character], seed, 405),
    tiles: pick(seed, 406) < [0.24, 0.52, 0.36][character] ? choose(TILE_PAINTS, seed, 407) : null,
    plinth: choose(PLINTHS, seed, 408),
    plank: character === CHARACTER.old && pick(seed, 409) < 0.34,
    windowKind: character === CHARACTER.old ? (pick(seed, 410) < 0.75 ? 0 : 1) : character === CHARACTER.dense ? (pick(seed, 410) < 0.72 ? 1 : 2) : pick(seed, 410) < 0.35 ? 1 : 2,
    roof: tiled ? { layer: FACADE.roofTile, color: choose(TILES, seed, 411) } : { layer: FACADE.corrugated, color: choose(SHEETS, seed, 412) },
  };
}

/** Satu sisi tembok; `t` 0..1 dari kiri ke kanan dilihat dari luar. */
interface Side {
  len: number;
  /** x, z di `u` meter dari kiri dan `d` meter ke luar. */
  at: (u: number, d: number) => [number, number];
  n: readonly [number, number, number];
  tx: number;
  tz: number;
}

function sideOf(ax: number, az: number, bx: number, bz: number, len: number): Side {
  const [tx, tz] = [(ax - bx) / len, (az - bz) / len];
  const [nx, nz] = [(bz - az) / len, -(bx - ax) / len];
  return { len, tx, tz, n: [nx, 0, nz], at: (u, d) => [bx + tx * u + nx * d, bz + tz * u + nz * d] };
}

export function addHomeWall(mesh: MeshBuilder, b: BuildingData, look: HomeLook, ax: number, az: number, bx: number, bz: number, len: number, index: number, base: number, top: number, parapet: number): void {
  const side = sideOf(ax, az, bx, bz, len);
  const seed = b.k;
  const facing = look.open.has(index);
  const storey = b.l > 1 ? Math.min(3.4, (top - base) / b.l) : top - base;
  const split = base + storey;
  const strip = (u0: number, u1: number, y0: number, y1: number, d: number, uv: readonly [number, number, number, number], color: Rgb, layer: number, shade: readonly [number, number] = [1, 1]) => {
    const [[x0, z0], [x1, z1]] = [side.at(u0, d), side.at(u1, d)];
    mesh.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], side.n, uv, color, layer, shade);
  };
  const box = (u: number, y: number, d: number, hu: number, hy: number, hd: number, color: Rgb, layer: number, under = false) => {
    const [x, z] = side.at(u, d);
    mesh.box(x, y, z, side.tx, side.tz, hu, hy, hd, color, layer, under);
  };
  const rise = top + parapet;
  if (!facing) {
    // Tembok tetangga: sering tidak pernah diplester.
    const bare = pick(seed, 420 + index) < [0.16, 0.42, 0.12][look.character];
    if (b.l > 1) {
      strip(0, len, base, split, 0, [0, base / 4, len / 4, split / 4], look.wall, FACADE.blank, [0.76, 0.95]);
      strip(0, len, split, rise, 0, bare ? [0, 0, len / 2, (rise - split) / 2] : [0, split / 4, len / 4, rise / 4], bare ? WHITE : look.upper, bare ? FACADE.brick : look.upperLayer, [0.95, 1]);
    } else strip(0, len, base, rise, 0, bare ? [0, 0, len / 2, (rise - base) / 2] : [0, 0, len / 4, (rise - base) / 4], bare ? WHITE : look.wall, bare ? FACADE.brick : FACADE.blank, [0.76, 1]);
    return;
  }
  const isMain = index === look.main;
  const lowLayer = look.plank && isMain ? FACADE.plank : FACADE.blank;
  strip(0, len, base, b.l > 1 ? split : rise, 0, lowLayer === FACADE.plank ? [0, 0, len / 1.6, storey / 2.6] : [0, 0, len / 4, storey / 4], look.wall, lowLayer, [0.8, 1]);
  if (b.l > 1) {
    const brick = look.upperLayer === FACADE.brick;
    strip(0, len, split, rise, 0, brick ? [0, 0, len / 2, (rise - split) / 2] : look.upperLayer === FACADE.plank ? [0, 0, len / 1.6, (rise - split) / 2.4] : [0, split / 4, len / 4, rise / 4], look.upper, look.upperLayer, [0.94, 1]);
    // Balok lantai yang sedikit menonjol.
    if (len > 1.5) box(len / 2, split, 0.04, len / 2, 0.09, 0.05, brick ? CONCRETE : look.trim, FACADE.blank, true);
  }
  if (base > 0.5 || len < 1.1) return;
  const dado = look.tiles && isMain ? 1.02 : 0.38;
  if (look.tiles && isMain) strip(0, len, base, dado, 0.02, [0, 0, len, dado], look.tiles, FACADE.tiles, [0.86, 1]);
  else strip(0, len, base, dado, 0.015, [0, 0, len / 4, dado / 4], look.plinth, FACADE.blank, [0.84, 1]);
  if (len > 1.5) box(len / 2, dado + 0.012, 0.02, len / 2, 0.022, 0.022, look.tiles && isMain ? look.trim : look.plinth, FACADE.blank);

  const pane = (u: number, y0: number, w: number, h: number, layer: number, color: Rgb, id: number) => {
    // Petak uv digeser supaya tirai dan lampu tiap jendela tidak seragam.
    const [k, j] = [id % 7, Math.floor(id / 7)];
    strip(u - w / 2, u + w / 2, y0, y0 + h, 0.035, [k, j, k + 1, j + 1], color, layer);
    if (layer >= FACADE.homeWindow) box(u, y0 - 0.02, 0.06, w / 2 + 0.05, 0.03, 0.07, CONCRETE, FACADE.blank);
  };
  const row = (u0: number, u1: number, y0: number, h: number, pitch: number, wide: number, id: number) => {
    const count = Math.floor((u1 - u0) / pitch) || (u1 - u0 > wide + 0.3 ? 1 : 0);
    for (let i = 0; i < count; i++) pane(u0 + ((i + 0.5) / count) * (u1 - u0), y0, wide, h, FACADE.homeWindow + look.windowKind, look.trim, id + i);
  };
  const tall = Math.min(1.34, storey - 1.7);
  if (isMain) {
    const kind = look.character === CHARACTER.old ? (pick(seed, 430) < 0.66 ? 0 : 1) : look.character === CHARACTER.dense ? (len > 4 && pick(seed, 430) < 0.34 ? 2 : pick(seed, 431) < 0.6 ? 1 : 3) : pick(seed, 430) < 0.6 ? 3 : 1;
    const wide = Math.min([1.3, 0.92, 2.1, 1.5][kind], len - 0.4);
    const height = Math.min(kind === 0 ? 2.5 : 2.2, storey - 0.35);
    const u = Math.min(len - wide / 2 - 0.15, Math.max(wide / 2 + 0.15, look.door * len));
    pane(u, base, wide, height, FACADE.homeDoor + kind, look.trim, 21);
    box(u, base + 0.06, 0.16, wide / 2 + 0.12, 0.06, 0.16, look.tiles ?? CONCRETE, look.tiles ? FACADE.tiles : FACADE.blank);
    if (tall > 0.7) {
      row(0.2, u - wide / 2 - 0.12, 0.98, tall, 1.9, 1.22, 0);
      row(u + wide / 2 + 0.12, len - 0.2, 0.98, tall, 1.9, 1.22, 7);
    }
    // Meteran listrik, pipa kabelnya, dan lampu teras.
    const m = u + (u > len / 2 ? -1 : 1) * (wide / 2 + 0.24);
    if (m > 0.2 && m < len - 0.2) {
      box(m, 2.05, 0.09, 0.11, 0.16, 0.08, [214, 214, 206], FACADE.metal, true);
      strip(m - 0.07, m + 0.07, 2.06, 2.16, 0.175, [0, 0, 0.1, 0.1], [40, 48, 52], FACADE.metal);
      box(m, (2.2 + split) / 2, 0.03, 0.016, Math.max(0.05, (split - 2.2) / 2), 0.016, [226, 226, 220], FACADE.metal);
      strip(m - 0.08, m + 0.08, 1.72, 1.82, 0.045, [0, 0, 0.1, 0.1], look.trim, FACADE.metal);
    }
    if (height + 0.3 < storey) box(u, base + height + 0.16, 0.1, 0.05, 0.07, 0.05, [255, 246, 220], FACADE.roofFlat + LIT, true);
  } else if (tall > 0.7) row(0.4, len - 0.4, 1.05, tall, 3.4, 1.1, 14);
  if (b.l < 2) return;
  const floor = (top - split) / (b.l - 1);
  for (let r = 0; r < b.l - 1; r++) {
    const y = split + r * floor;
    const h = Math.min(1.25, floor - 1.35);
    if (h < 0.6) continue;
    const balcony = isMain && len > 2.4 && pick(seed, 440 + r) < 0.42;
    row(0.25, len - 0.25, y + 0.92, h, 2.3, 1.2, 28 + r * 7);
    // Kanopi kecil dari seng di atas jendela lantai atas.
    if (len > 1.8 && pick(seed, 445 + r) < 0.5) {
      const yy = y + 0.92 + h + 0.22;
      const [p0, p1, q0, q1] = [side.at(0.15, 0.62), side.at(len - 0.15, 0.62), side.at(0.15, 0.03), side.at(len - 0.15, 0.03)];
      const up = [side.n[0] * 0.38, 0.925, side.n[2] * 0.38] as const;
      const uv = [0, 0, len / 2, 0.32] as const;
      mesh.quad([p0[0], yy - 0.24, p0[1]], [p1[0], yy - 0.24, p1[1]], [q1[0], yy, q1[1]], [q0[0], yy, q0[1]], up, uv, look.roof.layer === FACADE.corrugated ? look.roof.color : SHEETS[1], FACADE.corrugated);
      mesh.quad([p1[0], yy - 0.25, p1[1]], [p0[0], yy - 0.25, p0[1]], [q0[0], yy - 0.01, q0[1]], [q1[0], yy - 0.01, q1[1]], [-up[0], -up[1], -up[2]], uv, SHEETS[1], FACADE.corrugated, [0.5, 0.5]);
    }
    if (!balcony) continue;
    // Balkon sempit berpagar besi, sering dipakai menjemur.
    const out = 0.5;
    box(len / 2, y + 0.03, out / 2, len / 2 - 0.1, 0.06, out / 2, CONCRETE, FACADE.blank, true);
    box(len / 2, y + 0.95, out - 0.03, len / 2 - 0.1, 0.025, 0.025, look.trim, FACADE.metal, true);
    const bars = Math.min(26, Math.floor((len - 0.2) / 0.16));
    for (let i = 0; i <= bars; i++) box(0.1 + (i / bars) * (len - 0.2), y + 0.5, out - 0.03, 0.009, 0.44, 0.009, look.trim, FACADE.metal);
    let s = 0.3;
    for (let i = 0; s < len - 0.6 && pick(seed, 450) < 0.6; i++) {
      const w = 0.26 + pick(seed, 452 + i) * 0.3;
      const drop = 0.4 + pick(seed, 462 + i) * 0.4;
      if (pick(seed, 472 + i) < 0.7) {
        const color = choose(PAINTS[1], seed, 482 + i);
        const [[x0, z0], [x1, z1]] = [side.at(s, out + 0.02), side.at(s + w, out + 0.02)];
        mesh.quad([x0, y + 0.98 - drop, z0], [x1, y + 0.98 - drop, z1], [x1, y + 0.98, z1], [x0, y + 0.98, z0], side.n, [0, 0, 0.2, 0.2], color, FACADE.metal);
      }
      s += w + 0.08;
    }
  }
}

/** Tandon air di menara besi, atau kamar tambahan dari papan di atas dak. */
export function addHomeTop(mesh: MeshBuilder, b: BuildingData, look: HomeLook, y: number): void {
  if (!b.p) return;
  const [cx, cz, hl, hw, angle] = [b.p[0] * CM, b.p[1] * CM, b.p[2] * CM, b.p[3] * CM, b.p[4]];
  const [ax, az] = [Math.cos(angle), Math.sin(angle)];
  const at = (l: number, w: number): [number, number] => [cx + ax * l - az * w, cz + az * l + ax * w];
  if (hl > 2.2 && hw > 1.5 && pick(b.k, 490) < 0.4) {
    const [x, z] = at(hl * 0.24, 0);
    const layer = pick(b.k, 491) < 0.4 ? FACADE.brick : pick(b.k, 491) < 0.75 ? FACADE.plank : FACADE.blank;
    mesh.box(x, y + 1.15, z, ax, az, hl * 0.6, 1.15, hw * 0.86, layer === FACADE.blank ? look.upper : layer === FACADE.plank ? [206, 190, 160] : WHITE, layer);
    mesh.box(x, y + 2.36, z, ax, az, hl * 0.6 + 0.28, 0.05, hw * 0.86 + 0.28, look.roof.layer === FACADE.corrugated ? look.roof.color : SHEETS[0], FACADE.corrugated, true);
    return;
  }
  if (hl < 1.4 || pick(b.k, 492) > 0.62) return;
  const [x, z] = at(hl * (pick(b.k, 493) - 0.5), 0);
  for (const [l, w] of [[-0.42, -0.42], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42]]) mesh.box(x + ax * l - az * w, y + 0.6, z + az * l + ax * w, ax, az, 0.025, 0.6, 0.025, IRON, FACADE.metal);
  mesh.box(x, y + 1.2, z, ax, az, 0.55, 0.035, 0.55, IRON, FACADE.metal, true);
  mesh.cylinder(x, y + 1.24, y + 2.3, z, 0.47, 9, choose(TANKS, b.k, 494), FACADE.metal);
  mesh.cylinder(x, y + 2.3, y + 2.38, z, 0.2, 7, IRON, FACADE.metal);
}
