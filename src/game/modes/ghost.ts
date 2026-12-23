import type { Pose } from "../vehicle/VehicleSim";

/** t, x, y, z, qx, qy, qz, qw */
export const GHOST_STRIDE = 8;
const SAMPLE_STEPS = 6;

/** Merekam pose mobil sepuluh kali per detik simulasi. */
export class GhostRecorder {
  private samples: number[] = [];
  private steps = 0;

  reset(): void {
    this.samples = [];
    this.steps = 0;
  }

  record(time: number, pose: Pose, force = false): void {
    if (this.steps++ % SAMPLE_STEPS !== 0 && !force) return;
    const last = this.samples.length - GHOST_STRIDE;
    if (last >= 0 && time <= this.samples[last]) return;
    this.samples.push(time, pose.x, pose.y, pose.z, pose.qx, pose.qy, pose.qz, pose.qw);
  }

  finish(): Float32Array {
    return Float32Array.from(this.samples);
  }
}

/** Memutar ulang rekaman dengan interpolasi. */
export class GhostPlayer {
  private cursor = 0;

  constructor(private readonly samples: Float32Array) {}

  static isValid(samples: unknown): samples is Float32Array {
    if (!(samples instanceof Float32Array) || samples.length < GHOST_STRIDE * 2 || samples.length % GHOST_STRIDE !== 0) return false;
    return samples.every(Number.isFinite);
  }

  get duration(): number {
    return this.samples[this.samples.length - GHOST_STRIDE];
  }

  sample(time: number, out: Pose): boolean {
    const d = this.samples;
    const count = d.length / GHOST_STRIDE;
    if (time > this.duration) return false;
    if (time < d[this.cursor * GHOST_STRIDE]) this.cursor = 0;
    while (this.cursor < count - 2 && d[(this.cursor + 1) * GHOST_STRIDE] <= time) this.cursor++;
    const a = this.cursor * GHOST_STRIDE;
    const b = a + GHOST_STRIDE;
    const span = d[b] - d[a];
    const t = span > 0 ? Math.min(1, Math.max(0, (time - d[a]) / span)) : 0;
    const mix = (k: number) => d[a + k] + (d[b + k] - d[a + k]) * t;
    out.x = mix(1);
    out.y = mix(2);
    out.z = mix(3);
    // q dan -q adalah putaran yang sama; pilih jalur terpendek.
    const sign = d[a + 4] * d[b + 4] + d[a + 5] * d[b + 5] + d[a + 6] * d[b + 6] + d[a + 7] * d[b + 7] < 0 ? -1 : 1;
    const q = [4, 5, 6, 7].map((k) => d[a + k] * (1 - t) + d[b + k] * sign * t);
    const n = Math.hypot(...q) || 1;
    [out.qx, out.qy, out.qz, out.qw] = q.map((v) => v / n);
    return true;
  }
}
