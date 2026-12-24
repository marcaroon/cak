import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ChaseCamera, headingOf } from "@/game/vehicle/ChaseCamera";
import { SPECS, type VehicleKind } from "@/game/vehicle/config";
import { createTestTrack, kmh } from "./physicsHarness";

const DEG = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Setir kendaraan menurut rencana `[detik, setir, gas]`, lalu ukur putaran kamera dan mobilnya. */
async function film(kind: VehicleKind, from: number, plan: readonly (readonly [number, number, number])[], fps = 60) {
  const t = await createTestTrack(SPECS[kind]);
  const { car } = t;
  const chase = new ChaseCamera(RAPIER, t.world);
  const view = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 100);
  const aim = new THREE.Vector3();
  const scale = car.spec.camera;
  t.until(() => kmh(car.speed) >= from, { forward: 1 });
  chase.snap(car.current, scale);
  let last = headingOf(car.current);
  let body = last;
  let spin = 0;
  let tick = 0;
  const every = 60 / fps;
  const out = { peak: 0, jerk: 0, turned: 0, carPeak: 0, carTurned: 0, lag: 0, rest: 0 };
  for (const [seconds, steer, forward] of plan) {
    t.run(seconds, { steer, forward }, () => {
      if (++tick % every) return;
      const v = car.body.linvel();
      chase.update(1 / fps, view, { pose: car.current, speed: car.speed, vx: v.x, vz: v.z, steer: car.steer, scale });
      view.getWorldDirection(aim);
      const yaw = Math.atan2(aim.x, aim.z);
      const heading = headingOf(car.current);
      const now = wrap(yaw - last) * fps * DEG;
      const own = Math.abs(wrap(heading - body)) * DEG;
      out.peak = Math.max(out.peak, Math.abs(now));
      out.jerk = Math.max(out.jerk, Math.abs(now - spin) * fps);
      out.turned += Math.abs(now) / fps;
      out.carPeak = Math.max(out.carPeak, own * fps);
      out.carTurned += own;
      out.rest = Math.abs(wrap(heading - yaw)) * DEG;
      out.lag = Math.max(out.lag, out.rest);
      [last, body, spin] = [yaw, heading, now];
    });
  }
  return out;
}

const WEAVE = [1, -1, 1, -1, 1, -1].flatMap((s) => [[0.45, s, 0.6], [0.15, 0, 0.6]] as const);

describe.each(["hatchback", "motor", "citycar", "sedan", "suv", "boxtruck", "bebek"] as const)("kamera %s tidak memusingkan", (kind) => {
  it("setir kiri-kanan tidak mengayun layar", async () => {
    const f = await film(kind, 50, WEAVE);
    // Zigzagnya harus sungguh tajam supaya pemeriksaannya berarti; truk memang berputar lebih lambat.
    expect(f.carPeak).toBeGreaterThan(kind === "boxtruck" ? 40 : 60);
    expect(f.peak).toBeLessThan(f.carPeak * 0.5);
    expect(f.turned).toBeLessThan(f.carTurned * 0.5);
    expect(f.jerk).toBeLessThan(200);
  });

  it.each([60, 30])("di simpang 90 derajat pada %i FPS berputar lebih pelan daripada mobilnya, tetapi jalan tujuannya tetap terlihat", async (fps) => {
    const f = await film(kind, 40, [[1.35, 1, 1], [2, 0, 1]], fps);
    expect(f.peak).toBeLessThan(f.carPeak);
    expect(f.jerk).toBeLessThan(260);
    // Separuh lebar pandangan di layar 16:9 adalah 44,6 derajat.
    expect(f.lag).toBeLessThan(36);
    expect(f.rest).toBeLessThan(5);
  });
});
