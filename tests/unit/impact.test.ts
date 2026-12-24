import RAPIER from "@dimforge/rapier3d-compat";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Aftermath } from "@/game/core/Aftermath";
import type { GameSession } from "@/game/core/GameSession";
import { RoadGraph } from "@/game/geo/roadGraph";
import { addTrip } from "@/game/jobs/ledger";
import { Pedestrians, type CarThreat, type Citizen, type CitizenState, type CrowdFocus, type Errand } from "@/game/people/Pedestrians";
import { ALL_LINES } from "@/game/people/temper";
import { readBodywork, saveBodywork } from "@/game/progress/bodywork";
import { balance, payRepair, readWallet } from "@/game/progress/wallet";
import type { Actor } from "@/game/traffic/Traffic";
import { FIXED_DT, SPECS } from "@/game/vehicle/config";
import { bruise, Damage, lampsOut, MOST_DENTS } from "@/game/vehicle/Damage";
import { createCity, graphFile, manifest } from "./realMap";

const { size } = SPECS.hatchback;
const HALF = { x: size.w / 2, z: size.l / 2 };

function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

beforeAll(() => RAPIER.init());

describe("orang yang tertabrak", () => {
  const graph = new RoadGraph(graphFile);
  const { spawn } = manifest;

  /** Satu warga berdiri di trotoar dekat titik awal, dan kendaraan yang digerakkan tes. */
  async function scene() {
    const city = await createCity();
    for (const dx of [-90, 0, 90]) for (const dz of [-90, 0, 90]) city.ensure(spawn.x + dx, spawn.z + dz);
    city.car.place(spawn.x + 400, spawn.z, 1, 0);
    city.world.step();
    const crowd = new Pedestrians(RAPIER, city.world, graph, () => true, seeded(11));
    crowd.looks = 7;
    crowd.target = 1;
    const car: Required<CarThreat> = { x: 9999, z: 0, yaw: 0, vx: 0, vz: 0, half: HALF, flat: false };
    const focus: CrowdFocus = { x: spawn.x, z: spawn.z, viewX: 0, viewZ: 1, player: null, car };
    for (let i = 0; i < 600 && !crowd.list.length; i++) crowd.update(FIXED_DT, focus);
    const c = crowd.list[0];
    const seen: CitizenState[] = [];
    const run = (seconds: number, each?: () => void) => {
      for (let i = 0; i < seconds * 60; i++) {
        car.x += car.vx * FIXED_DT;
        car.z += car.vz * FIXED_DT;
        crowd.update(FIXED_DT, focus);
        crowd.beforeStep(FIXED_DT, () => [car]);
        city.world.step();
        crowd.afterStep(FIXED_DT);
        for (const o of crowd.list) if (o === c && seen[seen.length - 1] !== o.state) seen.push(o.state);
        each?.();
      }
    };
    /** Arahkan kendaraan ke warga dari jarak `gap` antara moncong dan badannya. */
    const aim = (who: Citizen, gap: number, speed: number) => {
      const yaw = who.yaw;
      const back = gap + HALF.z;
      Object.assign(car, { x: who.x - Math.sin(yaw) * back, z: who.z - Math.cos(yaw) * back, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed });
    };
    return { city, crowd, c, car, run, aim, seen };
  }

  it("disenggol pelan: terhuyung, menggebrak kap, lalu mengomel", async () => {
    const { crowd, c, car, run, aim, seen } = await scene();
    // Sedikit lebih cepat daripada langkahnya, dan terlalu pelan untuk membuatnya lari.
    aim(c, 0.1, 2.1);
    run(1.5, () => {
      if (c.state === "stagger") Object.assign(car, { vx: 0, vz: 0 });
    });
    Object.assign(car, { vx: 0, vz: 0 });
    run(4);
    expect(seen).toContain("stagger");
    expect(seen).toContain("rant");
    expect(seen).not.toContain("fall");
    const kinds = crowd.events.map((e) => e.kind);
    expect(kinds).toContain("bump");
    expect(kinds).toContain("shout");
    expect(c.fall).toBeNull();
  });

  it("ditabrak kencang: jatuh, bangun sendiri, pincang, marah, dan badan fisikanya dibersihkan", async () => {
    const { city, crowd, c, car, run, aim, seen } = await scene();
    const bodies = city.world.bodies.len();
    c.phone = "scroll";
    aim(c, 0.6, 9);
    const from = { x: c.x, z: c.z };
    let most = 0;
    let low = Infinity;
    run(0.4, () => (most = Math.max(most, city.world.bodies.len())));
    // Mobilnya berhenti di dekat situ.
    Object.assign(car, { x: from.x - Math.sin(car.yaw) * 6, z: from.z - Math.cos(car.yaw) * 6, vx: 0, vz: 0 });
    let limp = 0;
    run(12, () => {
      low = Math.min(low, c.y);
      limp = Math.max(limp, c.limp);
    });
    const hit = crowd.events.find((e) => e.kind === "hit");
    expect(hit && "speed" in hit ? hit.speed : 0).toBeGreaterThan(5);
    expect(most).toBeGreaterThan(bodies + 8);
    expect(seen.filter((s) => ["fall", "rise", "rant"].includes(s))).toEqual(["fall", "rise", "rant"]);
    expect(limp).toBeGreaterThan(0.9);
    expect(low).toBeGreaterThan(-0.2);
    expect(Math.hypot(c.x - from.x, c.z - from.z)).toBeGreaterThan(1);
    expect(city.world.bodies.len()).toBe(bodies);
    expect(c.fall).toBeNull();
    // Umpatannya berbahasa Suroboyoan dan selalu disertai artinya.
    const line = crowd.events.find((e) => e.kind === "shout");
    expect(line && "line" in line && line.line.meaning).toBeTruthy();
  });

  it("pengendara yang terlempar bangun, marah, memutari kendaraan, lalu kembali ke motornya", async () => {
    const { crowd, car, run } = await scene();
    crowd.target = 0;
    crowd.list.length = 0;
    const at = crowd.net.pick(spawn.x, spawn.z, 5, 40, seeded(3))!;
    const p = crowd.net.at(at, at.s, 0, { x: 0, z: 0, dx: 0, dz: 0 });
    // Mobil pemain berhenti tepat di antara pengendara dan motornya.
    Object.assign(car, { x: p.x, z: p.z, yaw: Math.atan2(p.dx, p.dz), vx: 0, vz: 0 });
    const goal = { x: p.x - p.dx * 4.6, z: p.z - p.dz * 4.6 };
    const errand: Errand = { ...goal, done: false, lost: false, look: goal };
    const rider = crowd.alight(p.x + p.dx * 4, p.z + p.dz * 4, car.yaw, 0, "rider", errand, { vx: p.dx * 3, vy: 1.5, vz: p.dz * 3, y: 0.45 })!;
    expect(rider.state).toBe("fall");
    let inside = 0;
    run(45, () => {
      if (errand.done || rider.state === "fall") return;
      const [dx, dz] = [rider.x - car.x, rider.z - car.z];
      if (Math.abs(Math.cos(car.yaw) * dx - Math.sin(car.yaw) * dz) < HALF.x - 0.1 && Math.abs(Math.sin(car.yaw) * dx + Math.cos(car.yaw) * dz) < HALF.z - 0.1) inside++;
    });
    expect(errand.done).toBe(true);
    expect(inside).toBe(0);
    expect(Math.hypot(rider.x - goal.x, rider.z - goal.z)).toBeLessThan(0.8);
  });

  it("tidak ada badan yang tertinggal di kolong kendaraan yang berhenti di atasnya", async () => {
    const { crowd, c, car, run, aim } = await scene();
    c.phone = "scroll";
    aim(c, 0.6, 8);
    run(0.35);
    expect(c.state).toBe("fall");
    Object.assign(car, { x: 9999, vx: 0, vz: 0 });
    run(0.6);
    expect(c.fall?.live).toBe(true);
    // Kendaraan dipindah tepat ke atas badannya yang masih tergeletak.
    Object.assign(car, { x: c.x, z: c.z });
    run(0.9);
    expect(c.state).toBe("fall");
    const [dx, dz] = [c.x - car.x, c.z - car.z];
    const across = Math.abs(Math.cos(car.yaw) * dx - Math.sin(car.yaw) * dz);
    const along = Math.abs(Math.sin(car.yaw) * dx + Math.cos(car.yaw) * dz);
    expect(across > HALF.x || along > HALF.z).toBe(true);
    expect(crowd.list).toContain(c);
  });

  it("pemilik lapak yang diterjang marah soal dagangannya", async () => {
    const { crowd, c, car, run } = await scene();
    Object.assign(car, { x: c.x + 6, z: c.z });
    expect(crowd.wreck(c.x + 40, c.z, 4)).toBeNull();
    expect(crowd.wreck(c.x + 0.5, c.z, 4)).toBe(c);
    run(3);
    const lines = crowd.events.flatMap((e) => (e.kind === "shout" ? [e.line] : []));
    expect(lines.some((l) => ALL_LINES.stall.includes(l))).toBe(true);
  });
});

