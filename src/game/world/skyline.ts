import type { ChunkData } from "../geo/mapTypes";

/** Lebar satu petak peta tinggi; satu texel satu meter, sama dengan ukuran chunk. */
export const TILE = 256;
/** Tinggi terbesar yang bisa disimpan, meter. */
export const TALLEST = 128;
const CM = 0.01;
/** Jari-jari tajuk per jenis pohon pada skala 1. */
const CROWN = [3.7, 2.7, 1.9];

/** Akar kuadrat memberi ketelitian lebih di dekat tanah, tempat mata paling sering melihat. */
export const packHeight = (h: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, h / TALLEST))) * 255);
export const unpackHeight = (v: number) => (v / 255) ** 2 * TALLEST;

/**
 * Gambar satu chunk dari atas: tinggi gedung dan tutupan tajuk pohon. Bahan
 * dasar bayangan matahari jarak jauh dan keteduhan jalan, lihat SkyShade.ts.
 */
export function paintSkyline(data: ChunkData): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(TILE * TILE * 2);
  for (const b of data.buildings) {
    // Lantai yang melayang di atas jalan meneduhi seperti tajuk, bukan seperti tembok.
    const floating = (b.m ?? 0) > 300;
    const value = floating ? 255 : packHeight(b.h * CM);
    const at = floating ? 1 : 0;
    for (let i = 0; i < b.i.length; i += 3) {
      const [p, q, r] = [b.i[i] * 2, b.i[i + 1] * 2, b.i[i + 2] * 2];
      fillTriangle(b.v[p] * CM, b.v[p + 1] * CM, b.v[q] * CM, b.v[q + 1] * CM, b.v[r] * CM, b.v[r + 1] * CM, (k) => (out[k * 2 + at] = Math.max(out[k * 2 + at], value)));
    }
  }
  for (const [cx, cz, scale, kind] of data.trees) {
    const [x, z, radius] = [cx * CM, cz * CM, CROWN[kind] * scale];
    for (let j = Math.max(0, Math.floor(z - radius)); j < Math.min(TILE, z + radius); j++) {
      for (let i = Math.max(0, Math.floor(x - radius)); i < Math.min(TILE, x + radius); i++) {
        const d = Math.hypot(i + 0.5 - x, j + 0.5 - z) / radius;
        const k = (j * TILE + i) * 2 + 1;
        if (d < 1) out[k] = Math.max(out[k], Math.round(230 * Math.min(1, (1 - d) * 2.2)));
      }
    }
  }
  return out;
}

/** Kunjungi tiap texel yang pusatnya berada di dalam segitiga. */
function fillTriangle(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, visit: (index: number) => void): void {
  const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (Math.abs(area) < 1e-6) return;
  const sign = Math.sign(area);
  const x1 = Math.min(TILE - 1, Math.floor(Math.max(ax, bx, cx)));
  const z1 = Math.min(TILE - 1, Math.floor(Math.max(az, bz, cz)));
  for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= z1; j++) {
    for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= x1; i++) {
      const [x, z] = [i + 0.5, j + 0.5];
      if (((bx - ax) * (z - az) - (bz - az) * (x - ax)) * sign < 0) continue;
      if (((cx - bx) * (z - bz) - (cz - bz) * (x - bx)) * sign < 0) continue;
      if (((ax - cx) * (z - cz) - (az - cz) * (x - cx)) * sign < 0) continue;
      visit(j * TILE + i);
    }
  }
}
