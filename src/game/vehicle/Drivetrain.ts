import { VEHICLE, type VehicleSpec } from "./config";

/** -1 mundur, 0 netral, lalu gigi maju. */
export type Gear = number;

const RAD_PER_S_TO_RPM = 60 / (2 * Math.PI);

export function torqueAt(rpm: number, engine = VEHICLE.engine): number {
  const curve = engine.torqueCurve;
  for (let i = 1; i < curve.length; i++) {
    const [r1, t1] = curve[i];
    if (rpm <= r1) {
      const [r0, t0] = curve[i - 1];
      return engine.peakTorque * (t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0));
    }
  }
  return 0;
}

/** Mesin dan transmisi otomatis. Menghasilkan gaya dorong total di roda penggerak. */
export class Drivetrain {
  gear: Gear = 1;
  rpm: number;
  private shiftTimer = 0;
  private holdTimer = 0;

  constructor(private readonly spec: VehicleSpec = VEHICLE) {
    this.rpm = spec.engine.idleRpm;
  }

  reset(): void {
    this.gear = 1;
    this.rpm = this.spec.engine.idleRpm;
    this.shiftTimer = 0;
    this.holdTimer = 0;
  }

  private ratio(gear: Gear): number {
    const { engine } = this.spec;
    if (gear === 0) return 0;
    return (gear < 0 ? engine.reverseGear : engine.gears[gear - 1]) * engine.finalDrive;
  }

  private wheelRpm(speed: number, gear: Gear): number {
    return (Math.abs(speed) / this.spec.wheel.radius) * this.ratio(gear) * RAD_PER_S_TO_RPM;
  }

  /** `speed` positif saat maju. Mengembalikan gaya dalam newton, negatif untuk mundur. */
  update(dt: number, speed: number, throttle: number): number {
    const { engine, wheel } = this.spec;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    this.holdTimer = Math.max(0, this.holdTimer - dt);
    if (this.gear > 0) this.autoShift(speed, throttle);

    const wheelRpm = this.wheelRpm(speed, this.gear);
    // Kopling selip di kecepatan rendah: rpm mengikuti pedal, bukan roda.
    const launchRpm = engine.idleRpm + throttle * 0.265625 * engine.redlineRpm;
    const targetRpm = Math.max(launchRpm, wheelRpm);
    const response = this.shiftTimer > 0 ? 14 : 22;
    this.rpm += (Math.min(targetRpm, engine.redlineRpm + 150) - this.rpm) * Math.min(1, response * dt);

    if (throttle <= 0 || this.gear === 0) return 0;
    if (this.gear < 0 && speed < -engine.maxReverseSpeed) return 0;
    const cut = this.shiftTimer > 0 ? 0.25 : 1;
    const torque = torqueAt(Math.max(launchRpm, wheelRpm), engine) * throttle * cut;
    const force = (torque * this.ratio(this.gear) * engine.efficiency) / wheel.radius;
    return this.gear < 0 ? -force * 0.75 : force;
  }

  private autoShift(speed: number, throttle: number): void {
    if (this.shiftTimer > 0 || this.holdTimer > 0) return;
    const rpm = this.wheelRpm(speed, this.gear);
    // Titik pindah gigi mengikuti rentang putaran mesin masing-masing.
    const { engine } = this.spec;
    const k = engine.redlineRpm / 6400;
    const upAt = (2700 + 3250 * throttle) * k;
    const downAt = (1250 + 1500 * throttle) * k;
    if (rpm > upAt && this.gear < engine.gears.length) this.shift((this.gear + 1) as Gear);
    else if (rpm < downAt && this.gear > 1) {
      const lower = (this.gear - 1) as Gear;
      // Jangan turun gigi bila langsung melewati batas naik.
      if (this.wheelRpm(speed, lower) < upAt - 350 * k) this.shift(lower);
    }
  }

  private shift(gear: Gear): void {
    this.gear = gear;
    this.shiftTimer = this.spec.engine.shiftTime;
    this.holdTimer = 0.55;
  }

  engage(gear: Gear): void {
    if (this.gear !== gear) {
      this.gear = gear;
      this.shiftTimer = 0;
      this.holdTimer = 0.3;
    }
  }
}
