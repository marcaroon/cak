import type RAPIER from "@dimforge/rapier3d-compat";
import { CAR_GROUPS, WHEEL_RAY_GROUPS } from "../core/collisionGroups";
import { rideHeight, VEHICLE, type VehicleSpec } from "./config";
import type { DriverInput } from "./driverInput";
import { Drivetrain } from "./Drivetrain";

type Rapier = typeof RAPIER;

export interface Pose {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

export interface WheelState {
  front: boolean;
  /** +1 kiri, -1 kanan, 0 di tengah untuk roda dua. */
  side: 1 | 0 | -1;
  /** Titik gantung di ruang sasis. */
  mount: { x: number; y: number; z: number };
  suspension: number;
  steer: number;
  spin: number;
  grounded: boolean;
  /** 0 sampai 1, seberapa jauh ban melewati batas grip. */
  slip: number;
  contact: { x: number; y: number; z: number };
}

const GRAVITY = 9.81;
/** Bagian grip yang hilang di aspal yang basah sepenuhnya. */
const WET_LOSS = 0.27;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const approach = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

/** Proporsi grip lateral terhadap puncak untuk sudut slip tertentu. */
export function gripCurve(slip: number, tire = VEHICLE.tire): number {
  const a = Math.abs(slip);
  if (a <= tire.peakSlip) {
    const t = a / tire.peakSlip;
    return t * (1.5 - 0.5 * t * t);
  }
  return 1 - (1 - tire.slideGrip) * smoothstep(tire.peakSlip, tire.slideSlip, a);
}

/** Batas sudut setir agar permintaan belok tetap di sekitar kemampuan ban. `grip` 1 di jalan kering. */
export function steeringLimit(speed: number, spec: VehicleSpec = VEHICLE, grip = 1): number {
  const { steering, wheel } = spec;
  const v2 = Math.max(speed * speed, 0.01);
  // Di kota belokan harus tajam; di jalan cepat permintaannya dikurangi supaya mobil tetap tenang.
  const calm = 1 - 0.35 * smoothstep(13, 26, Math.abs(speed));
  return clamp(Math.atan(((wheel.frontZ - wheel.rearZ) * steering.lateralTarget * calm * grip) / v2) + steering.minAngle, steering.minAngle, steering.maxAngle);
}

/** Arah hadap (sin, cos) untuk quaternion yang memutar +Z menuju (dx, dz). */
export function yawQuaternion(dx: number, dz: number): { x: number; y: number; z: number; w: number } {
  const half = Math.atan2(dx, dz) / 2;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

/**
 * Simulasi satu kendaraan menurut `spec`. Depan adalah +Z lokal, kiri adalah +X lokal.
 *
 * Rapier menangani suspensi, kontak roda, dan benturan. Gaya ban dihitung di
 * sini supaya grip berkurang bertahap dan mudah disetel. Kelas ini tidak
 * bergantung pada React maupun Three.js sehingga bisa diuji di Node.
 */
export class VehicleSim {
  readonly body: RAPIER.RigidBody;
  readonly drivetrain: Drivetrain;
  readonly wheels: WheelState[];
  readonly previous: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  readonly current: Pose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 };

  /** Kecepatan maju dalam m/s, negatif saat mundur. */
  speed = 0;
  steer = 0;
  throttle = 0;
  brake = 0;
  /** Sudut antara arah hadap dan arah gerak, radian. */
  driftAngle = 0;
  upright = 1;
  braking = false;
  /** Kemiringan badan motor saat menikung, positif ke kiri. Hanya tampilan. */
  lean = 0;
  /** 0 kering, 1 basah. Mengurangi grip ban. */
  wet = 0;

  private readonly controller: RAPIER.DynamicRayCastVehicleController;
  private reverseHold = 0;
  /** Lama setir ditahan ke satu sisi, detik. */
  private pressed = 0;
  private pressedSide = 0;
  private lastVelocity = { x: 0, y: 0, z: 0 };
  /** Perubahan kecepatan mendatar terbesar pada langkah terakhir akibat benturan. */
  impact = 0;
  /** Perubahan kecepatan mendatar pada langkah terakhir, ruang dunia. */
  readonly blow = { x: 0, z: 0 };
  /** Tinggi asal sasis dari permukaan jalan. */
  readonly ride: number;

  constructor(
    rapier: Rapier,
    private readonly world: RAPIER.World,
    readonly spec: VehicleSpec = VEHICLE,
  ) {
    const { chassis, wheel: WHEEL, suspension: SUSPENSION } = spec;
    this.drivetrain = new Drivetrain(spec);
    this.ride = rideHeight(spec);
    this.body = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setLinearDamping(spec.linearDamping)
        .setAngularDamping(spec.angularDamping)
        .setCanSleep(false)
        .setCcdEnabled(true)
        // Motor tidak bisa rebah di fisika; keseimbangan pengendara dianggap sempurna.
        .enabledRotations(!spec.bike, true, !spec.bike)
        .setAdditionalMassProperties(spec.mass, spec.centerOfMass, spec.inertia, { x: 0, y: 0, z: 0, w: 1 }),
    );
    const round = Math.min(0.12, chassis.cabin.x * 0.6);
    const shapes = [
      rapier.ColliderDesc.roundCuboid(chassis.body.x - round, chassis.body.y - round, chassis.body.z - round, round).setTranslation(0, chassis.body.offsetY, chassis.body.offsetZ),
      rapier.ColliderDesc.roundCuboid(chassis.cabin.x - round, chassis.cabin.y - round, chassis.cabin.z - round, round).setTranslation(0, chassis.cabin.offsetY, chassis.cabin.offsetZ),
    ];
    for (const shape of shapes) {
      world.createCollider(
        shape
          .setDensity(0)
          .setFriction(chassis.friction)
          .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
          .setRestitution(chassis.restitution)
          .setCollisionGroups(CAR_GROUPS),
        this.body,
      );
    }
    // Tanpa ini massa masih 0 sampai world.step() pertama dan suspensi menghasilkan NaN.
    this.body.recomputeMassPropertiesFromColliders();
    this.controller = world.createVehicleController(this.body);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;
    const corners: [boolean, 1 | 0 | -1][] = spec.bike ? [[true, 0], [false, 0]] : [[true, 1], [true, -1], [false, 1], [false, -1]];
    this.wheels = corners.map(([front, side]) => ({
      front,
      side,
      mount: { x: side * (front ? WHEEL.trackFront : WHEEL.trackRear), y: WHEEL.mountY, z: front ? WHEEL.frontZ : WHEEL.rearZ },
      suspension: SUSPENSION.restLength,
      steer: 0,
      spin: 0,
      grounded: false,
      slip: 0,
      contact: { x: 0, y: 0, z: 0 },
    }));
    this.wheels.forEach((w, i) => {
      this.controller.addWheel(w.mount, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, SUSPENSION.restLength, WHEEL.radius);
      this.controller.setWheelSuspensionStiffness(i, SUSPENSION.stiffness);
      this.controller.setWheelSuspensionCompression(i, SUSPENSION.compression);
      this.controller.setWheelSuspensionRelaxation(i, SUSPENSION.relaxation);
      this.controller.setWheelMaxSuspensionTravel(i, SUSPENSION.maxTravel);
      this.controller.setWheelMaxSuspensionForce(i, SUSPENSION.maxForce);
      // Gesekan bawaan dimatikan; gaya ban dihitung di applyTires().
      this.controller.setWheelFrictionSlip(i, 0);
      this.controller.setWheelSideFrictionStiffness(i, 0);
    });
  }

