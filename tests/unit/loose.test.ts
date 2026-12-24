import RAPIER from "@dimforge/rapier3d-compat";
import { describe, expect, it } from "vitest";
import type { ChunkData } from "@/game/geo/mapTypes";
import { FIXED_DT, SPECS, type VehicleKind } from "@/game/vehicle/config";
import { headingOf } from "@/game/vehicle/ChaseCamera";
import { buildChunkGeometry } from "@/game/world/chunkGeometry";
import { createChunkColliders } from "@/game/world/chunkColliders";
import { FURNITURE } from "@/game/world/layers";
import { LOOSE, LOOSE_FIELDS, LOOSE_KINDS } from "@/game/world/looseKinds";
import { LooseProps, type Plot } from "@/game/world/LooseProps";
import { createTestTrack } from "./physicsHarness";
import { chunk, manifest } from "./realMap";

const flat = { v: [], i: [] };
const EMPTY: ChunkData = { ...chunk("0_0"), asphalt: flat, paving: flat, sidewalk: flat, ground: flat, green: flat, water: flat, markings: flat, yard: flat, tactile: flat, fences: [], kerbs: [], ramps: [], banks: [], buildings: [], trees: [], lamps: [], signs: [], furniture: [], wires: [], footbridges: [] };

/** Lintasan lurus dengan satu perabot 20 m di depan kendaraan. */
async function street(kind: number, vehicle: VehicleKind = "hatchback", angle = 0) {
  const track = await createTestTrack(SPECS[vehicle]);
  const geometry = buildChunkGeometry({ ...EMPTY, origin: [0, 0], furniture: [[0, 2000, angle, kind, 0]] }, manifest.waterLevel);
  const gone = new Set<number>();
  const posts = new Map<number, RAPIER.Collider>();
  const colliders = () => createChunkColliders(RAPIER, track.world, geometry, gone, posts);
  colliders();
  const loose = new LooseProps(RAPIER, track.world, () => 0.5);
  const touched: number[] = [];
  const plot: Plot = {
    origin: [0, 0], props: geometry.props, mesh: geometry.buildings, fallen: new Set(),
    free: (first, count) => {
      for (let i = first; i < first + count; i++) {
        gone.add(i);
        const post = posts.get(i);
        if (post) track.world.removeCollider(post, true);
        posts.delete(i);
      }
    },
    touch: (first) => touched.push(first),
  };
  loose.add(plot);
  const { car } = track;
  const drive = (seconds: number, forward: number, each?: () => void) => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      const v = car.body.linvel();
      const { size } = car.spec;
      loose.beforeStep(FIXED_DT, [{ x: car.current.x, z: car.current.z, yaw: headingOf(car.current), vx: v.x, vz: v.z, half: { x: size.w / 2, z: size.l / 2 }, shift: size.z, pushing: forward > 0.3 }]);
      track.step({ forward });
      loose.afterStep();
      each?.();
    }
  };
  /** Titik tengah dan tinggi tertinggi satu benda di buffer gambar. */
  const place = (at: number) => {
    const [first, count] = geometry.props.subarray(at * LOOSE_FIELDS);
    const { position } = geometry.buildings;
    let [x, z, top, low] = [0, 0, -Infinity, Infinity];
    for (let i = first; i < first + count; i++) {
      x += position[i * 3] / count;
      z += position[i * 3 + 2] / count;
      top = Math.max(top, position[i * 3 + 1]);
      low = Math.min(low, position[i * 3 + 1]);
    }
    return { x, z, top, low };
  };
  return { track, car, loose, plot, geometry, posts, gone, touched, drive, place, colliders };
}