describe("bekas tabrakan di bodi", () => {
  it("benturan pelan tidak berbekas, yang keras makin dalam, dan jumlahnya dibatasi", () => {
    const d = new Damage(size);
    expect(d.add(0, 0.5, 2, 0, -1, 0.9)).toBeNull();
    const first = d.add(0, 0.5, 2, 0, -1, 4)!;
    const depth = first.depth;
    expect(d.add(0.1, 0.5, 2, 0, -1, 4)).toBe(first);
    expect(first.depth).toBeGreaterThan(depth);
    for (let i = 0; i < 40; i++) d.add(-0.87 + (i % 5) * 0.42, 0.4 + (i % 3) * 0.3, i % 2 ? 1.93 : -1.93, 0, i % 2 ? -1 : 1, 3 + (i % 4));
    for (let i = 0; i < 40; i++) d.add(i % 2 ? 0.87 : -0.87, 0.5, -1.8 + (i % 10) * 0.4, i % 2 ? -1 : 1, 0, 3);
    expect(d.dents.length).toBe(MOST_DENTS);
    for (const x of d.dents) expect(x.depth).toBeLessThanOrEqual(0.17);
  });

  it("hanya lampu di sudut yang terbentur keras yang pecah", () => {
    const d = new Damage(size);
    d.add(0.6, 0.6, 1.93, 0, -1, 6);
    expect([d.broken(1, 1), d.broken(1, -1), d.broken(-1, 1), d.broken(-1, -1)]).toEqual([true, false, false, false]);
    expect(lampsOut(size, d.dents)).toBe(1);
    d.repair();
    expect(lampsOut(size, d.dents)).toBe(0);
    // Mobil warga menyimpan satu bekas: yang terdalam.
    const light = bruise(size, null, 0, 0.5, -1.9, 0, 1, 2)!;
    const heavy = bruise(size, light, 0, 0.5, -1.9, 0, 1, 7)!;
    expect(heavy.depth).toBeGreaterThan(light.depth);
    expect(bruise(size, heavy, 0, 0.5, -1.9, 0, 1, 2)).toBe(heavy);
  });

  describe("disimpan dan diperbaiki", () => {
    const storage = new Map<string, string>();
    beforeEach(() => {
      storage.clear();
      vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) });
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    it("bertahan setelah dimuat ulang dan mengabaikan data rusak", () => {
      const d = new Damage(size);
      d.add(0.6, 0.6, 1.93, 0, -1, 6);
      saveBodywork("hatchback", d.toJSON());
      saveBodywork("motor", []);
      const back = new Damage(size);
      back.load(readBodywork().hatchback);
      expect(back.dents.length).toBe(1);
      expect(back.dents[0].depth).toBeCloseTo(d.dents[0].depth, 2);
      expect(back.cost).toBe(d.cost);
      const junk = new Damage(size);
      junk.load([[1, 2], "x", [NaN, 0, 0, 0, 0, 0, 0], [9, 9, 9, 0, 1, 9, 9]]);
      expect(junk.dents.length).toBe(1);
      expect(junk.dents[0].x).toBeLessThanOrEqual(size.w / 2);
      expect(junk.dents[0].depth).toBeLessThanOrEqual(0.17);
      storage.set("surabaya-drive:bodi", "[1,2");
      expect(readBodywork()).toEqual({});
    });

    it("ketok magic memotong saldo sekali dan ditolak bila uangnya kurang", () => {
      addTrip(30_000, 5);
      const before = readWallet();
      expect(payRepair(40_000)).toBeFalsy();
      expect(balance(readWallet())).toBe(30_000);
      expect(payRepair(22_000)).toBeTruthy();
      expect(balance(readWallet())).toBe(8_000);
      expect(readWallet().paid).toEqual(before.paid);
      expect(payRepair(9_000)).toBeFalsy();
    });
  });
});

