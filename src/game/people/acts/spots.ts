import type { ChunkData } from "../../geo/mapTypes";
import { FURNITURE } from "../../world/layers";

/**
 * Tempat di trotoar yang bisa dipakai pemain. Dibaca worker dari perabot yang
 * sama dengan yang digambar `furniture.ts` dan `yardProps.ts`; bila bentuk
 * perabotnya diubah di sana, tes `acts.test.ts` memberi tahu.
 */
export const SPOT = { seat: 0, stall: 1, stop: 2 } as const;

/**
 * Angka per tempat: jenis, x, z, arah hadap, lalu dua keterangan. Kursi: tinggi
 * dudukan, dan 1 bila didatangi dari belakang karena di depannya ada meja.
 * Halte: 1 bila beratap dan berpapan iklan.
 * Lapak: nomor papan (lihat `snacks.ts`), titiknya tempat penjual berdiri.
 */
export const SPOT_FIELDS = 6;

export interface Spot {
  kind: number;
  x: number;
  z: number;
  yaw: number;
  a: number;
  b: number;
}

const CM = 0.01;
/** Harus sama dengan `pick` di furniture.ts dan yardProps.ts. */
const pick = (seed: number, salt: number) => {
  const v = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Papan nama gerobak makanan, sama dengan daftar di furniture.ts. */
const FOOD_SIGNS = [1, 4, 6, 8, 12, 17, 19, 22, 23, 26, 29, 30];
const TENT_CLOTHS = 6;
/** Nomor kain tenda ditaruh sesudah nomor papan gerobak. */
export const TENT_MENU = 100;

/** Papan iklan di belakang bangku halte, terhadap titik haltenya: ke belakang, menyusuri trotoar, dan tingginya. */
const PANEL = { back: -1.2, from: -0.75, to: 1.65, low: 0.6, high: 1.95 };

/** Bagian garis `from` ke `to` yang belum tertutup papan halte; 1 bila bebas. Papannya bukan benda fisika. */
export function panelGap(stop: Spot, base: number, from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): number {
  const [fx, fz] = [Math.sin(stop.yaw), Math.cos(stop.yaw)];
  const ahead = (p: { x: number; z: number }) => (p.x - stop.x) * fx + (p.z - stop.z) * fz - PANEL.back;
  const [a, b] = [ahead(from), ahead(to)];
  if (a <= 0 || b >= 0.12) return 1;
  const t = a / (a - b);
  const x = from.x + (to.x - from.x) * t - stop.x;
  const z = from.z + (to.z - from.z) * t - stop.z;
  const y = from.y + (to.y - from.y) * t - base;
  const s = z * fx - x * fz;
  if (s < PANEL.from || s > PANEL.to || y < PANEL.low || y > PANEL.high) return 1;
  return Math.max(0, (a - 0.12) / (a - b));
}

export function readSpots(data: ChunkData): Float32Array {
  const out: number[] = [];
  data.furniture.forEach(([xc, zc, angle, kind], i) => {
    const [x, z] = [xc * CM, zc * CM];
    const seed = xc * 0.013 + zc * 0.0071 + i;
    const [fx, fz] = [Math.cos(angle), Math.sin(angle)];
    /** `f` ke arah jalan, `s` menyusuri trotoar; `toward` 1 menghadap jalan. */
    const add = (spot: number, f: number, s: number, toward: 1 | -1, a: number, b = 0) =>
      out.push(spot, x + fx * f - fz * s, z + fz * f + fx * s, Math.atan2(fx * toward, fz * toward), a, b);
    switch (kind) {
      case FURNITURE.bench:
        for (const s of [-0.36, 0.36]) add(SPOT.seat, -0.02, s, 1, 0.458);
        break;
      case FURNITURE.shelter:
        for (const s of [-0.75, 0.05, 0.85]) add(SPOT.seat, -0.33, s, 1, 0.485);
        add(SPOT.stop, 0.6, 0, 1, 0, 1);
        break;
      case FURNITURE.stopSign:
        add(SPOT.stop, 0, 0, 1, 0);
        break;
      case FURNITURE.cart:
        for (let k = 0; k < 3; k++) add(SPOT.seat, -0.95 - pick(seed, 40 + k) * 0.25, -0.9 + k * 0.75, 1, 0.42);
        add(SPOT.stall, -0.62, -0.42, 1, FOOD_SIGNS[Math.floor(pick(seed, 3) * FOOD_SIGNS.length)]);
        break;
      case FURNITURE.tent:
        for (let k = 0; k < 4; k++) add(SPOT.seat, 0.95, -1 + k * 0.68, -1, 0.44, 1);
        add(SPOT.stall, -1.12, -0.2, 1, TENT_MENU + Math.floor(pick(seed, 2) * TENT_CLOTHS));
    }
  });
  return Float32Array.from(out);
}
