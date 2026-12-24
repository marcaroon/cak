import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { BLOCK_RAY_GROUPS } from "../../core/collisionGroups";
import type { PersonRig } from "../PersonRig";
import type { FootPose } from "../Walker";
import { smooth, type Act, type Offer } from "./Act";
import { foot, hand, local, toes } from "./poses";

/** Sebidang tembok datar: titik di permukaannya dan arah keluarnya. */
export interface Wall {
  x: number;
  z: number;
  yaw: number;
}

/** Jarak telapak dari tembok saat datang dan saat bersandar, serta miringnya badan (radian). */
const STAND = 0.56;
const REST = 0.34;
const TILT = 0.15;
const SECONDS = 0.75;
const point = new THREE.Vector3();

/**
 * Tembok lurus dan cukup lebar dalam `reach` meter dari pemain. Tiang, pagar
 * rendah, dan sudut gedung ditolak karena punggungnya tidak akan menempel.
 */
export function findWall(rapier: typeof RAPIER, world: RAPIER.World, at: { x: number; y: number; z: number; yaw: number }, reach = 0.95): Wall | null {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  const cast = (x: number, y: number, z: number, yaw: number, length: number) => {
    ray.origin = { x, y: at.y + y, z };
    ray.dir = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
    return world.castRayAndGetNormal(ray, length, true, undefined, BLOCK_RAY_GROUPS);
  };
  let near: { d: number; yaw: number; nx: number; nz: number } | null = null;
  for (let i = 0; i < 8; i++) {
    const yaw = at.yaw + (i * Math.PI) / 4;
    const hit = cast(at.x, 1.2, at.z, yaw, reach);
    if (!hit || (near && hit.timeOfImpact >= near.d)) continue;
    near = { d: hit.timeOfImpact, yaw, nx: hit.normal.x, nz: hit.normal.z };
  }
  if (!near) return null;
  const size = Math.hypot(near.nx, near.nz);
  if (size < 0.9) return null;
  // Arah keluar tembok selalu menghadap pemain, dari sisi mana pun lembarannya dibuat.
  const sign = near.nx * Math.sin(near.yaw) + near.nz * Math.cos(near.yaw) > 0 ? -1 : 1;
  const out = Math.atan2(near.nx * sign, near.nz * sign);
  const [ox, oz] = [Math.sin(out), Math.cos(out)];
  const d = cast(at.x, 1.2, at.z, out + Math.PI, reach + 0.3)?.timeOfImpact;
  if (d === undefined) return null;
  const wall = { x: at.x - ox * d, z: at.z - oz * d, yaw: out };
  for (const side of [-0.3, 0.3]) for (const y of [0.45, 0.95, 1.5]) {
    const from = { x: wall.x + ox * 0.5 + oz * side, z: wall.z + oz * 0.5 - ox * side };
    const hit = cast(from.x, y, from.z, out + Math.PI, 0.6);
    if (!hit || Math.abs(hit.timeOfImpact - 0.5) > 0.035) return null;
  }
  return wall;
}

/** Tempat berdiri membelakangi tembok sebelum menyandarkan badan. */
export const leanSpot = (w: Wall) => ({ x: w.x + Math.sin(w.yaw) * STAND, z: w.z + Math.cos(w.yaw) * STAND });

/** Bersandar: punggung di tembok, satu telapak menekan tembok, tangan bersedekap. */
export class Lean implements Act {
  readonly script = null;
  readonly seated = 0;
  over = false;
  private time = 0;
  private going = false;
  /** Lengan dilepas dari sedekap saat memegang ponsel atau jajanan. */
  busy = false;
  private folded = 0;

  constructor(readonly wall: Wall, private readonly floor: number, private readonly done: (at: FootPose) => void) {}

  private get share(): number {
    const t = smooth(0, SECONDS, this.time);
    return this.going ? 1 - t : t;
  }

  get sunk(): number {
    return this.share * 0.2;
  }

  get free(): boolean {
    return !this.going && this.time > SECONDS;
  }

  offers(): Offer[] {
    return this.free ? [{ key: "E", text: "Berdiri", run: () => this.leave() }] : [];
  }

  leave(): void {
    if (!this.free) return;
    this.going = true;
    this.time = 0;
  }

  step(dt: number): void {
    this.time += dt;
    if (!this.going || this.time < SECONDS) return;
    this.over = true;
    this.done({ ...leanSpot(this.wall), y: this.floor, yaw: this.wall.yaw });
  }

  place(_: number, out: FootPose): void {
    const { wall } = this;
    const d = STAND + (REST - STAND) * this.share;
    Object.assign(out, { x: wall.x + Math.sin(wall.yaw) * d, y: this.floor, z: wall.z + Math.cos(wall.yaw) * d, yaw: wall.yaw });
  }

  pose(rig: PersonRig, dt: number): void {
    const { share } = this;
    this.folded += ((this.busy ? 0 : 1) - this.folded) * (1 - Math.exp(-7 * dt));
    rig.root.rotateX(-TILT * share);
    rig.root.updateMatrixWorld(true);
    // Dagu ditarik supaya kepalanya tetap memandang ke depan.
    rig.tilt("Neck", 0.06 * share, 0);
    const d = STAND + (REST - STAND) * share;
    const world = (left: number, y: number, ahead: number) => {
      const [sx, sz] = [Math.sin(this.wall.yaw), Math.cos(this.wall.yaw)];
      const out = d + ahead;
      return point.set(this.wall.x + sx * out + sz * left, this.floor + y, this.wall.z + sz * out - sx * left);
    };
    foot(rig, "L", world(0.1, 0.095, 0.06), share, [0.1, 0.2, 1]);
    foot(rig, "R", world(-0.09, 0.4, 0.13 - d), share, [0.12, 0.5, 1]);
    toes(rig, "L", [0.15, -0.5, 1], share);
    // Telapak kanan menekan tembok: jari menunjuk ke bawah.
    toes(rig, "R", [-0.1, -1, 0.35], share);
    const arms = share * this.folded;
    hand(rig, "L", local(rig, -0.12, 1.13, 0.2, point), arms, [0.75, -1, 0.15]);
    hand(rig, "R", local(rig, 0.13, 1.08, 0.245, point), arms, [0.75, -1, 0.2]);
  }
}
