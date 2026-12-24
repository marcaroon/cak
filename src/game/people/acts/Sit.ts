import * as THREE from "three";
import type { MotionName, MotionSet } from "../motion";
import type { PersonRig } from "../PersonRig";
import type { FootPose } from "../Walker";
import { smooth, trailAt, type Act, type Offer } from "./Act";
import { foot } from "./poses";
import type { Spot } from "./spots";

/** Tinggi dudukan di klip duduk, meter. */
const CLIP_SEAT = 0.46;
/** Bagian klip yang dipakai (detik) dan kecepatan putarnya. */
const DOWN = { until: 2.05, rate: 1.35, reach: 0.46 };
const UP = { from: 0.55, until: 2.15, rate: 1.35, reach: 0.42 };
/** Tanpa klip, atau bila datang dari belakang bangku: badan langsung direndahkan. */
const PLAIN = 0.95;
const FADE = 0.28;
const ANKLE = new THREE.Vector3();

/** Duduk di bangku, halte, atau kursi plastik; berdiri lagi begitu kakinya digerakkan. */
export class Sit implements Act {
  over = false;
  script: { name: MotionName; time: number; weight: number } | null = null;
  private phase: "down" | "rest" | "up" = "down";
  private time = 0;
  private readonly floor: number;
  /** Jarak dari titik berdiri ke titik duduk, searah hadapnya; negatif bila datang dari belakang. */
  private readonly gap: number;
  private readonly plain: boolean;
  private readonly from: FootPose;

  constructor(readonly spot: Spot, at: FootPose, private readonly motions: MotionSet | null, private readonly done: (at: FootPose) => void) {
    this.from = { ...at };
    this.floor = at.y;
    this.gap = (at.x - spot.x) * Math.sin(spot.yaw) + (at.z - spot.z) * Math.cos(spot.yaw);
    this.plain = spot.b > 0 || !motions?.sitDownChair || !motions.standUpChair;
  }

  get seated(): number {
    if (this.phase === "rest") return 1;
    if (this.plain) return this.phase === "down" ? smooth(0.1, PLAIN, this.time) : 1 - smooth(0.05, PLAIN, this.time);
    // Pose duduk berada di balik klipnya, jadi peralihannya tidak pernah melewati pose berdiri.
    return (this.phase === "down") === (this.time > FADE) ? 1 : 0;
  }

  get sunk(): number {
    if (this.phase === "rest") return 1;
    const t = smooth(0.2, 1.4, this.time);
    return this.phase === "down" ? t : 1 - t;
  }

  get free(): boolean {
    return this.phase === "rest";
  }

  /** Seberapa jauh badan sudah berpindah ke kursi, 0 sampai 1. */
  private get share(): number {
    if (this.phase === "rest") return 1;
    if (this.plain) return this.phase === "down" ? smooth(0, PLAIN, this.time) : 1 - smooth(0, PLAIN, this.time);
    if (this.phase === "down") return Math.min(1, Math.abs(trailAt(this.motions, "sitDownChair", this.time * DOWN.rate)) / DOWN.reach);
    const start = trailAt(this.motions, "standUpChair", UP.from);
    return 1 - Math.min(1, Math.abs(trailAt(this.motions, "standUpChair", UP.from + this.time * UP.rate) - start) / UP.reach);
  }

  offers(): Offer[] {
    return this.phase === "rest" ? [{ key: "E", text: "Berdiri", run: () => this.leave() }] : [];
  }

  leave(): void {
    if (this.phase !== "rest") return;
    this.phase = "up";
    this.time = 0;
  }

  step(dt: number): void {
    this.time += dt;
    if (this.plain) {
      this.script = null;
      if (this.phase !== "rest" && this.time > PLAIN) this.finish();
      return;
    }
    if (this.phase === "down") {
      const clip = this.time * DOWN.rate;
      const end = DOWN.until / DOWN.rate;
      this.script = { name: "sitDownChair", time: Math.min(clip, DOWN.until), weight: Math.min(smooth(0, FADE, this.time), 1 - smooth(end - FADE, end, this.time)) };
      if (this.time > end) this.finish();
    } else if (this.phase === "up") {
      const end = (UP.until - UP.from) / UP.rate;
      this.script = { name: "standUpChair", time: UP.from + this.time * UP.rate, weight: Math.min(smooth(0, FADE, this.time), 1 - smooth(end - FADE, end, this.time)) };
      if (this.time > end) this.finish();
    } else this.script = null;
  }

  private finish(): void {
    if (this.phase === "down") {
      this.phase = "rest";
      this.script = null;
      return;
    }
    this.over = true;
    this.script = null;
    const { spot } = this;
    // Berdiri lagi di titik yang tadi, atau di depan kursinya.
    this.done({ x: this.from.x, y: this.floor, z: this.from.z, yaw: spot.yaw });
  }

  place(_: number, out: FootPose): void {
    const { spot, from, share } = this;
    // Titik berdiri bisa sedikit melenceng ke samping; dibetulkan sambil duduk.
    const side = { x: from.x - spot.x - Math.sin(spot.yaw) * this.gap, z: from.z - spot.z - Math.cos(spot.yaw) * this.gap };
    const left = 1 - share;
    out.x = spot.x + Math.sin(spot.yaw) * this.gap * left + side.x * left;
    out.z = spot.z + Math.cos(spot.yaw) * this.gap * left + side.z * left;
    out.y = this.floor + (spot.a - CLIP_SEAT) * share;
    out.yaw = spot.yaw;
  }

  pose(rig: PersonRig): void {
    const lift = (CLIP_SEAT - this.spot.a) * this.share;
    if (Math.abs(lift) < 0.004) return;
    // Badannya mengikuti tinggi kursi, telapaknya tetap di lantai.
    for (const side of ["L", "R"] as const) {
      ANKLE.setFromMatrixPosition(rig.bone(`${side}Foot`).matrixWorld);
      ANKLE.y += lift;
      foot(rig, side, ANKLE, 1, [0.1, 0.8, 1]);
    }
  }
}
