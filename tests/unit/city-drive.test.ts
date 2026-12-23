import { describe, expect, it } from "vitest";
import { RoadGraph } from "@/game/geo/roadGraph";
import { Autopilot } from "@/game/modes/Autopilot";
import { RouteTracker } from "@/game/modes/RouteTracker";
import { TimeTrial } from "@/game/modes/TimeTrial";
import { FIXED_DT } from "@/game/vehicle/config";
import { NEUTRAL_INPUT } from "@/game/vehicle/driverInput";
import { createCity, graphFile, manifest, route } from "./realMap";

describe("berkendara di peta asli", () => {
  it("menyelesaikan rute Hafal Surabaya dari awal sampai akhir lewat fisika penuh", async () => {
    const city = await createCity();
    const { car, world } = city;
    const start = new RoadGraph(graphFile).poseOnRoad(route.start.x, route.start.z, route.start)!;
    city.ensure(start.x, start.z);
    world.step();
    car.place(start.x, start.z, start.dx, start.dz);
    const trial = new TimeTrial(route);
    const pilot = new Autopilot(new RouteTracker(route), car);
    const input = { ...NEUTRAL_INPUT };
    const problems: string[] = [];
    const chunks = new Set<string>();
    let hits = 0;
    let lowest = Infinity;
    let highest = -Infinity;
    let stopped = 0;
    trial.start();
    for (let step = 0; step < 60 * 480 && trial.state === "running"; step++) {
      if (step % 20 === 0) city.ensure(car.current.x, car.current.z);
      pilot.drive(trial.next, input);
      car.beforeStep(FIXED_DT, input);
      world.step();
      car.afterStep();
      for (const e of trial.step(FIXED_DT, car.previous, car.current)) if (e.type !== "checkpoint" && e.type !== "finish") problems.push(e.type);
      if (car.impact > 0.5) hits++;
      if (step > 60) {
        lowest = Math.min(lowest, car.current.y);
        highest = Math.max(highest, car.current.y);
        stopped = Math.abs(car.speed) < 0.5 ? stopped + 1 : 0;
        if (stopped > 240) throw new Error(`Mobil tersangkut di (${car.current.x.toFixed(1)}, ${car.current.z.toFixed(1)}) sebelum checkpoint ${trial.next + 1}`);
      }
      chunks.add(`${Math.floor(car.current.x / manifest.chunkSize)}_${Math.floor(car.current.z / manifest.chunkSize)}`);
    }
    if (process.env.TELEMETRY) console.log({ time: trial.time, hits, lowest, highest, chunks: chunks.size, loaded: city.loaded.size, problems });
    expect(trial.state).toBe("finished");
    expect(trial.splits).toHaveLength(route.checkpoints.length);
    expect(problems).toEqual([]);
    expect(chunks.size).toBeGreaterThan(5);
    // Tidak jatuh menembus jalan dan tidak terlempar di sambungan permukaan.
    expect(lowest).toBeGreaterThan(0.4);
    expect(highest).toBeLessThan(0.85);
    expect(hits).toBe(0);
  }, 120_000);

  it("titik awal bebas dari gedung dan mobil diam di sana", async () => {
    const city = await createCity();
    const pose = new RoadGraph(graphFile).poseOnRoad(manifest.spawn.x, manifest.spawn.z, manifest.spawn)!;
    city.ensure(pose.x, pose.z);
    city.world.step();
    city.car.place(pose.x, pose.z, pose.dx, pose.dz);
    for (let i = 0; i < 180; i++) {
      city.car.beforeStep(FIXED_DT, NEUTRAL_INPUT);
      city.world.step();
      city.car.afterStep();
    }
    expect(Math.hypot(city.car.current.x - pose.x, city.car.current.z - pose.z)).toBeLessThan(0.1);
    expect(city.car.upright).toBeGreaterThan(0.999);
  });
});
