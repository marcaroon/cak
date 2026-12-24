import type RAPIER from "@dimforge/rapier3d-compat";
import { BLOCK_RAY_GROUPS, FEET_RAY_GROUPS } from "../core/collisionGroups";
import type { CarThreat, Mind, PeopleEvent } from "./citizen";
import type { SidewalkNet } from "./SidewalkNet";

/** Keadaan jalan yang dipakai bersama oleh semua kegiatan warga: siapa saja yang ada, tanah, tembok, dan kendaraan. */
export class Street {
  readonly list: Mind[] = [];
  /** Kejadian sejak terakhir dibaca; pembacanya mengosongkan. */
  readonly events: PeopleEvent[] = [];
  /** Mobil pemain dan kendaraan yang terlempar pada frame ini. */
  cars: CarThreat[] = [];
  /** Detik sejak permainan dimulai; menyelaraskan orang yang bergantian bicara. */
  time = 0;
  private readonly ray: RAPIER.Ray;

  constructor(readonly rapier: typeof RAPIER, readonly world: RAPIER.World, readonly net: SidewalkNet, readonly ready: (x: number, z: number) => boolean, readonly random: () => number) {
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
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
    return hit ? (hit.collider.shapeType() === 10 ? "pole" : "wall") : null;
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
