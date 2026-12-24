import type RAPIER from "@dimforge/rapier3d-compat";
import type { Pose } from "./VehicleSim";
import { SPECS, type VehicleKind } from "./config";
import { NEUTRAL_INPUT } from "./driverInput";
import { VehicleSim } from "./VehicleSim";
import { Damage } from "./Damage";
import { readBodywork } from "../progress/bodywork";

const HELD = { ...NEUTRAL_INPUT, handbrake: true };
/** Kendaraan pinjaman yang ditinggal sejauh ini dikembalikan ke pemiliknya. */
const RETURN_RANGE = 140;

export interface Ride {
  id: number;
  sim: VehicleSim;
  /** Benih warna pinjaman. Semua kendaraan milik pemain memakai null. */
  seed: number | null;
  readonly damage: Damage;
}

/** Mobil pemain dan kendaraan yang sedang dipinjam. Tepat satu yang aktif. */
export class Garage {
  readonly own: Ride;
  readonly rides: Ride[] = [];
  active: Ride;
  private nextId = 1;

  constructor(private readonly rapier: typeof RAPIER, private readonly world: RAPIER.World) {
    this.own = this.keep(0, "hatchback");
    this.rides.push(this.own);
    this.active = this.own;
  }

  borrow(kind: VehicleKind, pose: Pose, yaw: number, seed: number): Ride {
    const sim = new VehicleSim(this.rapier, this.world, SPECS[kind]);
    sim.place(pose.x, pose.z, Math.sin(yaw), Math.cos(yaw), Math.max(0, pose.y));
    const ride = { id: this.nextId++, sim, seed, damage: new Damage(sim.spec.size) };
    this.rides.push(ride);
    return ride;
  }

  /** Satu unit untuk setiap jenis milik pemain, termasuk setelah dipanggil lagi. */
  owned(kind: VehicleKind): Ride {
    const existing = this.rides.find((ride) => ride.seed === null && ride.sim.spec.kind === kind);
    if (existing) return existing;
    const ride = this.keep(this.nextId++, kind);
    this.rides.push(ride);
    return ride;
  }

  /** Kendaraan milik pemain masih membawa bekas tabrakan dari permainan sebelumnya. */
  private keep(id: number, kind: VehicleKind): Ride {
    const sim = new VehicleSim(this.rapier, this.world, SPECS[kind]);
    const damage = new Damage(sim.spec.size);
    damage.load(readBodywork()[kind]);
    return { id, sim, seed: null, damage };
  }

  /** Rem semua yang tidak dikendarai, dan kembalikan pinjaman yang sudah jauh. */
  beforeStep(dt: number, x: number, z: number): void {
    for (let i = this.rides.length - 1; i >= 0; i--) {
      const ride = this.rides[i];
      if (ride === this.active) continue;
      const { current } = ride.sim;
      if (ride.seed !== null && Math.hypot(current.x - x, current.z - z) > RETURN_RANGE) {
        ride.sim.dispose();
        this.rides.splice(i, 1);
      } else ride.sim.beforeStep(dt, HELD);
    }
  }

  afterStep(): void {
    for (const ride of this.rides) if (ride !== this.active) ride.sim.afterStep();
  }

  /** Kembali ke mobil sendiri dan lepaskan semua pinjaman. */
  reset(): void {
    for (let i = this.rides.length - 1; i >= 0; i--) {
      const ride = this.rides[i];
      if (ride.seed === null) continue;
      ride.sim.dispose();
      this.rides.splice(i, 1);
    }
    this.active = this.own;
  }

  dispose(): void {
    for (const ride of this.rides) ride.sim.dispose();
  }
}
