import type RAPIER from "@dimforge/rapier3d-compat";
import { FEET_RAY_GROUPS, PERSON_GROUPS } from "../core/collisionGroups";
import { swivel } from "./swivel";
import { findVault, vaultAt, type Vault } from "./vault";

export interface WalkInput {
  /** Arah layar: x kanan, y maju. Panjang 0 sampai 1. */
  x: number;
  y: number;
  run: boolean;
  jump: boolean;
  /** Lari sekencang mungkin; hanya berlaku bersama `run`. */
  sprint?: boolean;
  crouch?: boolean;
}

export interface FootPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const WALK = { walk: 1.65, run: 4.3, sprint: 6.3, crouch: 1.05, jump: 3.5, gravity: 11, radius: 0.27, height: 1.76 } as const;
const HALF = WALK.height / 2 - WALK.radius;
const SKIN = 0.02;
/** Terangkat kurang dari ini berarti geseran hitungan, bukan pijakan sungguhan. */
const DRIFT = 0.045;
/** Percepatan kaki, m/detik²: berlari boleh lebih kasar daripada berjalan. */
const PUSH = { walk: 6, run: 9, sprint: 5, brake: 6.5, brakeRun: 10 };
/** Naik tangga lebih pelan: laju yang tersisa per meter naik, dan paling sedikit sebesar ini. */
const CLIMB = { slow: 0.75, least: 0.6, over: 0.7 };
/** Anak tangga setinggi `low` sampai `high` dinaiki sekali langkah; badan maju `reach` sambil naik `rate` m/detik. */
const STAIR = { low: 0.005, high: 0.33, reach: 0.1, rate: 1.9 };
/** Bagian langkah yang harus mengarah ke rintangan sebelum dianggap hendak dinaiki; di bawahnya hanya menyusuri. */
const GRAZE = 0.3;
/** Putaran badan: laju tertinggi (rad/detik) dan percepatannya. */
const TURN = { still: 7.5, moving: 5.6, face: 4.2, push: 55 };

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

/** Badan pemain saat berjalan kaki: kapsul kinematik yang naik trotoar dan tertahan tembok serta mobil. */
export class Walker {
  readonly previous: FootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  readonly current: FootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  speed = 0;
  /** Laju yang benar-benar terjadi, dihaluskan; nol saat mendorong tembok. Dipakai langkah kaki. */
  pace = 0;
  vx = 0;
  vz = 0;
  grounded = true;
  /** Laju putar badan dan sisa putaran menuju arah tujuan. */
  spin = 0;
  turn = 0;
  /** Laju yang diminta dan rem yang dipakai; penampil memilih gerak mulai dan berhenti darinya. */
  readonly wish = { speed: 0, brake: PUSH.brake };
  /** Badan sedang direndahkan. */
  crouched = false;
  /** Pagar yang sedang dilangkahi; null bila kaki di tanah. */
  vault: Vault | null = null;
  /** Kemiringan jalan yang dilalui, meter naik per meter maju, dihaluskan sejauh satu langkah. */
  climb = 0;
  private stair: { from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; time: number; seconds: number } | null = null;
  private vy = 0;
  private jumpHeld = false;
  private wanted: number | null = null;
  private airTime = 0;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly ray: RAPIER.Ray;

  constructor(private readonly rapier: typeof RAPIER, private readonly world: RAPIER.World) {
    this.body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
    this.collider = world.createCollider(rapier.ColliderDesc.capsule(HALF, WALK.radius).setCollisionGroups(PERSON_GROUPS).setFriction(0), this.body);
    this.controller = world.createCharacterController(SKIN);
    this.controller.enableAutostep(0.32, 0.12, false);
    this.controller.enableSnapToGround(0.3);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.active = false;
  }

  /** Saat di dalam mobil, badan ini tidak ikut simulasi. */
  set active(on: boolean) {
    this.body.setEnabled(on);
  }

  get active(): boolean {
    return this.body.isEnabled();
  }

