import type RAPIER from "@dimforge/rapier3d-compat";
import { FEET_RAY_GROUPS, PERSON_GROUPS } from "../core/collisionGroups";
import { swivel } from "./swivel";

export interface WalkInput {
  /** Arah layar: x kanan, y maju. Panjang 0 sampai 1. */
  x: number;
  y: number;
  run: boolean;
  jump: boolean;
}

export interface FootPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const WALK = { walk: 1.65, run: 4.3, jump: 3.5, gravity: 11, radius: 0.27, height: 1.76 } as const;
const HALF = WALK.height / 2 - WALK.radius;
const SKIN = 0.02;
/** Terangkat kurang dari ini berarti geseran hitungan, bukan pijakan sungguhan. */
const DRIFT = 0.045;
/** Percepatan kaki, m/detik²: berlari boleh lebih kasar daripada berjalan. */
const PUSH = { walk: 6, run: 9, brake: 6.5, brakeRun: 10 };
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
  private vy = 0;
  private jumpHeld = false;
  private wanted: number | null = null;
  private airTime = 0;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly ray: RAPIER.Ray;

  constructor(rapier: typeof RAPIER, private readonly world: RAPIER.World) {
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
    this.airTime = 0;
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
    const top = size > 0.05 ? (input.run ? WALK.run : WALK.walk) * Math.max(0.45, size) : 0;
    this.previous.yaw = this.current.yaw;
    const rushed = this.speed > WALK.walk + 0.3;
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
      const push = goal > this.speed ? (input.run ? PUSH.run : PUSH.walk) : rushed ? PUSH.brakeRun : PUSH.brake;
      this.speed = approach(this.speed, goal, (this.grounded ? push : 3) * dt);
    } else {
      this.speed = approach(this.speed, 0, (this.grounded ? (rushed ? PUSH.brakeRun : PUSH.brake) : 2) * dt);
      this.rotate(dt, this.wanted === null ? 0 : wrapAngle(this.wanted - this.current.yaw), TURN.face);
    }

    if (input.jump && !this.jumpHeld && this.grounded) {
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
    const onGround = this.controller.computedGrounded();
    this.airTime = onGround ? 0 : this.airTime + dt;
    if (this.vy > 0 && m.y < wish.y * 0.4) this.vy = 0;
    this.grounded = onGround && this.vy <= 0;
    this.vx = m.x / dt;
    this.vz = m.z / dt;
    const real = Math.hypot(this.vx, this.vz);
    this.speed = Math.min(this.speed, real + 0.6);
    this.pace += (Math.min(this.speed, real) - this.pace) * (1 - Math.exp(-28 * dt));
    if (this.pace < 0.01) this.pace = 0;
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
    return !this.grounded && (this.vy > 0.5 || this.airTime > 0.18);
  }

  dispose(): void {
    this.world.removeCharacterController(this.controller);
    this.world.removeRigidBody(this.body);
  }
}
