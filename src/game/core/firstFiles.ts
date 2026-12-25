import type { MapManifest } from "../geo/mapTypes";
import { chunkPath, mapFiles, mapRoot } from "../geo/mapPaths";
import { readAppearance } from "../progress/appearance";
import { chunkDistance, chunkRects, START_RADIUS } from "../world/chunkPlan";
import { fetchAhead, pictureAhead, readJson } from "./early";

/** Model yang harus ada sebelum permainan mulai. Yang lain menyusul, lihat GameWorld. */
export const FIRST_MODELS = { car: "hatchback", siola: "siola", majapahit: "majapahit", facades: "tunjungan" } as const;
export const modelPath = (name: string) => `/models/${name}.glb`;
export const PEOPLE = "/models/people";

/**
 * Mulai mengunduh semua yang wajib untuk permainan. Modul ini tidak memuat three.js, jadi
 * bisa dipanggil dari halaman awal dan selagi kode permainan masih diunduh. Aman diulang.
 * Kegagalan di sini tidak dilaporkan; pemuat aslinya mencoba lagi dan melaporkannya.
 */
export function fetchFirst(): void {
  const { character } = readAppearance();
  const files = [
    ...Object.values(FIRST_MODELS).map(modelPath),
    ...["clips.bin", "clips-player.bin", `${character}.glb`].map((name) => `${PEOPLE}/${name}`),
  ];
  const pictures = [character, `${character}-normal`].map((name) => `${PEOPLE}/${name}.webp`);
  void Promise.allSettled([fetchMap(), ...files.map(fetchAhead), ...pictures.map(pictureAhead)]);
}

async function fetchMap(): Promise<void> {
  const root = mapRoot();
  const { version } = readJson<{ version: string }>(await fetchAhead(`${root}/latest.json`));
  const base = `${root}/${version}`;
  const [manifestFile, ...rest] = mapFiles(base);
  const others = Promise.allSettled(rest.map(fetchAhead));
  const manifest = readJson<MapManifest>(await fetchAhead(manifestFile));
  // Potongan kota dibaca worker lewat cache browser, karena berkas peta tidak pernah berubah isinya.
  const { x, z } = manifest.spawn;
  const near = chunkRects(manifest).filter((r) => chunkDistance(r, x, z) <= START_RADIUS);
  await Promise.allSettled([others, ...near.map((r) => fetchAhead(chunkPath(base, r.id)))]);
}