  place(x: number, y: number, z: number, yaw: number): void {
    Object.assign(this.current, { x, y, z, yaw });
    Object.assign(this.previous, this.current);
    this.speed = this.pace = this.vx = this.vz = this.vy = this.spin = this.turn = 0;
    this.grounded = true;
    this.airTime = this.climb = 0;
    this.crouched = false;
    this.vault = this.stair = null;
    this.wanted = null;
    this.body.setTranslation({ x, y: y + WALK.height / 2 + SKIN, z }, false);
  }

  /** Putar badan perlahan ke arah ini sampai pemain melangkah lagi. */
  face(yaw: number): void {
    this.wanted = yaw;
  }

  /** `heading` adalah arah pandang kamera; gerak mengikuti layar. */
  beforeStep(dt: number, input: WalkInput, heading: number): void {
    const size = Math.min(1, Math.hypot(input.x, input.y));
    this.crouched = !!input.crouch && this.grounded;
    const gait = this.crouched ? WALK.crouch : !input.run ? WALK.walk : input.sprint ? WALK.sprint : WALK.run;
    const top = size > 0.05 ? gait * Math.max(0.45, size) * Math.max(CLIMB.least, 1 - Math.max(0, this.climb) * CLIMB.slow) : 0;
    this.previous.yaw = this.current.yaw;
    if (this.vault) {
      this.stepVault(dt, this.vault);
      this.jumpHeld = input.jump;
      return;
    }
    const rushed = this.speed > WALK.walk + 0.3;
    // Rem lari tetap dipakai sampai berhenti, supaya jarak henti bisa ditaksir sejak awal.
    if (top > 0) this.wish.brake = rushed ? PUSH.brakeRun : PUSH.brake;
    this.wish.speed = top;
    if (top > 0) {
      this.wanted = null;
      const wish = heading - Math.atan2(input.x, input.y);
      const turn = wrapAngle(wish - this.current.yaw);
      const sharp = Math.abs(turn);
      // Berbalik arah saat berlari: menapak dan mengerem dulu, baru berputar.
      const plant = this.speed > 2 && sharp > 2 ? 0.3 : 1;
      this.rotate(dt, turn, (this.speed < 0.8 ? TURN.still : TURN.moving) * plant);
      // Dari diam, badan berputar di tempat sampai kira-kira menghadap tujuan.
      const goal = sharp > 1.1 && this.speed < 0.7 ? 0 : top * Math.max(0.15, Math.cos(turn));
      const push = goal > this.speed ? (this.speed > WALK.run - 0.2 ? PUSH.sprint : input.run ? PUSH.run : PUSH.walk) : rushed ? PUSH.brakeRun : PUSH.brake;
      this.speed = approach(this.speed, goal, (this.grounded ? push : 3) * dt);
    } else {
      this.speed = approach(this.speed, 0, (this.grounded ? this.wish.brake : 2) * dt);
      this.rotate(dt, this.wanted === null ? 0 : wrapAngle(this.wanted - this.current.yaw), TURN.face);
    }

    if (this.stair) {
      this.stepStair(dt, this.stair);
      this.jumpHeld = input.jump;
      return;
    }
    if (input.jump && !this.jumpHeld && this.grounded) {
      // Pagar rendah di depan dilangkahi; selain itu melompat biasa.
      const vault = size > 0.05 || this.speed > 0.3 ? this.overcome() : null;
      if (vault) {
        this.vault = vault;
        this.jumpHeld = true;
        this.stepVault(dt, vault);
        return;
      }
      this.vy = WALK.jump;
      this.grounded = false;
    }
    this.jumpHeld = input.jump;
    this.vy = this.grounded ? -1.2 : Math.max(-20, this.vy - WALK.gravity * dt);

    const { yaw } = this.current;
    const wish = { x: Math.sin(yaw) * this.speed * dt, y: this.vy * dt, z: Math.cos(yaw) * this.speed * dt };
    if (this.vy > 0) this.controller.disableSnapToGround();
    else this.controller.enableSnapToGround(0.3);
    this.controller.computeColliderMovement(this.collider, wish, undefined, PERSON_GROUPS);
    const m = this.controller.computedMovement();
    const p = this.body.translation();
    if (this.grounded && top > 0) {
      const into = this.against(p, wish, m);
      this.stair = into && this.riser(p, into.x, into.z);
      if (!this.stair && Math.hypot(m.x, m.z) < Math.hypot(wish.x, wish.z) * 0.5) this.stair = this.riser(p, Math.sin(yaw), Math.cos(yaw));
      if (this.stair) {
        this.stepStair(dt, this.stair);
        return;
      }
    }
    const next = { x: p.x + m.x, y: p.y + m.y, z: p.z + m.z };
    // Lantai kota berukuran kilometer sehingga geseran kapsul bisa meleset beberapa milimeter
    // tiap langkah, menumpuk, lalu tersangkut; sinar ke bawah menjaga telapak tetap di permukaan.
    this.ray.origin = { x: next.x, y: next.y, z: next.z };
    const hit = this.world.castRay(this.ray, WALK.height, true, undefined, FEET_RAY_GROUPS);
    if (hit) {
      const gap = hit.timeOfImpact - WALK.height / 2 - SKIN;
      // Di tepi trotoar kapsul memang lebih tinggi daripada tanah di tengahnya; itu dibiarkan.
      if (gap < 0 || (gap < DRIFT && this.vy <= 0)) next.y -= gap;
    }
    this.body.setNextKinematicTranslation(next);
    // Di bibir trotoar Rapier menjawab melayang, padahal badan tertahan di sana. Bila dipercaya,
    // laju jatuhnya terus menumpuk di tempat dan menghapus gerak maju.
    const held = this.vy < 0 && m.y > wish.y * 0.4;
    const onGround = held || this.controller.computedGrounded();
    this.airTime = onGround ? 0 : this.airTime + dt;
    if (this.vy > 0 && m.y < wish.y * 0.4) this.vy = 0;
    this.grounded = onGround && this.vy <= 0;
    this.vx = m.x / dt;
    this.vz = m.z / dt;
    const real = Math.hypot(this.vx, this.vz);
    this.speed = Math.min(this.speed, real + 0.6);
    this.pace += (Math.min(this.speed, real) - this.pace) * (1 - Math.exp(-28 * dt));
    if (this.pace < 0.01) this.pace = 0;
    this.sense(m.y, real * dt);
  }

