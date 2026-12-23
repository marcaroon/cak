import type { RouteData } from "../geo/mapTypes";
import { crossGate, type Point2 } from "./gates";

export type TrialEvent =
  | { type: "checkpoint"; index: number; time: number }
  | { type: "finish"; time: number }
  | { type: "wrong-direction" }
  | { type: "wrong-order"; expected: number }
  | { type: "invalid"; reason: "teleport" };

export type TrialState = "ready" | "running" | "finished" | "invalid";

/** Perpindahan terbesar yang wajar dalam satu langkah 1/60 detik: 540 km/jam. */
const MAX_STEP = 2.5;

/** Waktu dan urutan checkpoint, dihitung dari waktu simulasi, bukan jam dinding. */
export class TimeTrial {
  state: TrialState = "ready";
  time = 0;
  next = 0;
  readonly splits: number[] = [];

  constructor(readonly route: RouteData) {}

  start(): void {
    this.state = "running";
    this.time = 0;
    this.next = 0;
    this.splits.length = 0;
  }

  get total(): number {
    return this.route.checkpoints.length;
  }

  /** Panggil sekali per langkah fisika dengan posisi sebelum dan sesudah langkah. */
  step(dt: number, from: Point2, to: Point2): TrialEvent[] {
    if (this.state !== "running") return [];
    if (Math.hypot(to.x - from.x, to.z - from.z) > MAX_STEP) {
      this.state = "invalid";
      return [{ type: "invalid", reason: "teleport" }];
    }
    const before = this.time;
    this.time += dt;
    const { checkpoints } = this.route;
    const events: TrialEvent[] = [];
    const hit = crossGate(checkpoints[this.next], from, to);
    if (hit?.direction === "forward") {
      const time = before + dt * hit.fraction;
      this.splits.push(time);
      if (this.next === checkpoints.length - 1) {
        this.time = time;
        this.state = "finished";
        events.push({ type: "finish", time });
      } else {
        events.push({ type: "checkpoint", index: this.next, time });
        this.next++;
      }
      return events;
    }
    if (hit) events.push({ type: "wrong-direction" });
    for (let i = this.next + 1; i < checkpoints.length; i++) {
      if (crossGate(checkpoints[i], from, to)?.direction === "forward") {
        events.push({ type: "wrong-order", expected: this.next });
        break;
      }
    }
    return events;
  }
}
