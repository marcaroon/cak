import type RAPIER from "@dimforge/rapier3d-compat";
import { BLOCK_RAY_GROUPS, FEET_RAY_GROUPS } from "../core/collisionGroups";
import { HALF_CAR, type CarThreat, type Mind, type PeopleEvent } from "./citizen";
import type { SidewalkNet } from "./SidewalkNet";

/** Setengah lebar badan yang harus muat saat melewati benda, meter. */
const GIRTH = 0.22;

/** Benar bila garis lurus ini menyentuh badan kendaraan yang dilebihkan `margin`. */
function grazes(car: CarThreat, x0: number, z0: number, x1: number, z1: number, margin: number): boolean {
  const half = car.half ?? HALF_CAR;
  const [cos, sin] = [Math.cos(car.yaw), Math.sin(car.yaw)];
  const local = (x: number, z: number) => [cos * (x - car.x) - sin * (z - car.z), sin * (x - car.x) + cos * (z - car.z)];
  const from = local(x0, z0);
  const to = local(x1, z1);
  // Yang sudah menempel boleh menjauh, asalkan tidak menembus badannya.
  const inside = Math.abs(from[0]) < half.x + margin && Math.abs(from[1]) < half.z + margin;
  const size = [half.x + (inside ? 0 : margin), half.z + (inside ? 0 : margin)];
  let [enter, leave] = [0, 1];
  for (const k of [0, 1]) {
    const d = to[k] - from[k];
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(from[k]) >= size[k]) return false;
      continue;
    }
    const [a, b] = [(-size[k] - from[k]) / d, (size[k] - from[k]) / d];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave;
}

/** Keadaan jalan yang dipakai bersama oleh semua kegiatan warga: siapa saja yang ada, tanah, tembok, dan kendaraan. */
export class Street {
  readonly list: Mind[] = [];
  /** Kejadian sejak terakhir dibaca; pembacanya mengosongkan. */
  readonly events: PeopleEvent[] = [];
  /** Mobil pemain dan kendaraan yang terlempar pada frame ini. */
  cars: CarThreat[] = [];
  /** Kendaraan parkir di sekitar; menghalangi pejalan kaki seperti tiang. */
  parked: readonly CarThreat[] = [];
  /** Detik sejak permainan dimulai; menyelaraskan orang yang bergantian bicara. */
  time = 0;
  private readonly ray: RAPIER.Ray;
  private readonly torso: RAPIER.Shape;

  constructor(readonly rapier: typeof RAPIER, readonly world: RAPIER.World, readonly net: SidewalkNet, readonly ready: (x: number, z: number) => boolean, readonly random: () => number) {
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.torso = new rapier.Capsule(0.35, GIRTH);
  }

  ground(x: number, z: number, y: number): number {
    this.ray.origin = { x, y: y + 1, z };
    this.ray.dir = { x: 0, y: -1, z: 0 };
    const hit = this.world.castRay(this.ray, 3, true, undefined, FEET_RAY_GROUPS);
    return hit ? y + 1 - hit.timeOfImpact : 0;
  }

  obstacle(x: number, z: number, dx: number, dz: number, reach: number): "pole" | "wall" | null {
    this.ray.origin = { x, y: 1, z };
    this.ray.dir = { x: dx, y: 0, z: dz };
    const hit = this.world.castRay(this.ray, reach, true, undefined, BLOCK_RAY_GROUPS);
    if (hit) return hit.collider.shapeType() === 10 ? "pole" : "wall";
    return this.parked.some((p) => grazes(p, x, z, x + dx * reach, z + dz * reach, 0.05)) ? "pole" : null;
  }

  /** Benar bila badan orang muat lewat lurus dari satu titik ke titik lain. */
  open(x0: number, z0: number, x1: number, z1: number): boolean {
    if (this.parked.some((p) => grazes(p, x0, z0, x1, z1, GIRTH))) return false;
    const way = { x: x1 - x0, y: 0, z: z1 - z0 };
    const hit = this.world.castShape({ x: x0, y: 0.85, z: z0 }, { x: 0, y: 0, z: 0, w: 1 }, way, this.torso, 0, 1, false, undefined, BLOCK_RAY_GROUPS);
    if (!hit || hit.time_of_impact > 1e-3) return !hit;
    // Bahunya sudah menempel ke tembok: boleh menjauh selama tidak ada yang melintang di depannya.
    this.ray.origin = { x: x0, y: 1, z: z0 };
    this.ray.dir = way;
    return !this.world.castRay(this.ray, 1, true, undefined, BLOCK_RAY_GROUPS);
  }

  /** Benar bila ada tembok di antara dua titik; tiang tidak dihitung. */
  walled(x0: number, z0: number, x1: number, z1: number): boolean {
    this.ray.origin = { x: x0, y: 1, z: z0 };
    this.ray.dir = { x: x1 - x0, y: 0, z: z1 - z0 };
    return !!this.world.castRay(this.ray, 1.05, true, undefined, BLOCK_RAY_GROUPS, undefined, undefined, (c) => c.shapeType() !== 10);
  }

  /** Jarak ke tembok pertama pada arah ini; null bila tidak ada, atau yang pertama hanya tiang. */
  distance(x: number, z: number, dx: number, dz: number, reach: number): number | null {
    this.ray.origin = { x, y: 1, z };
    this.ray.dir = { x: dx, y: 0, z: dz };
    const hit = this.world.castRay(this.ray, reach, true, undefined, BLOCK_RAY_GROUPS);
    return hit && hit.collider.shapeType() !== 10 ? hit.timeOfImpact : null;
  }

  /** Selesai dengan yang tadi: kembali ke bangku, ke obrolan, atau berjalan lagi. */
  resume(c: Mind, rest: number): void {
    c.phone = null;
    c.act = null;
    c.sign = null;
    const o = c.partner;
    if (c.post) c.state = "post";
    // Penyeberang yang sempat terganggu menyelesaikan penyeberangannya.
    else if (c.cross) c.state = "cross";
    else if (c.queue) c.state = "queue";
    else if (c.roof) c.state = "shelter";
    else if (o?.state === "chat" && o.partner === c && this.list.includes(o)) {
      c.state = "chat";
      c.timer = o.timer;
      return;
    } else {
      c.state = "walk";
      c.partner = null;
    }
    c.timer = rest;
  }
}
