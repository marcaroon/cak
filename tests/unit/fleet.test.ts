import { describe, expect, it } from "vitest";
import { headingOf } from "@/game/vehicle/ChaseCamera";
import { rideHeight, SPECS, type VehicleKind } from "@/game/vehicle/config";
import { createTestTrack, kmh } from "./physicsHarness";

/** Batas wajar: 0-40 km/jam (detik), laju puncak (km/jam), jarak henti dari 40 km/jam (m), radius putar (m). */
const LIMITS: Record<VehicleKind, { to40: [number, number]; top: [number, number]; stop: number; radius: number }> = {
  hatchback: { to40: [2, 5.5], top: [140, 200], stop: 10, radius: 6 },
  mpv: { to40: [2, 6], top: [130, 200], stop: 10, radius: 7 },
  angkot: { to40: [2.5, 7], top: [90, 160], stop: 11, radius: 6 },
  pickup: { to40: [2, 6.5], top: [110, 180], stop: 11, radius: 7 },
  bus: { to40: [4, 14], top: [60, 110], stop: 15, radius: 12 },
  motor: { to40: [2, 6], top: [75, 125], stop: 11, radius: 5 },
  citycar: { to40: [2, 6], top: [115, 170], stop: 10, radius: 5.5 },
  sedan: { to40: [2, 5.5], top: [150, 215], stop: 10, radius: 7 },
  suv: { to40: [2, 6], top: [125, 190], stop: 11, radius: 7 },
  boxtruck: { to40: [3, 9], top: [75, 125], stop: 12.5, radius: 9 },
  bebek: { to40: [2, 6.5], top: [70, 115], stop: 12, radius: 5 },
};

describe.each(Object.keys(SPECS) as VehicleKind[])("fisika %s", (kind) => {
  const spec = SPECS[kind];
  const limit = LIMITS[kind];

  it("berdiri diam pada tinggi yang benar", async () => {
    const t = await createTestTrack(spec);
    t.run(2);
    expect(t.car.current.y).toBeCloseTo(rideHeight(spec), 1);
    expect(Math.hypot(t.car.current.x, t.car.current.z)).toBeLessThan(0.05);
    expect(t.car.upright).toBeGreaterThan(0.99);
  });

  it("berakselerasi, mencapai laju puncak, dan berhenti dengan wajar", async () => {
    const t = await createTestTrack(spec);
    const to40 = t.until(() => kmh(t.car.speed) > 40, { forward: 1 });
    const from = t.car.current.z;
    t.until(() => t.car.speed < 0.3, { backward: 1 });
    const stop = t.car.current.z - from;
    t.run(70, { forward: 1 });
    const top = kmh(t.car.speed);
    if (process.env.TELEMETRY) console.log(kind, { to40: to40.toFixed(2), stop: stop.toFixed(1), top: top.toFixed(0) });
    expect(to40).toBeGreaterThan(limit.to40[0]);
    expect(to40).toBeLessThan(limit.to40[1]);
    expect(stop).toBeLessThan(limit.stop);
    expect(top).toBeGreaterThan(limit.top[0]);
    expect(top).toBeLessThan(limit.top[1]);
  });

  it("berputar di radius wajar dan tidak terguling saat setir penuh di 60 km/jam", async () => {
    const t = await createTestTrack(spec);
    let far = 0;
    t.until(() => kmh(t.car.speed) > 9, { forward: 0.4 });
    const start = { ...t.car.current };
    t.run(14, { forward: 0.25, steer: 1 }, () => (far = Math.max(far, Math.hypot(t.car.current.x - start.x, t.car.current.z - start.z))));
    expect(far / 2).toBeLessThan(limit.radius);
    const u = await createTestTrack(spec);
    u.until(() => kmh(u.car.speed) > 60, { forward: 1 });
    let upright = 1;
    u.run(5, { forward: 0.6, steer: 1 }, () => (upright = Math.min(upright, u.car.upright)));
    if (process.env.TELEMETRY) console.log(kind, { radius: (far / 2).toFixed(1), upright: upright.toFixed(3) });
    expect(upright).toBeGreaterThan(0.85);
  });
});

/** Panjang jalan yang terpakai untuk berbelok 90 derajat sambil gas tetap ditahan, meter. Simpang jalan kampung selebar 6 m. */
const CORNER: Record<VehicleKind, number> = { hatchback: 9, mpv: 9, angkot: 10, pickup: 10, bus: 14, motor: 11, citycar: 9, sedan: 9.5, suv: 10, boxtruck: 12, bebek: 11 };