describe("benda jalan yang bisa roboh", () => {
  it("setiap benda punya rentang vertex sendiri yang berada di tapaknya", () => {
    const seen = new Set<number>();
    for (const id of ["0_0", "-1_-2", "2_-1", "1_1", "0_2"]) {
      const { props, buildings, poles } = buildChunkGeometry(chunk(id), manifest.waterLevel);
      let last = 0;
      for (let i = 0; i < props.length; i += LOOSE_FIELDS) {
        const [first, count, x, z, , hf, hs, pole, many, kind] = props.subarray(i, i + LOOSE_FIELDS);
        seen.add(kind);
        expect(first).toBeGreaterThanOrEqual(last);
        last = first + count;
        expect(count).toBeGreaterThan(8);
        expect(last * 3).toBeLessThanOrEqual(buildings.position.length);
        for (let k = first; k < last; k++) expect(Math.hypot(buildings.position[k * 3] - x, buildings.position[k * 3 + 2] - z)).toBeLessThan(Math.hypot(hf, hs) + 0.9);
        for (let k = pole; k < pole + many; k++) expect(Math.hypot(poles[k * 4] - x, poles[k * 4 + 1] - z)).toBeLessThan(1.2);
        expect(LOOSE_KINDS[kind]).toBeDefined();
      }
    }
    for (const kind of [LOOSE.cart, LOOSE.pot, LOOSE.crate, LOOSE.stool, LOOSE.bins, LOOSE.cone, LOOSE.planter]) expect(seen.has(kind), String(kind)).toBe(true);
  });

  it.each([["gerobak", FURNITURE.cart, 0.72], ["tong sampah", FURNITURE.bin, 0.85], ["pot", FURNITURE.pots, 0.85], ["becak", FURNITURE.becak, 0.72]] as const)("%s roboh diterjang mobil 40 km/jam tanpa menghentikan atau mengangkat mobilnya", async (_, kind, keep) => {
    const t = await street(kind);
    t.car.place(0, 8, 0, 1);
    t.car.body.setLinvel({ x: 0, y: 0, z: 11.2 }, true);
    const before = t.place(0);
    let high = 0;
    t.drive(1.4, 0.2, () => (high = Math.max(high, t.car.current.y)));
    expect(t.loose.knocks.length).toBeGreaterThan(0);
    expect(t.plot.fallen.has(0)).toBe(true);
    expect(t.car.speed).toBeGreaterThan(11.2 * keep * 0.8);
    expect(high - SPECS.hatchback.wheel.radius).toBeLessThan(0.62);
    expect(t.car.upright).toBeGreaterThan(0.98);
    t.drive(4, 0);
    t.loose.draw(1);
    const after = t.place(0);
    expect(t.touched).toContain(t.geometry.props[0]);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(1.5);
    // Tergeletak di tanah, tidak melayang dan tidak tenggelam.
    expect(after.low).toBeGreaterThan(-0.12);
    expect(after.low).toBeLessThan(0.3);
  });

  it("gerobak menahan mobil yang merayap, lalu roboh bila gas tetap diinjak", async () => {
    const t = await street(FURNITURE.cart);
    t.car.place(0, 16.2, 0, 1);
    t.car.body.setLinvel({ x: 0, y: 0, z: 1.3 }, true);
    t.drive(1.5, 0);
    expect(t.plot.fallen.has(0)).toBe(false);
    expect(t.car.current.z).toBeLessThan(18);
    t.drive(3, 0.6);
    expect(t.plot.fallen.has(0)).toBe(true);
    expect(t.car.current.z).toBeGreaterThan(18.5);
  });

  it("yang sudah roboh tidak lagi menghalangi, juga setelah chunk dimuat ulang", async () => {
    const t = await street(FURNITURE.bin);
    t.car.place(0, 12, 0, 1);
    t.car.body.setLinvel({ x: 0, y: 0, z: 12 }, true);
    t.drive(1.5, 0);
    expect(t.posts.size).toBe(0);
    t.loose.remove(t.plot);
    expect(t.loose.count).toBe(0);
    t.loose.add(t.plot);
    t.colliders();
    expect(t.posts.size).toBe(0);
    t.car.place(0, 12, 0, 1);
    t.car.body.setLinvel({ x: 0, y: 0, z: 12 }, true);
    t.drive(1.2, 0);
    expect(t.loose.knocks.length).toBe(1);
    expect(t.car.current.z).toBeGreaterThan(22);
  });

  it("badan fisika yang hidup dibatasi", async () => {
    const t = await street(FURNITURE.bin);
    const many: Plot[] = Array.from({ length: 60 }, () => ({ ...t.plot, fallen: new Set<number>() }));
    for (const plot of many) t.loose.add(plot);
    const bodies = t.track.world.bodies.len();
    t.car.place(0, 17, 0, 1);
    t.car.body.setLinvel({ x: 0, y: 0, z: 10 }, true);
    t.drive(0.3, 0);
    expect(t.loose.count).toBeGreaterThan(55);
    expect(t.track.world.bodies.len() - bodies).toBeLessThanOrEqual(44);
  });
});
