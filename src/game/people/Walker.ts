import type RAPIER from "@dimforge/rapier3d-compat";
import { FEET_RAY_GROUPS, PERSON_GROUPS } from "../core/collisionGroups";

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

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

/** Badan pemain saat berjalan kaki: kapsul kinematik yang naik trotoar dan tertahan tembok serta mobil. */
export class Walker {
  readonly previous: FootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  readonly current: FootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  speed = 0;
  vx = 0;
  vz = 0;
  grounded = true;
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
    this.speed = this.vx = this.vz = this.vy = 0;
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
    if (top > 0) {
      this.wanted = null;
      const wish = heading - Math.atan2(input.x, input.y);
      const turn = wrapAngle(wish - this.current.yaw);
      // Berbalik di tempat lebih dulu, seperti orang sungguhan, lalu melangkah.
      const rate = this.speed < 0.8 ? 11 : 8.5;
      this.current.yaw = wrapAngle(this.current.yaw + turn * (1 - Math.exp(-rate * dt)));
      this.speed = approach(this.speed, top * Math.max(0.15, Math.cos(turn)), (this.grounded ? 11 : 3) * dt);
    } else {
      this.speed = approach(this.speed, 0, (this.grounded ? 14 : 2) * dt);
      if (this.wanted !== null) this.current.yaw = wrapAngle(this.current.yaw + wrapAngle(this.wanted - this.current.yaw) * (1 - Math.exp(-6 * dt)));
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
    // tiap langkah dan menumpuk; sinar ke bawah menjaga telapak tetap di permukaan.
    this.ray.origin = { x: next.x, y: next.y, z: next.z };
    const hit = this.world.castRay(this.ray, WALK.height, true, undefined, FEET_RAY_GROUPS);
    if (hit) next.y = Math.max(next.y, next.y - hit.timeOfImpact + WALK.height / 2 + SKIN);
    this.body.setNextKinematicTranslation(next);
    const onGround = this.controller.computedGrounded();
    this.airTime = onGround ? 0 : this.airTime + dt;
    if (this.vy > 0 && m.y < wish.y * 0.4) this.vy = 0;
    this.grounded = onGround && this.vy <= 0;
    this.vx = m.x / dt;
    this.vz = m.z / dt;
    // Tertahan tembok berarti kaki juga berhenti melangkah.
    this.speed = Math.min(this.speed, Math.hypot(this.vx, this.vz) + 0.6);
  }

  afterStep(): void {
    const { yaw } = this.current;
    this.previous.x = this.current.x;
    this.previous.y = this.current.y;
    this.previous.z = this.current.z;
    this.previous.yaw = yaw;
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
