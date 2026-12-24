import type RAPIER from "@dimforge/rapier3d-compat";
import { BLOCK_RAY_GROUPS, FEET_RAY_GROUPS } from "../core/collisionGroups";
import type { VehicleSim } from "../vehicle/VehicleSim";
import { WALK, Walker, wrapAngle, type FootPose, type WalkInput } from "./Walker";

/**
 * car: menyetir. leaving: turun. foot: bebas berjalan. approach: berjalan
 * sendiri ke pintu atau tempat duduk. boarding: naik dan duduk. act: badannya
 * dipandu kegiatan di `acts`, misalnya duduk di bangku atau menumpang angkot.
 */
export type PlayerMode = "car" | "leaving" | "foot" | "approach" | "boarding" | "act";

/** Kegiatan yang memandu badan pemain sampai `release` dipanggil. */
export interface Guide {
  /** 0 berdiri, 1 duduk. */
  readonly seated: number;
  step(dt: number): void;
  /** Letak akar badan untuk frame ini. */
  place(alpha: number, out: FootPose): void;
}

/** Ruang bebas saat berjalan memutari kendaraan. */
const AROUND = 0.55;
export const REACH = 4.2;
const LEAVE_SECONDS = 1.05;
const BOARD_SECONDS = 1.75;
const APPROACH_LIMIT = 6;
/** Mobil dianggap berhenti di bawah kecepatan ini, m/detik. */
const STOPPED = 0.7;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class OnFoot {
  mode: PlayerMode = "car";
  readonly walker: Walker;
  /** 0 tertutup, 1 terbuka. */
  door = 0;
  /** 0 berdiri, 1 duduk di kursi. */
  seated = 1;
  /** Pemain minta turun, mobil sedang direm sampai berhenti. */
  stopping = false;
  /** Bertambah setiap tangan meraih gagang pintu. */
  reaches = 0;
  readonly pose: FootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  guide: Guide | null = null;
  /** Diminta merendah; berlari atau naik kendaraan membatalkannya. */
  crouching = false;
  private time = 0;
  private doorTarget = 0;
  private exit: { x: number; z: number };
  private path: { x: number; z: number }[] = [];
  private readonly from: FootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Yang dilakukan setelah sampai di ujung `path`; null berarti naik kendaraan. */
  private arrival: { yaw: number; done: () => void } | null = null;

  constructor(private readonly rapier: typeof RAPIER, private readonly world: RAPIER.World, private ride: VehicleSim) {
    this.exit = ride.spec.stand;
    this.walker = new Walker(rapier, world);
  }

  /** Kendaraan yang sedang atau terakhir dinaiki. */
  get car(): VehicleSim {
    return this.ride;
  }

  /** Ganti kendaraan yang dituju; hanya berlaku saat pemain berdiri bebas. */
  choose(car: VehicleSim): void {
    if (this.ride === car) return;
    this.ride = car;
    this.door = this.doorTarget = 0;
  }

  get driving(): boolean {
    return this.mode === "car";
  }

  /** Pemain bisa menggerakkan kakinya. */
  get walking(): boolean {
    return this.mode === "foot" || this.mode === "approach";
  }

  /** Kembali ke kursi seketika, misalnya saat permainan diulang. */
  reset(): void {
    this.mode = "car";
    this.door = this.doorTarget = 0;
    this.seated = 1;
    this.stopping = false;
    this.walker.active = false;
    this.path = [];
    this.arrival = this.guide = null;
    this.crouching = false;
  }

  // ------------------------------------------------------------ kegiatan
  /** Berjalan sendiri ke titik ini, menghadap `yaw`, lalu jalankan `done`. Menggerakkan kaki membatalkannya. */
  walkTo(x: number, z: number, yaw: number, done: () => void): void {
    if (this.mode !== "foot") return;
    this.path = [{ x, z }];
    this.arrival = { yaw, done };
    this.crouching = false;
    this.mode = "approach";
    this.time = 0;
  }

  /** Serahkan badan ke satu kegiatan. */
  follow(guide: Guide): void {
    this.guide = guide;
    this.mode = "act";
    this.crouching = false;
    this.arrival = null;
    this.path = [];
    this.walker.active = false;
  }

  /** Kegiatannya selesai; pemain berdiri di titik ini. */
  release(at: FootPose): void {
    this.guide = null;
    this.mode = "foot";
    this.seated = 0;
    this.walker.active = true;
    this.walker.place(at.x, at.y, at.z, at.yaw);
  }

  private get yaw(): number {
    const { qx, qy, qz, qw } = this.car.current;
    return Math.atan2(2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy));
  }

  private toWorld(x: number, z: number): { x: number; z: number } {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return { x: this.car.current.x + c * x + s * z, z: this.car.current.z - s * x + c * z };
  }

  ground(x: number, z: number, above: number): number {
    const ray = new this.rapier.Ray({ x, y: above, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, 4, true, undefined, FEET_RAY_GROUPS);
    return hit ? above - hit.timeOfImpact : 0;
  }

  /** Ada ruang berdiri di samping pintu dan tidak ada tembok di antaranya. */
  private free(spot: { x: number; z: number }): boolean {
    const inside = this.toWorld(0, spot.z);
    const at = this.toWorld(spot.x, spot.z);
    const dx = at.x - inside.x;
    const dz = at.z - inside.z;
    const length = Math.hypot(dx, dz);
    const ray = new this.rapier.Ray({ x: inside.x, y: this.car.current.y + 0.5, z: inside.z }, { x: dx / length, y: 0, z: dz / length });
    return !this.world.castRay(ray, length + WALK.radius + 0.08, true, undefined, BLOCK_RAY_GROUPS);
  }

  /** Mulai turun. Mengembalikan alasan bila tidak bisa. */
  leave(): string | null {
    if (this.mode !== "car") return null;
    if (this.car.upright < 0.7) return "Kendaraan masih miring";
    if (Math.abs(this.car.speed) > STOPPED) {
      this.stopping = !this.stopping;
      return null;
    }
    this.stopping = false;
    const { stand, standOther, door } = this.car.spec;
    const exit = [stand, standOther].find((s) => this.free(s));
    if (!exit) return "Sisi kendaraan terhalang. Majukan sedikit.";
    this.exit = exit;
    this.mode = "leaving";
    this.time = 0;
    // Hanya pintu pengemudi yang punya engsel di model; dari sisi lain pemain bergeser keluar.
    this.doorTarget = door && exit === stand ? 1 : 0;
    return null;
  }

  /** Jarak pemain ke badan kendaraan. */
  get distanceToCar(): number {
    return this.distanceTo(this.car);
  }

  distanceTo(car: VehicleSim): number {
    const { size } = car.spec;
    const p = local(car, this.walker.current.x, this.walker.current.z);
    return Math.hypot(Math.max(0, Math.abs(p.x) - size.w / 2), Math.max(0, Math.abs(p.z - size.z) - size.l / 2));
  }

  get canBoard(): boolean {
    return this.mode === "foot" && this.distanceToCar < REACH && this.car.upright > 0.7 && this.walker.grounded;
  }

  /** Berjalan memutari mobil ke pintu kanan, lalu naik. */
  board(): boolean {
    if (this.mode === "approach") {
      this.mode = "foot";
      return false;
    }
    if (!this.canBoard) return false;
    const { stand, size } = this.car.spec;
    const p = local(this.car, this.walker.current.x, this.walker.current.z);
    const side = Math.sign(stand.x);
    const corner = { x: size.w / 2 + AROUND, z: size.l / 2 + AROUND };
    const path: { x: number; z: number }[] = [];
    if (p.x * side < Math.abs(stand.x) - 0.27) {
      const end = Math.abs(p.z - corner.z) < Math.abs(p.z + corner.z) ? corner.z : -corner.z;
      if (Math.abs(p.z) < corner.z - 0.3) path.push({ x: -side * Math.max(corner.x, -side * p.x), z: end });
      path.push({ x: side * corner.x, z: end });
    }
    this.path = [...path, stand].map((q) => this.toWorld(q.x, q.z));
    this.arrival = null;
    this.crouching = false;
    this.mode = "approach";
    this.time = 0;
    return true;
  }

  /** Satu langkah tetap; dipanggil sebelum dunia fisika maju. */
  beforeStep(dt: number, input: WalkInput, heading: number): void {
    this.door += Math.sign(this.doorTarget - this.door) * Math.min(Math.abs(this.doorTarget - this.door), dt / 0.36);
    this.time += dt;
    if (this.mode === "car" && this.stopping && Math.abs(this.car.speed) <= STOPPED) {
      this.leave();
      return;
    }
    if (this.mode === "foot") {
      if (input.run && Math.hypot(input.x, input.y) > 0.3) this.crouching = false;
      this.walker.beforeStep(dt, { ...input, crouch: this.crouching }, heading);
    } else if (this.mode === "act") this.guide!.step(dt);
    else if (this.mode === "approach") this.stepApproach(dt, input);
  }

  private stepApproach(dt: number, input: WalkInput): void {
    if (Math.hypot(input.x, input.y) > 0.3 || this.time > APPROACH_LIMIT + this.car.spec.size.l * 0.8) {
      this.mode = "foot";
      this.arrival = null;
      return;
    }
    const { x, z } = this.walker.current;
    let target = this.path[0];
    if (this.path.length > 1 && Math.hypot(target.x - x, target.z - z) < 0.45) {
      this.path.shift();
      target = this.path[0];
    }
    const gap = Math.hypot(target.x - x, target.z - z);
    if (this.arrival) {
      this.stepArrival(dt, this.arrival, target, gap);
      return;
    }
    if (this.path.length === 1 && gap < 0.3) {
      this.mode = "boarding";
      this.time = 0;
      if (this.car.spec.door) {
        this.doorTarget = 1;
        this.reaches++;
      }
      Object.assign(this.from, this.walker.current);
      this.walker.active = false;
      return;
    }
    const hurry = gap > 2.2 || this.path.length > 1;
    this.walker.beforeStep(dt, { x: 0, y: hurry ? 1 : 0.95, run: hurry && gap > 3, jump: false }, Math.atan2(target.x - x, target.z - z));
  }

  /** Melangkah sampai titiknya, lalu berputar di tempat ke arah yang diminta. */
  private stepArrival(dt: number, { yaw, done }: { yaw: number; done: () => void }, target: { x: number; z: number }, gap: number): void {
    const { walker } = this;
    if (gap > 0.14 && this.time < 4) {
      const size = Math.min(0.95, 0.4 + gap);
      walker.beforeStep(dt, { x: 0, y: size, run: false, jump: false }, Math.atan2(target.x - walker.current.x, target.z - walker.current.z));
      return;
    }
    this.path = [{ ...walker.current }];
    walker.face(yaw);
    walker.beforeStep(dt, { x: 0, y: 0, run: false, jump: false }, yaw);
    if (Math.abs(wrapAngle(yaw - walker.current.yaw)) > 0.12 || walker.speed > 0.1) return;
    this.arrival = null;
    this.mode = "foot";
    done();
  }

  afterStep(): void {
    if (this.walking) {
      this.walker.afterStep();
      this.seated = 0;
      return;
    }
    if (this.mode === "leaving") {
      if (this.time < LEAVE_SECONDS) return;
      const at = this.placeAt(this.exit, Math.sign(this.exit.x), 1);
      this.walker.active = true;
      this.walker.place(at.x, at.y, at.z, at.yaw);
      this.mode = "foot";
      this.seated = 0;
      this.doorTarget = 0;
    } else if (this.mode === "boarding") {
      if (this.time > 1.3) this.doorTarget = 0;
      if (this.time < BOARD_SECONDS) return;
      this.mode = "car";
      this.seated = 1;
    }
  }

  /** Pose di antara kursi (0) dan samping pintu (1). */
  private placeAt(stand: { x: number; z: number }, side: number, t: number): FootPose {
    const { seat } = this.car.spec;
    const p = this.toWorld(seat.x + (stand.x - seat.x) * t, seat.z + (stand.z - seat.z) * t);
    const foot = this.ground(p.x, p.z, this.car.current.y + 0.9);
    // Badan menghadap keluar saat berdiri, dan ke depan saat duduk.
    return { x: p.x, y: foot, z: p.z, yaw: wrapAngle(this.yaw + side * 0.95 * smooth(0.15, 0.8, t)) };
  }

  /** Pose tampil untuk frame ini, termasuk gerak naik dan turun mobil. */
  view(alpha: number): FootPose {
    const out = this.pose;
    if (this.walking) {
      const { previous: a, current: b } = this.walker;
      out.x = a.x + (b.x - a.x) * alpha;
      out.y = a.y + (b.y - a.y) * alpha;
      out.z = a.z + (b.z - a.z) * alpha;
      out.yaw = wrapAngle(a.yaw + wrapAngle(b.yaw - a.yaw) * alpha);
      return out;
    }
    if (this.mode === "act") {
      this.guide!.place(alpha, out);
      this.seated = this.guide!.seated;
      return out;
    }
    if (this.mode === "car") {
      // Di kursi, pemain menempel pada mobil; tinggi tanah tidak dipakai.
      this.seated = 1;
      const { seat } = this.car.spec;
      return Object.assign(out, this.toWorld(seat.x, seat.z), { y: 0, yaw: this.yaw });
    }
    if (this.mode === "leaving") {
      const t = smooth(0.32, LEAVE_SECONDS, this.time);
      this.seated = 1 - smooth(0.36, LEAVE_SECONDS - 0.05, this.time);
      return Object.assign(out, this.placeAt(this.exit, Math.sign(this.exit.x), t));
    }
    const t = 1 - smooth(0.5, 1.3, this.time);
    this.seated = smooth(0.6, 1.35, this.time);
    const { stand } = this.car.spec;
    const seat = this.placeAt(stand, -Math.sign(stand.x), t);
    // Dari tempat berhenti berjalan ke posisi meraih gagang pintu.
    const settle = 1 - smooth(0, 0.3, this.time);
    out.x = seat.x + (this.from.x - seat.x) * settle;
    out.y = seat.y + (this.from.y - seat.y) * settle;
    out.z = seat.z + (this.from.z - seat.z) * settle;
    out.yaw = wrapAngle(seat.yaw + wrapAngle(this.from.yaw - seat.yaw) * settle);
    return out;
  }

  /** Laju kaki untuk animasi. */
  get stride(): number {
    return this.walking ? this.walker.pace : 0;
  }

  dispose(): void {
    this.walker.dispose();
  }
}

/** Titik dunia dalam koordinat kendaraan: +X kiri, +Z depan. */
function local(car: VehicleSim, x: number, z: number): { x: number; z: number } {
  const { current } = car;
  const yaw = Math.atan2(2 * (current.qx * current.qz + current.qw * current.qy), 1 - 2 * (current.qx * current.qx + current.qy * current.qy));
  const dx = x - current.x;
  const dz = z - current.z;
  return { x: Math.cos(yaw) * dx - Math.sin(yaw) * dz, z: Math.sin(yaw) * dx + Math.cos(yaw) * dz };
}
