import type RAPIER from "@dimforge/rapier3d-compat";
import { GROUND_GROUPS, WALL_GROUPS } from "../core/collisionGroups";
import type { ChunkGeometry } from "./chunkGeometry";

/** Collider satu chunk yang membentang luas: permukaan trotoar dan dinding gedung. */
export function createChunkSurfaces(rapier: typeof RAPIER, world: RAPIER.World, geometry: ChunkGeometry): RAPIER.Collider[] {
  const { raised, walls, origin } = geometry;
  const out: RAPIER.Collider[] = [];
  const add = (desc: RAPIER.ColliderDesc, groups: number, friction: number) =>
    out.push(world.createCollider(desc.setTranslation(origin[0], 0, origin[1]).setCollisionGroups(groups).setFriction(friction)));
  if (raised.indices.length) {
    // Tanpa flag ini sasis bisa tersandung di garis sambungan antar segitiga.
    add(rapier.ColliderDesc.trimesh(raised.vertices, raised.indices, rapier.TriMeshFlags.FIX_INTERNAL_EDGES), GROUND_GROUPS, 0.6);
  }
  if (walls.indices.length) add(rapier.ColliderDesc.trimesh(walls.vertices, walls.indices), WALL_GROUPS, 0.2);
  return out;
}

/** Tiang ke-`i`: pohon, lampu, gerobak, dan semua benda berdiri lainnya. */
export function createPole(rapier: typeof RAPIER, world: RAPIER.World, { poles, origin }: ChunkGeometry, i: number): RAPIER.Collider {
  const [x, z, radius, height] = poles.subarray(i * 4, i * 4 + 4);
  return world.createCollider(rapier.ColliderDesc.cylinder(height / 2, radius).setTranslation(origin[0] + x, height / 2, origin[1] + z).setCollisionGroups(WALL_GROUPS).setFriction(0.2));
}

/**
 * Semua collider satu chunk sekaligus. `gone` nomor tiang yang bendanya sudah
 * roboh; `posts` diisi collider tiap tiang.
 */
export function createChunkColliders(rapier: typeof RAPIER, world: RAPIER.World, geometry: ChunkGeometry, gone?: ReadonlySet<number>, posts?: Map<number, RAPIER.Collider>): RAPIER.Collider[] {
  const out = createChunkSurfaces(rapier, world, geometry);
  for (let i = 0; i < geometry.poles.length / 4; i++) {
    if (gone?.has(i)) continue;
    const post = createPole(rapier, world, geometry, i);
    posts?.set(i, post);
    out.push(post);
  }
  return out;
}
