import type RAPIER from "@dimforge/rapier3d-compat";
import { PROP_GROUPS, WALL_GROUPS } from "../../core/collisionGroups";
import type { FootPose, WalkInput } from "../Walker";
import courts from "./courts.json";

/** Satu lapangan basket di peta; `yaw` arah sumbu panjangnya. */
export interface CourtPlace {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
}
export const COURTS: CourtPlace[] = courts;

export const BALL = 0.12;
export const RIM = { y: 3.05, r: 0.23, inset: 1.6, board: 0.38, pole: 1.3 };
/** Lama menahan tombol yang pas, dan batasnya, detik. */
export const TIMING = { from: 0.35, to: 0.8, most: 1.3 };
const G = 9.81;
const DT = 1 / 60;
export interface Point {
  x: number;
  y: number;
  z: number;
}

/** Letak kedua ring, setinggi `floor`. */
export function hoops(c: CourtPlace, floor: number): Point[] {
  return [1, -1].map((s) => {
    const d = s * (c.length / 2 - RIM.inset);
    return { x: c.x + Math.sin(c.yaw) * d, y: floor + RIM.y, z: c.z + Math.cos(c.yaw) * d };
  });
}

/** Kecepatan awal supaya bola dari `from` jatuh tepat di `to`. */
export function loft(from: Point, to: Point): Point {
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  const top = Math.max(from.y, to.y) + 0.75 + far * 0.14;
  const up = Math.sqrt(2 * G * (top - from.y));
  const time = up / G + Math.sqrt((2 * (top - to.y)) / G);
  // Rapier menambah kecepatan dulu baru memindahkan; setengah langkah ini mengimbanginya.
  return { x: (to.x - from.x) / time, y: up + (G * DT) / 2, z: (to.z - from.z) / time };
}

/** Lapangan terdekat: bola, ring, dan hitungan masuk. Ada hanya selama pemain di sekitarnya. */
export class Court {
  readonly hoops: Point[];
  readonly body: RAPIER.RigidBody;
  holding = false;
  /** Lama tombol tembak ditahan; null bila tidak menembak. */
  charge: number | null = null;
  /** Lengan masih terulur sesudah melepas bola, detik. */
  follow = 0;
  /** Bagian pantulan saat menggiring, 0 di tangan dan 0,5 di lantai. */
  phase = 0;
  tries = 0;
  made = 0;
  streak = 0;
  readonly previous: Point;
  readonly current: Point;
  private readonly fixed: RAPIER.Collider[] = [];
  private flying = false;

