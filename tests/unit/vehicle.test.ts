import { describe, expect, it } from "vitest";
import { rideHeight, VEHICLE } from "@/game/vehicle/config";
import { gripCurve, steeringLimit } from "@/game/vehicle/VehicleSim";
import { createTestTrack, kmh } from "./physicsHarness";

const report = (label: string, value: number | string) => {
  if (process.env.TELEMETRY) console.log(`${label}: ${typeof value === "number" ? value.toFixed(2) : value}`);
};

describe("diam dan suspensi", () => {
  it("duduk stabil di ketinggian yang dihitung", async () => {
    const t = await createTestTrack();
    t.run(3);
    expect(t.car.current.y).toBeCloseTo(rideHeight(VEHICLE), 1);
    expect(Math.hypot(t.car.current.x, t.car.current.z)).toBeLessThan(0.05);
    expect(t.car.wheels.every((w) => w.grounded)).toBe(true);
    report("tinggi diam", t.car.current.y);
  });
});

describe("akselerasi dan pengereman", () => {
  it("mencapai 100 km/jam dalam 7 sampai 11 detik tanpa melenceng", async () => {
    const t = await createTestTrack();
    const to50 = t.until(() => kmh(t.car.speed) >= 50, { forward: 1 });
    const to100 = to50 + t.until(() => kmh(t.car.speed) >= 100, { forward: 1 });
    report("0-50 km/jam (s)", to50);
    report("0-100 km/jam (s)", to100);
    expect(to50).toBeLessThan(4.5);
    expect(to100).toBeGreaterThan(6);
    expect(to100).toBeLessThan(11);
    expect(Math.abs(t.car.current.x)).toBeLessThan(0.5);
  });

  it("kecepatan puncak wajar untuk hatchback", async () => {
    const t = await createTestTrack();
    t.run(45, { forward: 1 });
    report("kecepatan puncak (km/jam)", kmh(t.car.speed));
    expect(kmh(t.car.speed)).toBeGreaterThan(150);
    expect(kmh(t.car.speed)).toBeLessThan(195);
    expect(t.car.drivetrain.gear).toBe(5);
  });

  it("berhenti dari 60 km/jam dalam jarak realistis dan tetap lurus", async () => {
    const t = await createTestTrack();
    t.until(() => kmh(t.car.speed) >= 60, { forward: 1 });
    const z = t.car.current.z;
    t.until(() => t.car.speed < 0.3, { backward: 1 }, 10);
    const distance = t.car.current.z - z;
    report("jarak rem 60-0 (m)", distance);
    expect(distance).toBeGreaterThan(11);
    expect(distance).toBeLessThan(22);
    expect(Math.abs(t.car.current.x)).toBeLessThan(0.4);
  });

  it("tetap diam setelah pedal dilepas", async () => {
    const t = await createTestTrack();
    t.run(2, { forward: 1 });
    t.until(() => t.car.speed < 1, { backward: 0.6 }, 10);
    t.run(2);
    const z = t.car.current.z;
    t.run(3);
    expect(Math.abs(t.car.current.z - z)).toBeLessThan(0.02);
  });
});

describe("gigi mundur", () => {
  it("S mengerem dulu, lalu mundur setelah jeda, dan W mengembalikan ke maju", async () => {
    const t = await createTestTrack();
    t.run(2.5, { forward: 1 });
    expect(t.car.speed).toBeGreaterThan(8);
    t.run(0.3, { backward: 1 });
    expect(t.car.drivetrain.gear).toBeGreaterThan(0);
    expect(t.car.braking).toBe(true);
    const wait = t.until(() => t.car.drivetrain.gear === -1, { backward: 1 }, 6);
    expect(wait).toBeLessThan(6);
    t.run(3, { backward: 1 });
    report("kecepatan mundur (km/jam)", kmh(t.car.speed));
    expect(kmh(t.car.speed)).toBeLessThan(-15);
    expect(kmh(t.car.speed)).toBeGreaterThan(-40);
    t.run(4, { forward: 1 });
    expect(t.car.drivetrain.gear).toBeGreaterThan(0);
    expect(t.car.speed).toBeGreaterThan(5);
  });
});

