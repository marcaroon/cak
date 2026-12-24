import type RAPIER from "@dimforge/rapier3d-compat";
import { FALLEN_GROUPS, PERSON_GROUPS } from "../core/collisionGroups";

type V3 = readonly [number, number, number];
type Quat = { x: number; y: number; z: number; w: number };

export const PARTS = ["pelvis", "chest", "head", "LUpperArm", "LForearm", "RUpperArm", "RForearm", "LThigh", "LCalf", "RThigh", "RCalf"] as const;
export type Part = (typeof PARTS)[number];
/** Angka per bagian di `pose`: posisi lalu rotasi. */
export const STRIDE = 7;

interface PartSpec {
  /** Pangkal ruas saat berdiri diam menghadap +Z; kiri badan ada di +X. */
  from: V3;
  to: V3;
  radius: number;
  mass: number;
  parent: number;
  /** Batas dan sikap melindungi diri, vektor putar terhadap induknya (radian). */
  low: V3;
  high: V3;
  brace: V3;
}

/** Cermin kiri ke kanan: putaran terhadap sumbu Y dan Z berbalik. */
function mirror(s: PartSpec, parent: number): PartSpec {
  const flip = ([x, y, z]: V3): V3 => [-x, y, z];
  return {
    ...s, parent, from: flip(s.from), to: flip(s.to),
    low: [s.low[0], -s.high[1], -s.high[2]], high: [s.high[0], -s.low[1], -s.low[2]], brace: [s.brace[0], -s.brace[1], -s.brace[2]],
  };
}

const ARM: PartSpec = { from: [0.2, 1.415, -0.028], to: [0.245, 1.135, -0.05], radius: 0.05, mass: 2.6, parent: 1, low: [-2.6, -0.7, -0.15], high: [0.9, 0.7, 1.9], brace: [-0.9, 0, 0.35] };
const FOREARM: PartSpec = { from: [0.245, 1.135, -0.05], to: [0.275, 0.8, 0.05], radius: 0.042, mass: 1.8, parent: 3, low: [-2.2, -0.3, -0.15], high: [0.05, 0.3, 0.15], brace: [-1.1, 0, 0] };
const THIGH: PartSpec = { from: [0.09, 0.9, 0], to: [0.105, 0.5, 0.03], radius: 0.072, mass: 7.5, parent: 0, low: [-1.8, -0.4, -0.15], high: [0.35, 0.4, 0.75], brace: [-0.55, 0, 0.12] };
const CALF: PartSpec = { from: [0.105, 0.5, 0.03], to: [0.115, 0.07, 0.02], radius: 0.05, mass: 4.2, parent: 7, low: [-0.03, -0.12, -0.08], high: [2.2, 0.12, 0.08], brace: [0.8, 0, 0] };

/** Ukuran dari klip berdiri Rocketbox; semua model memakai rangka yang sama. */
const SPECS: readonly PartSpec[] = [
  { from: [0, 0.9, 0], to: [0, 1.06, 0], radius: 0.125, mass: 11, parent: -1, low: [0, 0, 0], high: [0, 0, 0], brace: [0, 0, 0] },
  { from: [0, 1.1, 0], to: [0, 1.42, -0.01], radius: 0.13, mass: 19, parent: 0, low: [-0.35, -0.5, -0.35], high: [0.95, 0.5, 0.35], brace: [0.3, 0, 0] },
  { from: [0, 1.5, 0], to: [0, 1.68, 0.02], radius: 0.095, mass: 4.5, parent: 1, low: [-0.45, -0.8, -0.45], high: [0.6, 0.8, 0.45], brace: [0.25, 0, 0] },
  ARM, FOREARM, mirror(ARM, 1), mirror(FOREARM, 5),
  THIGH, CALF, mirror(THIGH, 0), mirror(CALF, 9),
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function rotate(q: Quat, x: number, y: number, z: number): [number, number, number] {
  const tx = 2 * (q.y * z - q.z * y);
  const ty = 2 * (q.z * x - q.x * z);
  const tz = 2 * (q.x * y - q.y * x);
  return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx];
}

const unturn = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** Putaran `b` dilihat dari `a`, sebagai sumbu kali sudut. */
function between(a: Quat, b: Quat): [number, number, number] {
  let w = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z;
  let x = a.w * b.x - a.x * b.w - a.y * b.z + a.z * b.y;
  let y = a.w * b.y + a.x * b.z - a.y * b.w - a.z * b.x;
  let z = a.w * b.z - a.x * b.y + a.y * b.x - a.z * b.w;
  if (w < 0) [w, x, y, z] = [-w, -x, -y, -z];
  const s = Math.hypot(x, y, z);
  const k = s < 1e-5 ? 2 : (2 * Math.atan2(s, w)) / s;
  return [x * k, y * k, z * k];
}