  dispose(): void {
    this.controller.free();
    this.world.removeRigidBody(this.body);
  }

  /** Pindahkan mobil dan bersihkan semua sisa gerak serta status transmisi. */
  place(x: number, z: number, dx: number, dz: number, groundY = 0): void {
    const q = yawQuaternion(dx, dz);
    this.body.setTranslation({ x, y: groundY + rideHeight(this.spec) + 0.02, z }, true);
    this.body.setRotation(q, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.resetForces(true);
    this.body.resetTorques(true);
    this.drivetrain.reset();
    this.speed = this.steer = this.throttle = this.brake = this.driftAngle = this.impact = this.lean = 0;
    this.reverseHold = this.pressed = this.pressedSide = 0;
    this.upright = 1;
    this.lastVelocity = { x: 0, y: 0, z: 0 };
    for (const w of this.wheels) {
      w.steer = 0;
      w.slip = 0;
    }
    this.readPose(this.current);
    Object.assign(this.previous, this.current);
  }

  /** Dipanggil tepat sebelum world.step(). */
  beforeStep(dt: number, input: Readonly<DriverInput>): void {
    Object.assign(this.previous, this.current);
    this.controller.updateVehicle(dt, undefined, WHEEL_RAY_GROUPS);

    const rot = this.body.rotation();
    const forward = rotate(rot, 0, 0, 1);
    const left = rotate(rot, 1, 0, 0);
    const up = rotate(rot, 0, 1, 0);
    const vel = this.body.linvel();
    this.upright = up.y;
    this.speed = dot(vel, forward);
    const lateral = dot(vel, left);
    this.driftAngle = Math.hypot(this.speed, lateral) > 2 ? Math.atan2(lateral, Math.abs(this.speed)) : 0;

    const pedals = this.pedals(dt, input);
    const { steering, mass } = this.spec;
    // Menahan setir penuh berarti ingin belok sekarang: gas dikurangi dan mobil melambat sendiri sampai laju tikungan.
    const held = input.steer * this.steer > 0 ? clamp(Math.abs(this.steer) / steeringLimit(this.speed, this.spec), 0, 1) * Math.abs(input.steer) : 0;
    // Di jalan cepat orang hanya mengikuti lengkungan, jadi bantuannya memudar.
    const bite = held * held * smoothstep(5.5, 9.5, this.speed) * (1 - 0.7 * smoothstep(15, 25, this.speed));
    const drive = pedals.drive > 0 ? pedals.drive * (1 - steering.easeOff * bite) : pedals.drive;
    const brakeForce = pedals.brakeForce + steering.scrub * mass * bite;
    this.updateSteering(dt, input.steer, input.handbrake);
    this.applyTires(dt, drive, brakeForce, input.handbrake);

    const { aero: AERO } = this.spec;
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    if (speed > 0.5) {
      const k = -AERO.drag * speed * dt;
      this.body.applyImpulse({ x: vel.x * k, y: -AERO.downforce * speed * speed * dt, z: vel.z * k }, true);
    }
  }

  /** Dipanggil tepat setelah world.step(). */
  afterStep(): void {
    this.readPose(this.current);
    const v = this.body.linvel();
    this.blow.x = v.x - this.lastVelocity.x;
    this.blow.z = v.z - this.lastVelocity.z;
    const jump = Math.hypot(this.blow.x, this.blow.z);
    // Ban paling kuat mengubah kecepatan sekitar 0,3 m/s per langkah; sisanya pasti benturan.
    this.impact = Math.max(0, jump - 0.45);
    this.lastVelocity = { x: v.x, y: v.y, z: v.z };
    if (!this.spec.bike) return;
    const target = clamp(Math.atan((this.speed * this.body.angvel().y) / GRAVITY), -0.6, 0.6);
    this.lean += (target - this.lean) * 0.13;
  }

  private pedals(dt: number, input: Readonly<DriverInput>): { drive: number; brakeForce: number } {
    const { drivetrain } = this;
    const { brakes: BRAKES, engine: ENGINE, aero: AERO, mass } = this.spec;
    const reversing = drivetrain.gear < 0;
    const wantsForward = input.forward > 0.05;
    const wantsBack = input.backward > 0.05;
    let throttle = 0;
    let brake = 0;
    if (!reversing) {
      if (wantsBack) {
        brake = input.backward;
        this.reverseHold = Math.abs(this.speed) < BRAKES.engageSpeed && !wantsForward ? this.reverseHold + dt : 0;
        if (this.reverseHold >= BRAKES.reverseDelay || (this.speed < -BRAKES.engageSpeed && !wantsForward)) drivetrain.engage(-1);
      } else {
        this.reverseHold = 0;
      }
      if (wantsForward) {
        // Masih meluncur mundur: rem dulu, baru jalan.
        if (this.speed < -BRAKES.engageSpeed) brake = Math.max(brake, input.forward);
        else throttle = input.forward;
      }
    } else if (wantsForward) {
      if (this.speed > -BRAKES.engageSpeed) {
        drivetrain.engage(1);
        throttle = input.forward;
      } else brake = input.forward;
    } else if (wantsBack) {
      throttle = input.backward;
    } else if (Math.abs(this.speed) < 0.2) {
      drivetrain.engage(1);
    }
    if (wantsForward && wantsBack && !reversing) throttle = 0;

    this.throttle = throttle;
    this.brake = brake;
    this.braking = brake > 0.05;
    const drive = drivetrain.update(dt, this.speed, throttle);
    let brakeForce = brake * BRAKES.maxDeceleration * mass * GRAVITY;
    if (throttle === 0) {
      const engineBrake = ENGINE.coastBrake * clamp(Math.abs(this.speed) / 4, 0, 1);
      // Tahan mobil agar tidak merayap saat pedal dilepas.
      const hold = Math.abs(this.speed) < 0.8 ? mass * 2.32 : 0;
      brakeForce += engineBrake + hold;
    }
    brakeForce += AERO.rolling * mass * GRAVITY;
    return { drive, brakeForce };
  }

  private updateSteering(dt: number, steerInput: number, handbrake: boolean): void {
    const { steering: STEERING, wheel: WHEEL } = this.spec;
    const WHEELBASE = WHEEL.frontZ - WHEEL.rearZ;
    // Pengendara motor rebah lebih sedikit di jalan basah; mobil dibiarkan melebar.
    const limit = steeringLimit(this.speed, this.spec, this.spec.bike ? 1 - WET_LOSS * this.wet : 1);
    let target = steerInput * limit * (handbrake ? 1.25 : 1);
    // Saat ekor bergeser, arahkan roda depan ke arah gerak supaya drift bisa diselamatkan.
    if (this.speed > 6 && Math.abs(this.driftAngle) > 0.09) {
      const assist = clamp(this.driftAngle, -0.6, 0.6) * STEERING.counterSteer;
      const opposing = Math.sign(assist) === Math.sign(steerInput) || steerInput === 0;
      target += assist * (opposing ? 1 : 0.55);
    }
    target = clamp(target, -STEERING.maxAngle, STEERING.maxAngle);
    const centering = Math.abs(target) < Math.abs(this.steer) || Math.sign(target) !== Math.sign(this.steer);
    // Di kecepatan tinggi sudut penuh jauh lebih kecil, jadi lajunya ikut diperkecil.
    const scale = clamp(limit / STEERING.maxAngle, 0.1, 1);
    // Tombol hanya punya tekan dan lepas: ketukan singkat menggeser sedikit, ditahan langsung menggigit.
    this.pressed = steerInput !== 0 && Math.sign(steerInput) === this.pressedSide ? this.pressed + dt : 0;
    this.pressedSide = Math.sign(steerInput);
    const ease = centering ? 1 : STEERING.tapRate + (1 - STEERING.tapRate) * smoothstep(0.05, 0.15, this.pressed);
    const rate = centering ? STEERING.returnRate * (0.35 + 0.65 * scale) : STEERING.turnRate * (0.16 + 0.84 * scale) * ease;
    this.steer = approach(this.steer, target, rate * dt);

    // Geometri Ackermann: roda sisi dalam belok lebih tajam.
    const tan = Math.tan(this.steer);
    for (const w of this.wheels) {
      if (!w.front) continue;
      w.steer = Math.abs(tan) < 1e-4 ? this.steer : Math.atan((WHEELBASE * tan) / (WHEELBASE - w.side * WHEEL.trackFront * tan));
    }
  }

  private applyTires(dt: number, drive: number, brakeForce: number, handbrake: boolean): void {
    const rot = this.body.rotation();
    const com = this.body.worldCom();
    const lin = this.body.linvel();
    const ang = this.body.angvel();
    const up = rotate(rot, 0, 1, 0);
    const { wheel: WHEEL, suspension: SUSPENSION, tire: TIRE, brakes: BRAKES, drive: driven, bike } = this.spec;
    const perAxle = bike ? 1 : 2;
    const wetness = 1 - WET_LOSS * this.wet;

    this.wheels.forEach((w, i) => {
      w.suspension = this.controller.wheelSuspensionLength(i) ?? SUSPENSION.restLength;
      w.grounded = this.controller.wheelIsInContact(i);
      const contact = this.controller.wheelContactPoint(i);
      const normal = this.controller.wheelContactNormal(i);
      if (!w.grounded || !contact || !normal) {
        w.slip = 0;
        w.spin += (this.speed / WHEEL.radius) * dt;
        return;
      }
      w.contact.x = contact.x;
      w.contact.y = contact.y;
      w.contact.z = contact.z;
      const load = Math.max(0, this.controller.wheelSuspensionForce(i) ?? 0);

      // Sumbu ban, diproyeksikan ke permukaan.
      const s = Math.sin(w.steer);
      const c = Math.cos(w.steer);
      const heading = projectUnit(rotate(rot, s, 0, c), normal);
      const side = cross(normal, heading);

      const r = { x: contact.x - com.x, y: contact.y - com.y, z: contact.z - com.z };
      const v = { x: lin.x + ang.y * r.z - ang.z * r.y, y: lin.y + ang.z * r.x - ang.x * r.z, z: lin.z + ang.x * r.y - ang.y * r.x };
      const vLong = dot(v, heading);
      const vLat = dot(v, side);

      const locked = handbrake && !w.front;
      const grip = locked ? TIRE.handbrakeGrip : w.front ? TIRE.gripFront : TIRE.gripRear;
      const maxForce = grip * wetness * load;
      const hug = locked ? 1 : TIRE.cornering;
      // Gaya yang menghentikan gerak roda dalam satu langkah; mencegah osilasi di kecepatan rendah.
      const stopMass = load / GRAVITY / dt;

      const slipAngle = Math.atan2(vLat, Math.abs(vLong) + 0.6);
      let fLat = -Math.sign(vLat) * Math.min(maxForce * hug * gripCurve(slipAngle, TIRE), Math.abs(vLat) * stopMass * 0.75);

      let fLong = 0;
      if (w.front === (driven === "front")) fLong += drive / perAxle;
      const share = (w.front ? BRAKES.frontBias : 1 - BRAKES.frontBias) / perAxle;
      const wheelBrake = brakeForce * share + (locked ? maxForce : 0);
      fLong -= Math.sign(vLong) * Math.min(wheelBrake, Math.abs(vLong) * stopMass * 0.9);
      // Kontrol traksi dan ABS sederhana.
      fLong = clamp(fLong, -maxForce * 0.98, maxForce * 0.94);

      const total = Math.hypot(fLong, fLat / hug);
      if (total > maxForce && total > 0) {
        // Sisakan kendali: gaya lateral diprioritaskan sedikit di atas gaya memanjang.
        const latKeep = Math.min(Math.abs(fLat) / hug, maxForce * 0.88);
        fLat = Math.sign(fLat) * latKeep * hug;
        fLong = Math.sign(fLong) * Math.min(Math.abs(fLong), Math.sqrt(Math.max(0, maxForce * maxForce - latKeep * latKeep)));
      }

      const slipSpeed = Math.hypot(vLat, locked ? vLong : 0);
      w.slip = slipSpeed > 1.2 ? clamp((Math.abs(slipAngle) - TIRE.peakSlip) / 0.35 + (locked ? 0.6 : 0), 0, 1) : 0;
      w.spin += ((locked ? vLong * 0.15 : vLong) / WHEEL.radius) * dt;

      const lift = Math.max(0, dot({ x: com.x - contact.x, y: com.y - contact.y, z: com.z - contact.z }, up)) * (1 - SUSPENSION.rollInfluence);
      const point = { x: contact.x + up.x * lift, y: contact.y + up.y * lift, z: contact.z + up.z * lift };
      this.body.applyImpulseAtPoint(
        {
          x: (heading.x * fLong + side.x * fLat) * dt,
          y: (heading.y * fLong + side.y * fLat) * dt,
          z: (heading.z * fLong + side.z * fLat) * dt,
        },
        point,
        true,
      );
    });
  }

  private readPose(out: Pose): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    out.x = t.x;
    out.y = t.y;
    out.z = t.z;
    out.qx = r.x;
    out.qy = r.y;
    out.qz = r.z;
    out.qw = r.w;
  }
}

interface V3 {
  x: number;
  y: number;
  z: number;
}

function dot(a: V3, b: V3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: V3, b: V3): V3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function rotate(q: { x: number; y: number; z: number; w: number }, x: number, y: number, z: number): V3 {
  const tx = 2 * (q.y * z - q.z * y);
  const ty = 2 * (q.z * x - q.x * z);
  const tz = 2 * (q.x * y - q.y * x);
  return { x: x + q.w * tx + q.y * tz - q.z * ty, y: y + q.w * ty + q.z * tx - q.x * tz, z: z + q.w * tz + q.x * ty - q.y * tx };
}

function projectUnit(v: V3, normal: V3): V3 {
  const d = dot(v, normal);
  const p = { x: v.x - normal.x * d, y: v.y - normal.y * d, z: v.z - normal.z * d };
  const n = Math.hypot(p.x, p.y, p.z) || 1;
  return { x: p.x / n, y: p.y / n, z: p.z / n };
}