  constructor(rapier: typeof RAPIER, private readonly world: RAPIER.World, readonly place: CourtPlace, readonly floor: number, private readonly random: () => number, private readonly onScore: () => void) {
    this.hoops = hoops(place, floor);
    const { yaw } = place;
    const turn = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    this.hoops.forEach((h, i) => {
      const s = i === 0 ? 1 : -1;
      const back = (d: number) => ({ x: h.x + Math.sin(yaw) * d * s, z: h.z + Math.cos(yaw) * d * s });
      const board = back(RIM.board);
      this.add(rapier.ColliderDesc.cuboid(0.9, 0.53, 0.02).setTranslation(board.x, h.y + 0.38, board.z).setRotation(turn).setRestitution(0.55).setCollisionGroups(PROP_GROUPS));
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        this.add(rapier.ColliderDesc.ball(0.018).setTranslation(h.x + Math.cos(a) * RIM.r, h.y, h.z + Math.sin(a) * RIM.r).setRestitution(0.35).setCollisionGroups(PROP_GROUPS));
      }
      const pole = back(RIM.pole);
      this.add(rapier.ColliderDesc.cylinder(1.6, 0.08).setTranslation(pole.x, floor + 1.6, pole.z).setCollisionGroups(WALL_GROUPS));
    });
    this.current = { x: place.x, y: floor + BALL + 0.01, z: place.z };
    this.previous = { ...this.current };
    this.body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(this.current.x, this.current.y, this.current.z).setCcdEnabled(true).setAngularDamping(0.8).setLinearDamping(0.04));
    // Pantulan bola mengalahkan lantai yang tidak memantul.
    world.createCollider(rapier.ColliderDesc.ball(BALL).setMass(0.6).setRestitution(0.76).setRestitutionCombineRule(rapier.CoefficientCombineRule.Max).setFriction(0.6).setCollisionGroups(PROP_GROUPS), this.body);
  }

  private add(desc: RAPIER.ColliderDesc): void {
    this.fixed.push(this.world.createCollider(desc));
  }

  distance(x: number, z: number): number {
    return Math.hypot(this.place.x - x, this.place.z - z);
  }

  near(at: Point): boolean {
    return !this.holding && Math.hypot(at.x - this.current.x, at.z - this.current.z) < 1.4 && this.current.y - at.y < 1.6;
  }

  grab(): void {
    this.holding = true;
    this.flying = false;
    this.phase = 0;
    this.body.setEnabled(false);
  }

  /** Lepaskan bola di letak tangan dengan kecepatan ini. */
  release(at: Point, v: Point): void {
    this.holding = false;
    this.charge = null;
    Object.assign(this.current, at);
    Object.assign(this.previous, at);
    this.body.setEnabled(true);
    this.body.setTranslation(at, true);
    this.body.setLinvel(v, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  drop(pose: FootPose): void {
    this.release(this.held(pose), { x: Math.sin(pose.yaw) * 0.6, y: 0, z: Math.cos(pose.yaw) * 0.6 });
  }

  /** Ring yang dituju: yang paling searah pandangan. */
  target(x: number, z: number, view: number): Point {
    const facing = (h: Point) => ((h.x - x) * Math.sin(view) + (h.z - z) * Math.cos(view)) / (Math.hypot(h.x - x, h.z - z) || 1);
    return facing(this.hoops[0]) >= facing(this.hoops[1]) ? this.hoops[0] : this.hoops[1];
  }

  /** Letak bola di ruang badan: x kiri, y atas, z depan. */
  inHand(): Point {
    if (this.charge !== null) {
      const t = Math.min(1, this.charge / 0.5);
      return { x: -0.06, y: 1.15 + 0.85 * t * t * (3 - 2 * t), z: 0.34 - 0.1 * t };
    }
    const drop = 1 - Math.abs(2 * this.phase - 1);
    return { x: -0.33, y: BALL + 0.8 * (1 - drop ** 1.7), z: 0.4 };
  }

  held(pose: FootPose): Point {
    const p = this.inHand();
    const [s, c] = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
    return { x: pose.x + c * p.x + s * p.z, y: pose.y + p.y, z: pose.z - s * p.x + c * p.z };
  }

  /** Baca tombol tembak dan jalankan giringan. Mengembalikan arah hadap yang diminta saat membidik. */
  steer(dt: number, input: WalkInput, pose: FootPose, view: number, speed: number, bounce: () => void): number | null {
    this.follow = Math.max(0, this.follow - dt);
    if (!this.holding) return null;
    const pressed = input.jump;
    input.jump = false;
    if (this.charge === null) {
      if (!pressed) {
        const before = this.phase;
        this.phase = (this.phase + dt / (speed > 2.5 ? 0.5 : 0.62)) % 1;
        if (before < 0.5 && this.phase >= 0.5) bounce();
        return null;
      }
      this.charge = 0;
    }
    input.x = input.y = 0;
    this.charge += dt;
    const hoop = this.target(pose.x, pose.z, view);
    if (pressed && this.charge < TIMING.most) return Math.atan2(hoop.x - pose.x, hoop.z - pose.z);
    this.shoot(hoop, pose);
    return null;
  }

  private shoot(hoop: Point, pose: FootPose): void {
    const held = this.charge ?? 0;
    this.charge = Math.max(held, 0.5);
    const from = this.held(pose);
    const far = Math.hypot(hoop.x - from.x, hoop.z - from.z);
    const off = Math.max(0, TIMING.from - held, held - TIMING.to);
    const spread = 0.02 + off * 1.5 + Math.max(0, far - 6.5) * 0.03;
    const wide = () => (this.random() + this.random() - 1) * 2 * spread;
    this.release(from, loft(from, { x: hoop.x + wide(), y: hoop.y, z: hoop.z + wide() }));
    this.follow = 0.5;
    this.flying = true;
    this.tries++;
  }

  afterStep(): void {
    if (this.holding) return;
    const { previous: a, current: b, floor, place } = this;
    Object.assign(a, b);
    const p = this.body.translation();
    Object.assign(b, { x: p.x, y: p.y, z: p.z });
    if (this.flying) {
      for (const h of this.hoops) {
        if (!(a.y > h.y && b.y <= h.y) || Math.hypot(b.x - h.x, b.z - h.z) > RIM.r - 0.03) continue;
        this.flying = false;
        this.made++;
        this.streak++;
        // Jaring menahan laju bola.
        const v = this.body.linvel();
        this.body.setLinvel({ x: v.x * 0.25, y: v.y * 0.55, z: v.z * 0.25 }, true);
        this.onScore();
        return;
      }
      if (b.y < floor + 0.3) {
        this.flying = false;
        this.streak = 0;
      }
    }
    if (b.y > floor - 1 && Math.hypot(b.x - place.x, b.z - place.z) < place.length / 2 + 14) return;
    // Bola yang menggelinding terlalu jauh kembali ke tengah lapangan.
    this.release({ x: place.x, y: floor + 0.5, z: place.z }, { x: 0, y: 0, z: 0 });
  }

  dispose(): void {
    for (const c of this.fixed) this.world.removeCollider(c, false);
    this.world.removeRigidBody(this.body);
  }
}
