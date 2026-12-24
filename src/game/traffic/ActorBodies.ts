import type RAPIER from "@dimforge/rapier3d-compat";
import { TRAFFIC_GROUPS } from "../core/collisionGroups";
import { FLEET } from "./fleet";
import type { Actor } from "./Traffic";

const NEAR = 42;
const FAR = 58;
const BOTTOM = 0.06;

/** Badan fisika untuk kendaraan warga dan parkir. Hanya dibuat di dekat pemain. */
export class ActorBodies {
  private readonly bodies = new Map<number, RAPIER.RigidBody>();

  constructor(private readonly rapier: typeof RAPIER, private readonly world: RAPIER.World) {}

  dispose(): void {
    for (const body of this.bodies.values()) this.world.removeRigidBody(body);
    this.bodies.clear();
  }

  get size(): number {
    return this.bodies.size;
  }

  remove(id: number): void {
    const body = this.bodies.get(id);
    if (!body) return;
    this.world.removeRigidBody(body);
    this.bodies.delete(id);
  }

  private create(a: Actor): RAPIER.RigidBody {
    const { size, mass, posture, weaves } = FLEET[a.kind];
    const { rapier, world } = this;
    const c = a.current;
    const body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(c.x, c.y, c.z).setRotation({ x: c.qx, y: c.qy, z: c.qz, w: c.qw }).setLinearDamping(0.25).setAngularDamping(0.9));
    const round = Math.min(0.15, size.w / 5);
    const tall = posture && a.rider ? Math.max(1.62, size.h) : size.h;
    // Badan motor lebih ramping daripada stangnya.
    const [hx, hy, hz] = [(weaves ? 0.5 : size.w) / 2, (tall - BOTTOM) / 2, size.l / 2];
    world.createCollider(
      rapier.ColliderDesc.roundCuboid(hx - round, hy - round, hz - round, round).setTranslation(0, BOTTOM + hy, size.z).setDensity(0).setFriction(0.62).setRestitution(0.05).setCollisionGroups(TRAFFIC_GROUPS),
      body,
    );
    // Titik berat rendah supaya mobil bergeser, bukan terguling, saat disenggol.
    const inertia = { x: (mass / 3) * (hy * hy + hz * hz), y: (mass / 3) * (hx * hx + hz * hz), z: (mass / 3) * (hx * hx + hy * hy) };
    body.setAdditionalMassProperties(mass, { x: 0, y: tall * 0.3, z: size.z }, inertia, { x: 0, y: 0, z: 0, w: 1 }, false);
    this.bodies.set(a.id, body);
    return body;
  }

  /** Buat, hapus, dan gerakkan badan kinematik mengikuti kendaraannya. */
  sync(movers: readonly Actor[], parked: readonly Actor[], focus: { x: number; z: number }): void {
    for (const list of [movers, parked]) {
      for (const a of list) {
        const c = a.current;
        const d = Math.hypot(c.x - focus.x, c.z - focus.z);
        let body = this.bodies.get(a.id);
        if (!body) {
          if (d > NEAR) continue;
          body = this.create(a);
        } else if (d > FAR && a.state !== "loose") {
          this.remove(a.id);
          continue;
        }
        if (a.state !== "drive" && a.state !== "rising") continue;
        body.setNextKinematicTranslation({ x: c.x, y: c.y, z: c.z });
        body.setNextKinematicRotation({ x: c.qx, y: c.qy, z: c.qz, w: c.qw });
      }
    }
  }

  loosen(a: Actor): boolean {
    const body = this.bodies.get(a.id);
    if (!body) return false;
    body.setBodyType(this.rapier.RigidBodyType.Dynamic, true);
    body.recomputeMassPropertiesFromColliders();
    body.setLinvel({ x: Math.sin(a.yaw) * a.speed, y: 0, z: Math.cos(a.yaw) * a.speed }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    return true;
  }

  hold(a: Actor): void {
    this.bodies.get(a.id)?.setBodyType(this.rapier.RigidBodyType.KinematicPositionBased, true);
  }

  /** Salin posisi badan bebas ke kendaraan. Mengembalikan laju geraknya. */
  read(a: Actor): number {
    const body = this.bodies.get(a.id);
    if (!body) return 0;
    const t = body.translation();
    const r = body.rotation();
    const v = body.linvel();
    const w = body.angvel();
    Object.assign(a.current, { x: t.x, y: t.y, z: t.z, qx: r.x, qy: r.y, qz: r.z, qw: r.w });
    a.yaw = Math.atan2(2 * (r.x * r.z + r.w * r.y), 1 - 2 * (r.x * r.x + r.y * r.y));
    a.speed = 0;
    return Math.hypot(v.x, v.y, v.z) + Math.hypot(w.x, w.y, w.z) * 0.4;
  }
}
