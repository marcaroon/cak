import type { DriverInput } from "../vehicle/driverInput";
import type { VehicleSim } from "../vehicle/VehicleSim";
import type { RouteTracker } from "./RouteTracker";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Pengemudi otomatis untuk pengujian dan pengukuran performa. Ia hanya menekan
 * pedal dan setir seperti pemain, jadi melewati fisika yang sama.
 */
export class Autopilot {
  constructor(private readonly tracker: RouteTracker, private readonly car: VehicleSim, private readonly topSpeed = 15) {}

  drive(nextCheckpoint: number, out: DriverInput): void {
    const { current, speed } = this.car;
    const dx = 2 * (current.qx * current.qz + current.qw * current.qy);
    const dz = 1 - 2 * (current.qx * current.qx + current.qy * current.qy);
    const { s } = this.tracker.locate(current.x, current.z, nextCheckpoint);
    const reach = 5 + Math.max(0, speed) * 0.55;
    const aim = this.pointAt(s + reach);
    const ax = aim[0] - current.x;
    const az = aim[1] - current.z;
    const side = ax * dz - az * dx;
    const ahead = ax * dx + az * dz;
    const angle = Math.atan2(side, ahead);
    out.steer = clamp(angle * 2.6, -1, 1);

    // Belokan tertajam dalam jarak pengereman menentukan kecepatan.
    let target = this.topSpeed;
    for (let d = 4; d < 12 + speed * 2.2; d += 4) {
      const a = this.pointAt(s + d);
      const b = this.pointAt(s + d + 5);
      const c = this.pointAt(s + d + 10);
      const turn = Math.abs(wrap(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])));
      const radius = 5 / Math.max(turn, 1e-3);
      const corner = Math.sqrt(4.2 * radius);
      target = Math.min(target, Math.sqrt(corner * corner + 2 * 4 * Math.max(0, d - 2)));
    }
    target = Math.max(4, target);
    out.forward = clamp((target - speed) * 0.5, 0, 1);
    out.backward = speed > target + 0.6 ? clamp((speed - target) * 0.3, 0, 1) : 0;
    out.handbrake = false;
  }

  private pointAt(s: number): [number, number] {
    const line = this.tracker.slice(s, s + 0.5);
    return line[0] ?? this.tracker.end;
  }
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
