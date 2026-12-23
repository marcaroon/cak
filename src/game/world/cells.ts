import type { MeshArrays } from "./meshBuilder";

/** Sisi petak dalam meter. Chunk 256 m dibagi 4 × 4. */
export const CELL = 64;
/** Angka per petak: indeks pertama, jumlah indeks, lalu kotak pembatas. */
export const CELL_FIELDS = 8;

export interface Cell {
  start: number;
  count: number;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

/**
 * Urutkan segitiga menurut petaknya supaya tiap petak bisa digambar sendiri dari
 * buffer yang sama. Indeks diubah di tempat; hasilnya daftar petak.
 */
export function partition(mesh: MeshArrays): Float32Array {
  const { position, index } = mesh;
  const triangles = index.length / 3;
  const keys = new Map<string, number>();
  const cellOf = new Uint16Array(triangles);
  const counts: number[] = [];
  for (let t = 0; t < triangles; t++) {
    const [a, b, c] = [index[t * 3] * 3, index[t * 3 + 1] * 3, index[t * 3 + 2] * 3];
    const key = `${Math.floor((position[a] + position[b] + position[c]) / 3 / CELL)}_${Math.floor((position[a + 2] + position[b + 2] + position[c + 2]) / 3 / CELL)}`;
    let id = keys.get(key);
    if (id === undefined) {
      id = counts.length;
      keys.set(key, id);
      counts.push(0);
    }
    cellOf[t] = id;
    counts[id]++;
  }
  const cells = new Float32Array(counts.length * CELL_FIELDS);
  const next: number[] = [];
  let start = 0;
  counts.forEach((n, id) => {
    next.push(start);
    cells.set([start, n * 3, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], id * CELL_FIELDS);
    start += n * 3;
  });
  const source = index.slice();
  for (let t = 0; t < triangles; t++) {
    const id = cellOf[t];
    const o = id * CELL_FIELDS;
    for (let k = 0; k < 3; k++) {
      const v = source[t * 3 + k];
      index[next[id]++] = v;
      for (let axis = 0; axis < 3; axis++) {
        const p = position[v * 3 + axis];
        if (p < cells[o + 2 + axis]) cells[o + 2 + axis] = p;
        if (p > cells[o + 5 + axis]) cells[o + 5 + axis] = p;
      }
    }
  }
  return cells;
}

export function* readCells(cells: Float32Array): Generator<Cell> {
  for (let i = 0; i < cells.length; i += CELL_FIELDS) {
    const [start, count, x0, y0, z0, x1, y1, z1] = cells.subarray(i, i + CELL_FIELDS);
    yield { start, count, x0, y0, z0, x1, y1, z1 };
  }
}
