import type { Actor, Traffic } from "../../traffic/Traffic";
import { SPECS } from "../../vehicle/config";
import { wrapAngle, type FootPose } from "../Walker";
import { smooth, type Act, type Offer } from "./Act";

/** Tinggi panggul di klip duduk, dari telapak kaki. */
const CHAIR_HIP = 0.59;

/** Cara menumpang satu jenis kendaraan umum. Koordinat kendaraan: +X kiri, +Z depan. */
export interface Service {
  name: string;
  fare: number;
  /** Panggul penumpang, dan arah duduknya terhadap arah laju. */
  seat: { x: number; y: number; z: number; yaw: number };
  /** Titik naik, dari tepi kiri badan kendaraan. */
  door: { out: number; z: number };
  /** Pengali jarak kamera. */
  camera: number;
}

/**
 * Becak dibuat K14; begitu jenisnya ada di lalu lintas, baris di bawah ini
 * langsung berlaku. Ongkosnya taksiran untuk jarak dekat.
 */
export const SERVICES: Record<string, Service> = {
  angkot: { name: "angkot", fare: 5_000, seat: { x: -0.36, y: 0.66, z: -0.75, yaw: Math.PI / 2 }, door: { out: 0.45, z: -0.35 }, camera: 1.75 },
  becak: { name: "becak", fare: 10_000, seat: { x: 0, y: 0.72, z: 0.52, yaw: 0 }, door: { out: 0.5, z: 0.9 }, camera: 1.35 },
};

const SECONDS = 1.15;

/** Titik di samping kendaraan tempat penumpang naik dan turun. */
export function doorOf(a: Actor, service: Service): { x: number; z: number; yaw: number } {
  const [s, c] = [Math.sin(a.yaw), Math.cos(a.yaw)];
  const { size } = SPECS[a.kind];
  const [left, ahead] = [size.w / 2 + service.door.out, service.door.z];
  return { x: a.current.x + c * left + s * ahead, z: a.current.z - s * left + c * ahead, yaw: wrapAngle(a.yaw - Math.PI / 2) };
}

/** Menumpang: naik, duduk selama jalan, lalu turun di tepi kiri. */
export class Ride implements Act {
  readonly script = null;
  over = false;
  private phase: "in" | "aboard" | "asked" | "out" = "in";
  private time = 0;
  private readonly from: FootPose;
  private readonly exit: FootPose = { x: 0, y: 0, z: 0, yaw: 0 };

  constructor(
    readonly actor: Actor,
    readonly service: Service,
    private readonly traffic: Traffic,
    at: FootPose,
    private readonly ground: (x: number, z: number) => number,
    private readonly onAsk: () => void,
    private readonly done: (at: FootPose) => void,
  ) {
    this.from = { ...at };
  }

  /** 0 di luar, 1 di kursi. */
  private get share(): number {
    if (this.phase === "in") return smooth(0, SECONDS, this.time);
    return this.phase === "out" ? 1 - smooth(0, SECONDS, this.time) : 1;
  }

  get seated(): number {
    if (this.phase === "in") return smooth(0.3, SECONDS, this.time);
    return this.phase === "out" ? 1 - smooth(0.1, SECONDS * 0.8, this.time) : 1;
  }

  get sunk(): number {
    return 0;
  }

  get free(): boolean {
    return this.phase === "aboard" || this.phase === "asked";
  }

  get moving(): boolean {
    return this.phase === "aboard" || this.phase === "asked";
  }

  offers(): Offer[] {
    return this.phase === "aboard" ? [{ key: "F", text: "Kiri! Turun", run: () => this.leave() }] : [];
  }

  leave(): void {
    if (this.phase !== "aboard") return;
    this.phase = "asked";
    const { x, z } = this.traffic.nextStop(this.actor, 9);
    this.traffic.call(this.actor, x, z, true);
    this.onAsk();
  }

  step(dt: number): void {
    const { actor, traffic } = this;
    this.time += dt;
    if (this.phase === "in" && this.time > SECONDS) {
      this.phase = "aboard";
      traffic.resume(actor, true);
    }
    const mover = traffic.movers.find((m) => m === actor);
    const wrecked = !mover || actor.state !== "drive" || mover.ended;
    if (this.moving && (wrecked || (this.phase === "asked" && (actor.speed < 0.12 || mover.hail?.missed)))) {
      // Titiknya terlewat karena macet atau berbelok: minta lagi sedikit di depan.
      if (!wrecked && actor.speed >= 0.12) {
        const next = traffic.nextStop(actor, 9);
        traffic.call(actor, next.x, next.z, true);
        return;
      }
      if (wrecked && Math.hypot(actor.current.x - actor.previous.x, actor.current.z - actor.previous.z) > 0.01) return;
      this.phase = "out";
      this.time = 0;
    }
    if (this.phase !== "out" || this.time < SECONDS) return;
    this.over = true;
    this.place(1, this.exit);
    this.done(this.exit);
    traffic.resume(actor, false);
  }

  /** Letak kendaraan di antara dua langkah fisika. */
  carriage(alpha: number): FootPose {
    const { previous: a, current: b, yaw } = this.actor;
    return { x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha, z: a.z + (b.z - a.z) * alpha, yaw };
  }

  place(alpha: number, out: FootPose): void {
    const at = this.carriage(alpha);
    const { seat } = this.service;
    const [s, c] = [Math.sin(at.yaw), Math.cos(at.yaw)];
    const inside = { x: at.x + c * seat.x + s * seat.z, y: at.y + seat.y - CHAIR_HIP, z: at.z - s * seat.x + c * seat.z, yaw: wrapAngle(at.yaw + seat.yaw) };
    const { share } = this;
    if (share >= 1) {
      Object.assign(out, inside);
      return;
    }
    const door = doorOf(this.actor, this.service);
    const outside = this.phase === "in" ? this.from : { ...door, y: this.ground(door.x, door.z), yaw: wrapAngle(door.yaw + Math.PI) };
    out.x = outside.x + (inside.x - outside.x) * share;
    out.z = outside.z + (inside.z - outside.z) * share;
    // Naik ke lantai kendaraan lebih dulu, baru duduk.
    out.y = outside.y + (inside.y - outside.y) * smooth(0, 0.6, share) + Math.sin(share * Math.PI) * 0.16;
    out.yaw = wrapAngle(outside.yaw + wrapAngle(inside.yaw - outside.yaw) * smooth(0.35, 1, share));
  }

  pose(): void {
    // Klip duduk sudah cukup; tidak ada setir yang dipegang.
  }
}
