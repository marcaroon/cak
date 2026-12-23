import RAPIER from "@dimforge/rapier3d-compat";
import { GROUND_GROUPS, WALL_GROUPS } from "@/game/core/collisionGroups";
import { FIXED_DT, VEHICLE, type VehicleSpec } from "@/game/vehicle/config";
import { NEUTRAL_INPUT, type DriverInput } from "@/game/vehicle/driverInput";
import { VehicleSim } from "@/game/vehicle/VehicleSim";

let ready: Promise<void> | null = null;

/** "Lintasan uji" sintetis: lantai datar, hanya untuk pengujian fisika. */
export async function createTestTrack(spec: VehicleSpec = VEHICLE) {
  ready ??= RAPIER.init();
  await ready;
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0).setCollisionGroups(GROUND_GROUPS));
  world.step();
  const car = new VehicleSim(RAPIER, world, spec);
  car.place(0, 0, 0, 1);
  const track = {
    world,
    car,
    time: 0,
    addBox(kind: "ground" | "wall", x: number, y: number, z: number, hx: number, hy: number, hz: number) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setCollisionGroups(kind === "ground" ? GROUND_GROUPS : WALL_GROUPS));
    },
    step(input: Partial<DriverInput> = {}) {
      car.beforeStep(FIXED_DT, { ...NEUTRAL_INPUT, ...input });
      world.step();
      car.afterStep();
      track.time += FIXED_DT;
    },
    run(seconds: number, input: Partial<DriverInput> = {}, each?: () => void) {
      for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        track.step(input);
        each?.();
      }
    },
    /** Jalankan sampai kondisi terpenuhi; kembalikan durasi simulasi atau Infinity. */
    until(done: () => boolean, input: Partial<DriverInput>, limit = 60) {
      const start = track.time;
      while (track.time - start < limit) {
        if (done()) return track.time - start;
        track.step(input);
      }
      return Infinity;
    },
  };
  track.run(1);
  return track;
}

export const kmh = (v: number) => v * 3.6;