describe("kemudi", () => {
  const circle = async (speedKmh: number) => {
    const t = await createTestTrack();
    const hold = () => ({ forward: kmh(t.car.speed) < speedKmh ? 0.7 : 0, steer: 1 });
    for (let i = 0; i < 60 * 5; i++) t.step(hold());
    let minX = Infinity;
    let maxX = -Infinity;
    let speed = 0;
    let n = 0;
    for (let i = 0; i < 60 * 12; i++) {
      t.step(hold());
      minX = Math.min(minX, t.car.current.x);
      maxX = Math.max(maxX, t.car.current.x);
      speed += t.car.speed;
      n++;
    }
    const radius = (maxX - minX) / 2;
    const v = speed / n;
    return { radius, v, lateralG: (v * v) / radius / 9.81, t };
  };

  it("radius putar parkir di bawah 5,5 m", async () => {
    const r = await circle(9);
    report("radius putar 9 km/jam (m)", r.radius);
    expect(r.radius).toBeLessThan(5.5);
    expect(r.radius).toBeGreaterThan(3);
  });

  it("menikung mendekati batas grip pada 60 km/jam tanpa terguling atau melintir", async () => {
    const r = await circle(60);
    report("60 km/jam radius (m)", r.radius);
    report("60 km/jam lateral (g)", r.lateralG);
    report("60 km/jam sudut geser (rad)", r.t.car.driftAngle);
    expect(r.lateralG).toBeGreaterThan(0.75);
    expect(r.t.car.upright).toBeGreaterThan(0.95);
    expect(Math.abs(r.t.car.driftAngle)).toBeLessThan(0.3);
  });

  it("belok kiri saat steer positif (sumbu +X untuk mobil yang menghadap +Z)", async () => {
    const t = await createTestTrack();
    t.run(2, { forward: 0.6 });
    t.run(1, { forward: 0.4, steer: 1 });
    expect(t.car.current.x).toBeGreaterThan(0.5);
  });

  it("batas sudut mengecil seiring kecepatan", () => {
    expect(steeringLimit(2)).toBeGreaterThan(0.6);
    expect(steeringLimit(30)).toBeLessThan(0.1);
    expect(steeringLimit(15)).toBeGreaterThan(steeringLimit(25));
  });

  it("setir kembali ke tengah setelah dilepas", async () => {
    const t = await createTestTrack();
    t.run(2, { forward: 1 });
    t.run(0.6, { forward: 0.4, steer: 1 });
    expect(Math.abs(t.car.steer)).toBeGreaterThan(0.08);
    t.run(0.5, { forward: 0.4 });
    expect(Math.abs(t.car.steer)).toBeLessThan(0.03);
  });

  it("stabil saat setir dibanting kiri-kanan pada 90 km/jam", async () => {
    const t = await createTestTrack();
    t.until(() => kmh(t.car.speed) >= 90, { forward: 1 });
    let worst = 0;
    for (let i = 0; i < 6; i++) t.run(0.6, { forward: 0.5, steer: i % 2 ? 1 : -1 }, () => (worst = Math.max(worst, Math.abs(t.car.driftAngle))));
    t.run(1.5, { forward: 0.3 });
    report("slalom 90 sudut geser maks (rad)", worst);
    expect(t.car.upright).toBeGreaterThan(0.97);
    expect(worst).toBeLessThan(0.6);
    expect(Math.abs(t.car.driftAngle)).toBeLessThan(0.1);
  });
});

describe("rem tangan dan drift", () => {
  it("memutar ekor lalu bisa dikendalikan kembali", async () => {
    const t = await createTestTrack();
    t.until(() => kmh(t.car.speed) >= 60, { forward: 1 });
    let worst = 0;
    t.run(0.75, { steer: 1, handbrake: true }, () => (worst = Math.max(worst, Math.abs(t.car.driftAngle))));
    report("sudut drift puncak (rad)", worst);
    expect(worst).toBeGreaterThan(0.25);
    t.run(2.2, { forward: 0.6 });
    report("sudut setelah pulih (rad)", t.car.driftAngle);
    report("kecepatan setelah drift (km/jam)", kmh(t.car.speed));
    expect(Math.abs(t.car.driftAngle)).toBeLessThan(0.15);
    expect(t.car.speed).toBeGreaterThan(5);
    expect(t.car.upright).toBeGreaterThan(0.95);
  });

  it("grip turun setelah puncak tetapi tidak hilang", () => {
    expect(gripCurve(0)).toBe(0);
    expect(gripCurve(0.13)).toBeCloseTo(1, 2);
    expect(gripCurve(0.6)).toBeCloseTo(0.8, 2);
    expect(gripCurve(0.05)).toBeGreaterThan(0.4);
  });
});

describe("permukaan dan benturan", () => {
  it("naik dan turun trotoar 12 cm tanpa tersangkut", async () => {
    const t = await createTestTrack();
    t.addBox("ground", 0, 0.06, 20, 10, 0.06, 5);
    t.step();
    t.run(8, { forward: 0.35 });
    expect(t.car.current.z).toBeGreaterThan(28);
    expect(t.car.upright).toBeGreaterThan(0.98);
  });

  it("menabrak tembok pada 80 km/jam tanpa tembus dan terdeteksi sebagai benturan", async () => {
    const t = await createTestTrack();
    t.addBox("wall", 0, 2, 120, 30, 3, 0.15);
    t.step();
    let impact = 0;
    t.run(12, { forward: 1 }, () => (impact = Math.max(impact, t.car.impact)));
    report("benturan (m/s)", impact);
    expect(t.car.current.z).toBeLessThan(120);
    expect(impact).toBeGreaterThan(3);
  });

  it("bisa mundur dari tembok setelah menabrak", async () => {
    const t = await createTestTrack();
    t.addBox("wall", 0, 2, 25, 30, 3, 0.3);
    t.step();
    t.run(5, { forward: 1 });
    const z = t.car.current.z;
    t.run(3, { backward: 1 });
    expect(t.car.current.z).toBeLessThan(z - 4);
  });
});

describe("reset dan determinisme", () => {
  it("place() menghapus kecepatan, putaran, dan kemudi", async () => {
    const t = await createTestTrack();
    t.run(4, { forward: 1, steer: 0.5 });
    t.car.place(50, -20, 1, 0);
    const v = t.car.body.linvel();
    const w = t.car.body.angvel();
    expect(Math.hypot(v.x, v.y, v.z, w.x, w.y, w.z)).toBe(0);
    expect(t.car.steer).toBe(0);
    t.run(1);
    expect(t.car.current.x).toBeCloseTo(50, 1);
    t.run(2, { forward: 0.5 });
    expect(t.car.current.x).toBeGreaterThan(51); // menghadap +X
  });

  it("input yang sama menghasilkan lintasan yang sama", async () => {
    const drive = async () => {
      const t = await createTestTrack();
      t.run(3, { forward: 1 });
      t.run(1, { forward: 0.5, steer: -1 });
      t.run(1, { steer: 1, handbrake: true });
      return { ...t.car.current };
    };
    expect(await drive()).toEqual(await drive());
  });
});
