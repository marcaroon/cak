import type { MeshArrays } from "./meshBuilder";

/** Sisi petak dalam meter. Chunk 256 m dibagi 4 × 4. */
export const CELL = 64;
/** Angka per petak: indeks pertama, jumlah indeks, jumlah tanpa benda kecil, lalu kotak pembatas. */
export const CELL_FIELDS = 9;

export interface Cell {
  start: number;
  count: number;
  /** Jumlah indeks bila benda kecilnya ditinggalkan; benda kecil selalu di ujung petak. */
  coarse: number;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

/**
 * Urutkan segitiga menurut petaknya supaya tiap petak bisa digambar sendiri dari
 * buffer yang sama. Di dalam petak, benda kecil (`details`) ditaruh paling akhir,
 * jadi dari jauh cukup digambar lebih pendek. Indeks diubah di tempat; hasilnya
 * daftar petak.
 */
export function partition(mesh: MeshArrays, details?: Uint8Array): Float32Array {
  const { position, index } = mesh;
  const triangles = index.length / 3;
  const keys = new Map<number, number>();
  const cellOf = new Uint16Array(triangles);
  const counts: number[] = [];
  const smalls: number[] = [];
  for (let t = 0; t < triangles; t++) {
    const a = index[t * 3] * 3;
    const b = index[t * 3 + 1] * 3;
    const c = index[t * 3 + 2] * 3;
    const cx = Math.floor((position[a] + position[b] + position[c]) / 3 / CELL);
    const cz = Math.floor((position[a + 2] + position[b + 2] + position[c + 2]) / 3 / CELL);
    const key = cx * 4096 + cz;
    let id = keys.get(key);
    if (id === undefined) {
      id = counts.length;
      keys.set(key, id);
      counts.push(0);
      smalls.push(0);
    }
    cellOf[t] = id;
    counts[id]++;
    if (details?.[t]) smalls[id]++;
  }
  const cells = new Float32Array(counts.length * CELL_FIELDS);
  /** Tempat kosong berikutnya untuk benda besar dan benda kecil tiap petak. */
  const next = [new Float64Array(counts.length), new Float64Array(counts.length)];
  let start = 0;
  counts.forEach((n, id) => {
    const coarse = (n - smalls[id]) * 3;
    next[0][id] = start;
    next[1][id] = start + coarse;
    cells.set([start, n * 3, coarse, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], id * CELL_FIELDS);
    start += n * 3;
  });
  const source = index.slice();
  for (let t = 0; t < triangles; t++) {
    const id = cellOf[t];
    const o = id * CELL_FIELDS;
    const free = next[details?.[t] ? 1 : 0];
    for (let k = 0; k < 3; k++) {
      const v = source[t * 3 + k];
      index[free[id]++] = v;
      for (let axis = 0; axis < 3; axis++) {
        const p = position[v * 3 + axis];
        if (p < cells[o + 3 + axis]) cells[o + 3 + axis] = p;
        if (p > cells[o + 6 + axis]) cells[o + 6 + axis] = p;
      }
    }
  }
  return cells;
}

export function* readCells(cells: Float32Array): Generator<Cell> {
  for (let i = 0; i < cells.length; i += CELL_FIELDS) {
    const [start, count, coarse, x0, y0, z0, x1, y1, z1] = cells.subarray(i, i + CELL_FIELDS);
    yield { start, count, coarse, x0, y0, z0, x1, y1, z1 };
  }
}