describe("belok di simpang kota", () => {
  it.each(Object.keys(SPECS) as VehicleKind[])("%s masuk belokan 90 derajat dari 40 km/jam tanpa berhenti", async (kind) => {
    const t = await createTestTrack(SPECS[kind]);
    t.until(() => kmh(t.car.speed) >= 40, { forward: 1 });
    const from = t.car.current.z;
    const before = headingOf(t.car.current);
    let ahead = 0;
    const time = t.until(() => {
      ahead = Math.max(ahead, t.car.current.z - from);
      return headingOf(t.car.current) - before > Math.PI / 2;
    }, { forward: 1, steer: 1 }, 5);
    if (process.env.TELEMETRY) console.log(kind, { ahead: ahead.toFixed(1), time: time.toFixed(2), out: kmh(t.car.speed).toFixed(0) });
    expect(time).toBeLessThan(2.6);
    expect(ahead).toBeLessThan(CORNER[kind]);
    expect(kmh(t.car.speed)).toBeGreaterThan(15);
    // Keluar tikungan harus langsung lurus lagi, bukan melintir.
    t.run(0.8, { forward: 1 });
    expect(Math.abs(t.car.body.angvel().y)).toBeLessThan(0.08);
    expect(t.car.upright).toBeGreaterThan(0.97);
  });
});

describe.each(["motor", "bebek"] as const)("%s", (kind) => {
  it.each([[40, 0], [50, 0], [80, 0], [40, 1], [50, 1], [80, 1]])("belok ditahan pada %i km/jam (basah %i) tidak melintir, dan lurus lagi begitu dilepas", async (speed, wet) => {
    const t = await createTestTrack(SPECS[kind]);
    t.car.wet = wet;
    t.until(() => kmh(t.car.speed) >= speed, { forward: 1 });
    let slide = 0;
    t.run(3, { forward: 0.5, steer: 1 }, () => (slide = Math.max(slide, Math.abs(t.car.driftAngle))));
    expect(slide).toBeLessThan(0.2);
    expect(kmh(t.car.speed)).toBeGreaterThan(speed * 0.6);
    t.run(0.5, { forward: 0.5 });
    expect(Math.abs(t.car.body.angvel().y)).toBeLessThan(0.05);
  });
});

describe("motor", () => {
  it("ketukan singkat hanya menggeser arah sedikit", async () => {
    for (const kind of ["motor", "hatchback", "bebek", "citycar", "sedan", "suv"] as const) for (const speed of [30, 50, 80]) {
      const t = await createTestTrack(SPECS[kind]);
      t.until(() => kmh(t.car.speed) >= speed, { forward: 1 });
      const before = headingOf(t.car.current);
      t.run(0.1, { forward: 0.3, steer: 1 });
      t.run(1, { forward: 0.3 });
      const turned = headingOf(t.car.current) - before;
      expect(turned, `${kind} ${speed}`).toBeGreaterThan(0.008);
      expect(turned, `${kind} ${speed}`).toBeLessThan(0.066);
    }
  });

  it("rebah ke arah tikungan dan turun dari trotoar tanpa jatuh", async () => {
    const t = await createTestTrack(SPECS.motor);
    t.addBox("ground", 0, 0.06, 0, 3, 0.06, 4);
    t.car.place(0, 0, 0, 1, 0.12);
    t.until(() => t.car.current.z > 12, { forward: 0.8 }, 12);
    expect(t.car.current.y).toBeCloseTo(rideHeight(SPECS.motor), 1);
    t.until(() => t.car.speed > 9, { forward: 1 });
    t.run(1.2, { forward: 0.4, steer: 1 });
    // Setir positif berarti ke kiri; miring positif juga ke kiri.
    expect(t.car.lean).toBeGreaterThan(0.25);
    expect(t.car.upright).toBeGreaterThan(0.99);
  });

  it("jalan basah memperpanjang jarak henti", async () => {
    const distance = async (wet: number) => {
      const t = await createTestTrack(SPECS.hatchback);
      t.car.wet = wet;
      t.until(() => t.car.speed > 16, { forward: 1 });
      const from = t.car.current.z;
      t.until(() => t.car.speed < 0.3, { backward: 1 });
      return t.car.current.z - from;
    };
    const [dry, wet] = [await distance(0), await distance(1)];
    expect(wet).toBeGreaterThan(dry * 1.15);
    expect(wet).toBeLessThan(dry * 1.6);
  });
});