  /** Kemiringan dirata-rata menurut jarak, jadi satu anak tangga tidak menghentikan langkah. */
  private sense(rise: number, run: number): void {
    if (this.grounded) this.climb += (rise - this.climb * run) / CLIMB.over;
    this.climb = Math.min(0.9, Math.max(-0.9, this.climb));
  }

  /**
   * Arah ke rintangan yang menahan langkah; null bila bebas atau hanya menyerempet. Saat melangkah
   * serong, titik searah badan masih jatuh di aspal walaupun kakinya sudah menyentuh kerb.
   */
  private against(p: RAPIER.Vector, wish: RAPIER.Vector, m: RAPIER.Vector): { x: number; z: number } | null {
    let most = Math.hypot(wish.x, wish.z) * GRAZE;
    let into: { x: number; z: number } | null = null;
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const hit = this.controller.computedCollision(i);
      if (!hit) continue;
      const x = hit.witness1.x - hit.translationDeltaApplied.x - p.x;
      const z = hit.witness1.z - hit.translationDeltaApplied.z - p.z;
      const far = Math.hypot(x, z);
      // Sentuhan dengan lantai di bawah kaki. Normalnya sering keliru, jadi yang dipakai letak titiknya.
      if (far < 0.05) continue;
      const push = (x * wish.x + z * wish.z) / far;
      if (push <= most || (x * m.x + z * m.z) / far > push * 0.5) continue;
      most = push;
      into = { x: x / far, z: z / far };
    }
    return into;
  }

  /** Anak tangga yang menahan kaki di arah ini. Pengendali bawaan hanya menaikinya bila lajunya cukup kencang. */
  private riser(p: RAPIER.Vector, dx: number, dz: number): Walker["stair"] {
    const feet = p.y - WALK.height / 2 - SKIN;
    const ahead = WALK.radius + 0.06;
    this.ray.origin = { x: p.x + dx * ahead, y: feet + STAIR.high + 0.02, z: p.z + dz * ahead };
    const hit = this.world.castRay(this.ray, STAIR.high + 0.02 - STAIR.low, true, undefined, FEET_RAY_GROUPS);
    if (!hit || hit.timeOfImpact < 0.005) return null;
    const rise = STAIR.high + 0.02 - hit.timeOfImpact;
    const to = { x: p.x + dx * STAIR.reach, y: p.y + rise + 0.01, z: p.z + dz * STAIR.reach };
    const space = new this.rapier.Capsule(HALF, WALK.radius - 0.01);
    if (this.world.intersectionWithShape(to, { x: 0, y: 0, z: 0, w: 1 }, space, undefined, PERSON_GROUPS, this.collider)) return null;
    // Sisa naik yang hanya satu atau dua sentimeter tidak boleh menyentak badan ke depan.
    const seconds = Math.max(rise / (STAIR.rate + this.speed * 0.3), STAIR.reach / (WALK.walk + this.speed * 0.3));
    return { from: { ...p }, to, time: 0, seconds };
  }

  private stepStair(dt: number, stair: NonNullable<Walker["stair"]>): void {
    stair.time = Math.min(stair.seconds, stair.time + dt);
    const { from, to } = stair;
    const k = stair.time / stair.seconds;
    const p = this.body.translation();
    // Naik lebih dulu, baru maju, seperti kaki yang menapak di atasnya.
    const next = { x: from.x + (to.x - from.x) * k * k, y: from.y + (to.y - from.y) * Math.sin((k * Math.PI) / 2), z: from.z + (to.z - from.z) * k * k };
    this.body.setNextKinematicTranslation(next);
    this.vx = (next.x - p.x) / dt;
    this.vz = (next.z - p.z) / dt;
    this.vy = -1.2;
    this.grounded = true;
    this.airTime = 0;
    this.speed = Math.max(Math.min(this.speed, WALK.run), 1);
    this.pace += (this.speed - this.pace) * (1 - Math.exp(-12 * dt));
    this.sense(next.y - p.y, Math.hypot(next.x - p.x, next.z - p.z));
    if (k >= 1) this.stair = null;
  }

  /** Pagar, pot, atau bangku di depan yang bisa dilangkahi dari sini. */
  overcome(): Vault | null {
    return findVault(this.rapier, this.world, this.current, this.speed, this.collider);
  }

  /** Badan mengikuti lintasan sampai mendarat, lalu berjalan lagi dengan sisa lajunya. */
  private stepVault(dt: number, vault: Vault): void {
    vault.time = Math.min(vault.seconds, vault.time + dt);
    const at = vaultAt(vault, vault.time / vault.seconds);
    this.current.yaw = wrapAngle(this.current.yaw + wrapAngle(vault.yaw - this.current.yaw) * (1 - Math.exp(-14 * dt)));
    this.spin = this.turn = this.vy = this.climb = 0;
    this.vx = (at.x - this.current.x) / dt;
    this.vz = (at.z - this.current.z) / dt;
    this.body.setNextKinematicTranslation({ x: at.x, y: at.y + WALK.height / 2 + SKIN, z: at.z });
    this.grounded = vault.time >= vault.seconds;
    this.airTime = 0;
    this.speed = Math.min(vault.speed, WALK.run);
    this.pace = this.grounded ? this.speed : 0;
    if (this.grounded) this.vault = null;
  }

  private rotate(dt: number, turn: number, top: number): void {
    this.spin = swivel(this.spin, turn, dt, top, TURN.push);
    this.current.yaw = wrapAngle(this.current.yaw + this.spin * dt);
    this.turn = turn - this.spin * dt;
  }

  afterStep(): void {
    this.previous.x = this.current.x;
    this.previous.y = this.current.y;
    this.previous.z = this.current.z;
    const p = this.body.translation();
    this.current.x = p.x;
    this.current.y = p.y - WALK.height / 2 - SKIN;
    this.current.z = p.z;
  }

  /** Benar-benar melayang, bukan sekadar turun dari trotoar. */
  get airborne(): boolean {
    return !this.grounded && !this.vault && (this.vy > 0.5 || this.airTime > 0.18);
  }

  dispose(): void {
    this.world.removeCharacterController(this.controller);
    this.world.removeRigidBody(this.body);
  }
}
