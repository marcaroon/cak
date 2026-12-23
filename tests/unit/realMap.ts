import { readFileSync } from "node:fs";
import { join } from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import { GROUND_GROUPS } from "@/game/core/collisionGroups";
import type { ChunkData, GraphFile, MapManifest, RouteData } from "@/game/geo/mapTypes";
import { FIXED_DT } from "@/game/vehicle/config";
import { VehicleSim } from "@/game/vehicle/VehicleSim";
import { createChunkColliders } from "@/game/world/chunkColliders";
import { buildChunkGeometry } from "@/game/world/chunkGeometry";

const root = join(process.cwd(), "public", "maps", "surabaya-pusat");
const read = <T,>(path: string): T => JSON.parse(readFileSync(join(root, path), "utf8")) as T;
export const version = read<{ version: string }>("latest.json").version;
export const manifest = read<MapManifest>(`${version}/manifest.json`);
export const graphFile = read<GraphFile>(`${version}/graph.json`);
export const route = read<RouteData[]>(`${version}/routes.json`)[0];
export const chunk = (id: string) => read<ChunkData>(`${version}/chunks/${id}.json`);

/** World fisika dengan collider peta asli, dimuat per chunk seperti di game. */
export async function createCity() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(4000, 1, 4000).setTranslation(0, -1, 0).setCollisionGroups(GROUND_GROUPS));
  const loaded = new Set<string>();
  const car = new VehicleSim(RAPIER, world);
  return {
    world,
    car,
    loaded,
    /** Pasang collider chunk di sekitar titik. */
    ensure(x: number, z: number) {
      const size = manifest.chunkSize;
      for (const dx of [-90, 0, 90]) {
        for (const dz of [-90, 0, 90]) {
          const id = `${Math.floor((x + dx) / size)}_${Math.floor((z + dz) / size)}`;
          if (loaded.has(id) || !manifest.chunks.includes(id)) continue;
          loaded.add(id);
          createChunkColliders(RAPIER, world, buildChunkGeometry(chunk(id), manifest.waterLevel));
        }
      }
    },
  };
}