it("menjatuhkan banyak motor sekaligus tidak pernah menghilangkan pengendaranya", () => {
  const actors = Array.from({ length: 7 }, (_, i) => ({
    id: i + 1, kind: "motor" as const, state: "loose", seed: i / 7, rider: (i % 2 ? 2 : 1) as Actor["rider"], yaw: 0, rest: 0, vacant: false, dent: null,
    current: { x: i * 3, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 }, previous: { x: i * 3, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 },
  }));
  const list: { id: number; helmet: number | null }[] = [];
  const session = {
    traffic: { movers: actors, parked: [], crashes: actors.map((actor) => ({ actor, speed: 8, vx: 0, vz: 8 })) },
    car: { impact: 0 },
    people: { list, events: [], alight: () => { const c = { id: list.length, helmet: null }; list.push(c); return c; }, dismiss: () => undefined },
  };
  const aftermath = new Aftermath(session as unknown as GameSession);
  aftermath.step(FIXED_DT);
  aftermath.frame(FIXED_DT);
  expect(list.length).toBeGreaterThanOrEqual(3);
  // Tiap motor yang kosong punya satu orang di jalan; sisanya tetap diduduki.
  expect(actors.filter((a) => a.rider === 0).length).toBe(list.length);
  for (const a of actors) expect(a.vacant).toBe(a.rider === 0);
});