export interface Shove {
  /** Kecepatan yang diterima badan bagian bawah, m/detik. */
  vx: number;
  vy: number;
  vz: number;
  /** Bagian kecepatan yang diterima bahu dan kepala: di bawah 1, kakinya tersapu lebih dulu. */
  top: number;
}

/**
 * Badan yang terlempar: sebelas ruas dengan sendi, dan otot yang menahan sendi
 * di dalam batasnya sambil meringkuk melindungi diri. Hanya hidup selama orangnya jatuh.
 */
export class Ragdoll {
  /** Pose terakhir dan sebelumnya, `STRIDE` angka per bagian. */
  readonly pose = new Float32Array(PARTS.length * STRIDE);
  readonly previous = new Float32Array(PARTS.length * STRIDE);
  time = 0;
  /** Lama badan sudah hampir diam. */
  rest = 0;
  private bodies: RAPIER.RigidBody[] = [];
  private low = false;

  constructor(rapier: typeof RAPIER, private readonly world: RAPIER.World, at: { x: number; y: number; z: number; yaw: number; size: number }, shove: Shove, twist = 0, clear = false) {
    this.low = clear;
    // Yang terlempar dari motor sudah condong ke depan saat lepas dari joknya.
    const lean = clear ? 0.55 : 0;
    const [sy, cy, sl, cl] = [Math.sin(at.yaw / 2), Math.cos(at.yaw / 2), Math.sin(lean / 2), Math.cos(lean / 2)];
    const turn = { x: cy * sl, y: sy * cl, z: -sy * sl, w: cy * cl };
    const k = at.size;
    const hip = SPECS[0].from[1];
    for (const s of SPECS) {
      // Condongnya berporos di panggul, supaya kakinya tidak masuk ke tanah.
      const [ox, oy, oz] = rotate(turn, s.from[0] * k, (s.from[1] - hip) * k, s.from[2] * k);
      const seg = s.to.map((v, i) => (v - s.from[i]) * k) as [number, number, number];
      const length = Math.hypot(...seg);
      const lift = clamp((s.from[1] - 0.6) / 0.8, 0, 1);
      const share = 1 + (shove.top - 1) * lift;
      const body = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic().setTranslation(at.x + ox, at.y + hip * k + oy + 0.02, at.z + oz).setRotation(turn)
          .setLinvel(shove.vx * share, shove.vy, shove.vz * share).setAngvel({ x: 0, y: twist, z: 0 })
          .setLinearDamping(0.12).setAngularDamping(1.6).setCanSleep(false).setCcdEnabled(s.parent <= 0),
      );
      // Kapsul Rapier berdiri di sumbu Y; putar supaya searah ruasnya.
      const [ux, uy, uz] = seg.map((v) => v / length);
      const n = Math.hypot(uz, 1 + uy, ux) || 1;
      const along = uy < -0.9999 ? { x: 1, y: 0, z: 0, w: 0 } : { x: uz / n, y: 0, z: -ux / n, w: (1 + uy) / n };
      world.createCollider(
        rapier.ColliderDesc.capsule(Math.max(0.01, length / 2 - s.radius * k * 0.4), s.radius * k).setTranslation(seg[0] / 2, seg[1] / 2, seg[2] / 2).setRotation(along)
          .setMass(s.mass).setFriction(0.85).setRestitution(0.05).setCollisionGroups(clear ? FALLEN_GROUPS : PERSON_GROUPS),
        body,
      );
      if (s.parent >= 0) {
        const p = SPECS[s.parent];
        const anchor = { x: (s.from[0] - p.from[0]) * k, y: (s.from[1] - p.from[1]) * k, z: (s.from[2] - p.from[2]) * k };
        world.createImpulseJoint(rapier.JointData.spherical(anchor, { x: 0, y: 0, z: 0 }), this.bodies[s.parent], body, true);
      }
      this.bodies.push(body);
    }
    this.read();
    this.previous.set(this.pose);
  }

  get live(): boolean {
    return this.bodies.length > 0;
  }

  /** Otot dan batas sendi; dipanggil sebelum dunia fisika maju. */
  beforeStep(dt: number): void {
    if (!this.live) return;
    this.time += dt;
    // Kaget menegang dulu, lalu lemas.
    const tone = 0.25 + 0.75 * Math.exp(-this.time * 2.2);
    const turns = this.bodies.map((b) => b.rotation());
    const spins = this.bodies.map((b) => b.angvel());
    SPECS.forEach((s, i) => {
      if (s.parent < 0) return;
      const qp = turns[s.parent];
      const wp = spins[s.parent];
      const wc = spins[i];
      const r = between(qp, turns[i]);
      const now = rotate(unturn(qp), wc.x - wp.x, wc.y - wp.y, wc.z - wp.z);
      const change = r.map((v, a) => {
        const inside = clamp(v, s.low[a], s.high[a]);
        const out = inside - v;
        const pull = (s.brace[a] - v) * tone * 5;
        return out === 0 ? (pull - now[a]) * tone * 0.14 : (out * 16 - now[a]) * 0.5;
      });
      const [x, y, z] = rotate(qp, change[0], change[1], change[2]);
      const share = s.mass / (s.mass + SPECS[s.parent].mass);
      wc.x += x * (1 - share);
      wc.y += y * (1 - share);
      wc.z += z * (1 - share);
      wp.x -= x * share;
      wp.y -= y * share;
      wp.z -= z * share;
    });
    this.bodies.forEach((b, i) => {
      const w = spins[i];
      const fast = Math.hypot(w.x, w.y, w.z);
      const k = fast > 14 ? 14 / fast : 1;
      b.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true);
    });
    if (!this.low && this.time > 0.7) {
      this.low = true;
      for (const b of this.bodies) for (let i = 0; i < b.numColliders(); i++) b.collider(i).setCollisionGroups(FALLEN_GROUPS);
    }
  }

  /**
   * Badan yang tergeletak tidak bertumbukan dengan kendaraan supaya mobil tidak
   * terganjal. Sebagai gantinya ia tersapu ke samping dan tidak pernah terlindas.
   */
  sweep(car: { x: number; z: number; yaw: number; vx: number; vz: number; half: { x: number; z: number } }): void {
    if (!this.live || !this.low) return;
    const [sin, cos] = [Math.sin(car.yaw), Math.cos(car.yaw)];
    const reach = Math.hypot(car.half.x, car.half.z) + 1.2;
    const hip = this.bodies[0].translation();
    if (Math.hypot(hip.x - car.x, hip.z - car.z) > reach) return;
    const side = cos * (hip.x - car.x) - sin * (hip.z - car.z) >= 0 ? 1 : -1;
    const ahead = sin * car.vx + cos * car.vz;
    for (const b of this.bodies) {
      const p = b.translation();
      const across = cos * (p.x - car.x) - sin * (p.z - car.z);
      const along = sin * (p.x - car.x) + cos * (p.z - car.z);
      if (Math.abs(across) > car.half.x + 0.12 || Math.abs(along) > car.half.z + 0.12 || p.y > 1.5) continue;
      const v = b.linvel();
      // Di depan moncong badan ikut terdorong selaju mobil; di bagian lain cukup keluar ke samping.
      const nose = along * Math.sign(ahead || 1) > car.half.z * 0.55;
      const out = side * (2.6 + Math.min(3, Math.abs(ahead) * 0.3));
      const keep = nose ? 1.04 : 0.7;
      b.setLinvel({ x: car.vx * keep + cos * out, y: Math.max(v.y, -1), z: car.vz * keep - sin * out }, true);
    }
  }

  afterStep(dt: number): void {
    if (!this.live) return;
    this.previous.set(this.pose);
    this.read();
    const v = this.bodies[0].linvel();
    const c = this.bodies[1].linvel();
    this.rest = Math.hypot(v.x, v.y, v.z) + Math.hypot(c.x, c.y, c.z) < 0.7 ? this.rest + dt : 0;
  }

  private read(): void {
    this.bodies.forEach((b, i) => {
      const t = b.translation();
      const r = b.rotation();
      this.pose.set([t.x, t.y, t.z, r.x, r.y, r.z, r.w], i * STRIDE);
    });
  }

  /** Dorong lagi seluruh badan, misalnya saat tertabrak kendaraan kedua. */
  push(x: number, y: number, z: number): void {
    for (const b of this.bodies) {
      const v = b.linvel();
      b.setLinvel({ x: v.x + x, y: v.y + y, z: v.z + z }, true);
    }
  }

  part(name: Part): { x: number; y: number; z: number; q: Quat } {
    const i = PARTS.indexOf(name) * STRIDE;
    const p = this.pose;
    return { x: p[i], y: p[i + 1], z: p[i + 2], q: { x: p[i + 3], y: p[i + 4], z: p[i + 5], w: p[i + 6] } };
  }

  /** Arah hadap setelah bangun: yang telentang duduk ke arah kakinya, yang tengkurap mendorong ke arah kepalanya. */
  risingYaw(): number {
    const hip = this.part("pelvis");
    const chest = this.part("chest");
    const dx = chest.x - hip.x;
    const dz = chest.z - hip.z;
    const [fx, fy, fz] = rotate(hip.q, 0, 0, 1);
    if (Math.hypot(dx, dz) < 0.05) return Math.atan2(fx, fz);
    return fy > 0 ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz);
  }

  /** Lepaskan badannya dari dunia fisika; pose terakhirnya tetap bisa dibaca. */
  free(): void {
    for (const b of this.bodies) this.world.removeRigidBody(b);
    this.bodies = [];
    this.previous.set(this.pose);
  }
}
