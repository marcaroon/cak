export interface ChunkRect {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Focus {
  x: number;
  z: number;
  /** Kecepatan dunia dalam m/s. */
  vx: number;
  vz: number;
}

/** Jarak titik ke kotak chunk; 0 bila berada di dalam. */
export function chunkDistance(r: ChunkRect, x: number, z: number): number {
  return Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
}

const LOOK_AHEAD_SECONDS = 6;
const KEEP_MARGIN = 140;

/**
 * Chunk yang perlu dimuat, terdekat dahulu. Titik di depan mobil ikut
 * diperhitungkan supaya jalan sudah siap sebelum didatangi.
 */
export function planChunks(rects: readonly ChunkRect[], focus: Focus, viewDistance: number): { load: string[]; keep: Set<string> } {
  const ax = focus.x + focus.vx * LOOK_AHEAD_SECONDS;
  const az = focus.z + focus.vz * LOOK_AHEAD_SECONDS;
  const load: { id: string; score: number }[] = [];
  const keep = new Set<string>();
  for (const r of rects) {
    const here = chunkDistance(r, focus.x, focus.z);
    const ahead = chunkDistance(r, ax, az);
    if (here <= viewDistance || ahead <= viewDistance * 0.75) load.push({ id: r.id, score: Math.min(here, ahead + 40) });
    if (here <= viewDistance + KEEP_MARGIN || ahead <= viewDistance) keep.add(r.id);
  }
  load.sort((a, b) => a.score - b.score);
  return { load: load.map((c) => c.id), keep };
}
