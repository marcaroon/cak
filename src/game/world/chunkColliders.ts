import type RAPIER from "@dimforge/rapier3d-compat";
import { GROUND_GROUPS, WALL_GROUPS } from "../core/collisionGroups";
import type { ChunkGeometry } from "./chunkGeometry";

/**
 * Collider sederhana satu chunk: permukaan trotoar, dinding gedung, dan tiang.
 * `gone` nomor tiang yang bendanya sudah roboh; `posts` diisi collider tiap tiang.
 */
export function createChunkColliders(rapier: typeof RAPIER, world: RAPIER.World, geometry: ChunkGeometry, gone?: ReadonlySet<number>, posts?: Map<number, RAPIER.Collider>): RAPIER.Collider[] {
  const { raised, walls, poles, origin } = geometry;
  const out: RAPIER.Collider[] = [];
  const add = (desc: RAPIER.ColliderDesc, x: number, y: number, z: number, groups: number, friction: number) =>
    out.push(world.createCollider(desc.setTranslation(origin[0] + x, y, origin[1] + z).setCollisionGroups(groups).setFriction(friction)));
  if (raised.indices.length) {
    // Tanpa flag ini sasis bisa tersandung di garis sambungan antar segitiga.
    add(rapier.ColliderDesc.trimesh(raised.vertices, raised.indices, rapier.TriMeshFlags.FIX_INTERNAL_EDGES), 0, 0, 0, GROUND_GROUPS, 0.6);
  }
  if (walls.indices.length) add(rapier.ColliderDesc.trimesh(walls.vertices, walls.indices), 0, 0, 0, WALL_GROUPS, 0.2);
  for (let i = 0; i < poles.length; i += 4) {
    if (gone?.has(i / 4)) continue;
    const half = poles[i + 3] / 2;
    add(rapier.ColliderDesc.cylinder(half, poles[i + 2]), poles[i], half, poles[i + 1], WALL_GROUPS, 0.2);
    posts?.set(i / 4, out[out.length - 1]);
  }
  return out;
}
