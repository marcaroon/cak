import type RAPIER from "@dimforge/rapier3d-compat";
import { BLOCK_RAY_GROUPS } from "./collisionGroups";

interface Point {
  x: number;
  y: number;
  z: number;
}

const WALL_GAP = 0.35;
/** Kamera hanya dihalangi tembok lebar, bukan tiang lampu dan pohon. */
const isSolid = (c: RAPIER.Collider) => c.shapeType() !== 10; // 10 = Cylinder

/** Mencari seberapa jauh kamera boleh mundur sebelum menembus tembok. */
export class CameraProbe {
  private ray: RAPIER.Ray | null = null;

  constructor(private readonly rapier: typeof RAPIER, private readonly world: RAPIER.World) {}

  free(from: Point, to: Point, gap = WALL_GAP, least = 0.22): number {
    const dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const len = Math.hypot(dir.x, dir.y, dir.z);
    this.ray ??= new this.rapier.Ray(from, dir);
    this.ray.dir = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
    let free = len;
    // Tiga sinar sejajar mewakili lebar bidang dekat kamera.
    for (const side of [0, 1, -1]) {
      this.ray.origin = { x: from.x - this.ray.dir.z * side * gap, y: from.y, z: from.z + this.ray.dir.x * side * gap };
      const hit = this.world.castRay(this.ray, len + gap, true, undefined, BLOCK_RAY_GROUPS, undefined, undefined, isSolid);
      if (hit) free = Math.min(free, hit.timeOfImpact - gap);
    }
    return Math.max(least, Math.min(1, free / len));
  }
}
